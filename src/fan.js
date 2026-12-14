import { useCallback, useEffect, useState } from 'react';

/* Signed-in fan session (token from email + password login), shared across the app. */
const KEY = 'starloop:session';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const listeners = new Set();
let session = read();
function setSession(s) {
  if (!s) Object.keys(localStorage).filter((k) => k.startsWith('starloop:fc:')).forEach((k) => localStorage.removeItem(k));
  session = s;
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l(s));
}
/** Reads the invite and sharer codes from a link: the page's own address, or one opened into the Android app. */
export function noteLink(search) {
  const params = new URLSearchParams(search);
  // Invite links land on /?ref=<fan id>; keep the code until this visitor signs up.
  const ref = params.get('ref');
  if (ref && /^[a-f0-9]{16}$/.test(ref) && !session) localStorage.setItem('starloop:ref', ref);
  // Shared links carry ?sb=<fan id>; the sharer earns Stars when a friend actually opens one.
  const by = params.get('sb');
  if (by && /^[a-f0-9]{16}$/.test(by) && !sessionStorage.getItem('starloop:visit:' + by)) {
    sessionStorage.setItem('starloop:visit:' + by, '1');
    fetch('/api/fans/stars/visit', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}) }, body: JSON.stringify({ by }) }).catch(() => {});
  }
}
noteLink(location.search);
/** Add the signed-in fan's id to a link they share, so they earn Stars when friends open it. */
export function withBy(url) {
  const id = session?.user?.id;
  if (!id) return url;
  try { const u = new URL(url, SITE_ORIGIN); u.searchParams.set('sb', id); return u.toString(); } catch { return url; }
}
function invalidateSession(token) {
  if (token && session?.token === token) setSession(null);
}
const initialToken = session?.token;
if (initialToken) {
  fetch('/api/fans/me', { headers: { Authorization: `Bearer ${initialToken}` } })
    .then((r) => { if (r.status === 401) invalidateSession(initialToken); })
    .catch(() => {});
}
window.addEventListener('storage', (e) => { if (e.key === KEY) { session = read(); listeners.forEach((l) => l(session)); } });

export function authHeaders() {
  return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
}

export async function fanPost(url, body) {
  const token = session?.token;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j.error === 'Please sign in first') invalidateSession(token);
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status });
  return j;
}

/* Last good response per signed-in fan + URL, so pages draw instantly and refresh in the background. */
const peekKey = (url) => `starloop:fc:${session?.user?.id || session?.id || 'anon'}:${url}`;
export function peekFan(url) {
  if (!url) return null;
  try { const c = JSON.parse(localStorage.getItem(peekKey(url))); return c && Date.now() - c.at < 7 * 86400_000 ? c.data : null; } catch { return null; }
}
function keepFan(url, data) {
  const k = peekKey(url), v = JSON.stringify({ at: Date.now(), data });
  try { localStorage.setItem(k, v); } catch {
    Object.keys(localStorage).filter((x) => x.startsWith('starloop:fc:')).forEach((x) => localStorage.removeItem(x));
    try { localStorage.setItem(k, v); } catch {}
  }
}

export async function fanGet(url) {
  const token = session?.token;
  const cacheKey = peekKey(url);
  const r = await fetch(url, { headers: authHeaders() });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j.error === 'Please sign in first') invalidateSession(token);
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status });
  if (peekKey(url) === cacheKey) keepFan(url, j);
  return j;
}

export function useFan() {
  const [s, set] = useState(session);
  useEffect(() => { listeners.add(set); return () => listeners.delete(set); }, []);
  const signup = useCallback(async (email, password, name, extra = {}) => {
    const r = await fanPost('/api/fans/auth/signup', { email, password, name, ref: localStorage.getItem('starloop:ref') || undefined, ...extra });
    localStorage.removeItem('starloop:ref');
    setSession({ token: r.token, user: r.user });
  }, []);
  const login = useCallback(async (email, password) => {
    const r = await fanPost('/api/fans/auth/login', { email, password });
    setSession({ token: r.token, user: r.user });
  }, []);
  // Mobile + OTP: idToken comes from Firebase after the fan types the SMS code. Returns { needName } for a new number.
  const phoneLogin = useCallback(async (idToken, name, adult) => {
    const r = await fanPost('/api/fans/auth/phone', { idToken, name, adult, ref: localStorage.getItem('starloop:ref') || undefined });
    if (r.needName) return r;
    localStorage.removeItem('starloop:ref');
    setSession({ token: r.token, user: r.user });
    return r;
  }, []);
  // Continue with Google: idToken is Firebase's, after the Google account picker. Returns { needName } for a new fan.
  const googleLogin = useCallback(async (idToken, name, adult) => {
    const r = await fanPost('/api/fans/auth/google', { idToken, name, adult, ref: localStorage.getItem('starloop:ref') || undefined });
    if (r.needName) return r;
    localStorage.removeItem('starloop:ref');
    setSession({ token: r.token, user: r.user });
    return r;
  }, []);
  const logout = useCallback(async () => {
    await fanPost('/api/fans/auth/logout').catch(() => {});
    setSession(null);
  }, []);
  const updateMe = useCallback(async (fields) => {
    const u = await fanPost('/api/fans/me', fields);
    setSession({ ...session, user: u });
    return u;
  }, []);
  return {
    id: s?.user?.id || null,
    me: s?.user || { name: '' },
    registered: !!s?.token,
    signup, login, phoneLogin, googleLogin, logout, updateMe,
  };
}

export function readImage(file, max = 1280) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}

/** Signs this browser in with a token from the server (used after a password reset). */
export function startSession(r) { setSession({ token: r.token, user: r.user }); }

/** After the account is deleted on the server: forget the sign-in on this browser. */
export function endSession() { setSession(null); }
