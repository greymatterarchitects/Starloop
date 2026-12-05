import * as SecureStore from 'expo-secure-store';

export const BASE = 'https://starloop-theta.vercel.app';
const KEY = 'starloop.session';

export type User = { id: string; name: string; avatar?: string | null; bio?: string; [k: string]: any };
export type Session = { token: string; user: User } | null;

let session: Session = null;
const listeners = new Set<(s: Session) => void>();

export async function loadSession() {
  try { session = JSON.parse((await SecureStore.getItemAsync(KEY)) || 'null'); } catch { session = null; }
  listeners.forEach((l) => l(session));
  return session;
}
export function getSession() { return session; }
export function setSession(s: Session) {
  session = s;
  if (s) SecureStore.setItemAsync(KEY, JSON.stringify(s)); else SecureStore.deleteItemAsync(KEY);
  listeners.forEach((l) => l(s));
}
export function onSession(fn: (s: Session) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Turns relative paths like /uploads/x.jpg into full URLs. */
export function abs(url?: string | null) {
  if (!url) return undefined;
  return url.startsWith('/') ? BASE + url : url;
}

/** Smaller Wikimedia thumbnails for small circles (same trick as the web app). */
const STEPS = [60, 120, 250, 330, 500, 960, 1280];
const WIKI = /^https?:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/([a-z-]+)\/(?:thumb\/)?([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)(?:\/\d+px-[^/?#]+)?(?:[?#].*)?$/i;
export function sized(url: string | null | undefined, px: number) {
  const u = abs(url);
  if (!u) return u;
  const m = u.match(WIKI);
  if (!m) return u;
  const [, project, a, ab, file] = m;
  const w = STEPS.find((s) => s >= px * 2.5) || 1280;
  const ext = /\.(svg|tiff?)$/i.test(file) ? '.png' : '';
  return `https://upload.wikimedia.org/wikipedia/${project}/thumb/${a}/${ab}/${file}/${w}px-${file}${ext}`;
}

async function call(method: string, path: string, body?: any) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && session && !/password/i.test(j.error || '')) setSession(null);
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}
export const get = <T = any>(path: string): Promise<T> => call('GET', path);
export const post = <T = any>(path: string, body: any = {}): Promise<T> => call('POST', path, body);
export const enc = encodeURIComponent;

export function ago(iso?: string) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}
