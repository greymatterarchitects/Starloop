import { redis } from './storage.js';
const UA = 'StarLoop/1.0 (local development app)';

export async function getText(url, headers = {}) {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Api-User-Agent': UA, ...headers },
    signal: AbortSignal.timeout(25000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

export async function getJson(url, headers = {}) {
  return JSON.parse(await getText(url, { Accept: 'application/json', ...headers }));
}

// Two-level cache: memory first, then Redis (shared by every serverless instance and kept across cold starts).
// Stale Redis values (up to STALE x ttl old) are served instantly while a fresh copy is fetched in the background.
// On upstream failure the last good value is served.
const store = new Map();
const inflight = new Map();
const STALE = 7;
const rkey = (k) => `starloop:c:${k}`;

function refresh(key, ttlMs, fn, fallback) {
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const v = await fn();
      const hit = { t: Date.now(), v };
      store.set(key, hit);
      if (redis) redis.set(rkey(key), hit, { px: ttlMs * STALE }).catch(() => {});
      return v;
    } catch (e) {
      if (fallback) return fallback.v;
      throw e;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

export async function cached(key, ttlMs, fn) {
  let hit = store.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  if (!hit && redis) {
    try {
      const r = await redis.get(rkey(key));
      if (r && typeof r === 'object' && 't' in r) { hit = r; store.set(key, hit); }
    } catch { /* Redis down: fall through to a live fetch */ }
  }
  if (hit) {
    if (Date.now() - hit.t >= ttlMs) refresh(key, ttlMs, fn, hit).catch(() => {});
    return hit.v;
  }
  return refresh(key, ttlMs, fn, null);
}

export function limiter(n) {
  let active = 0;
  const q = [];
  const next = () => {
    if (active >= n || !q.length) return;
    active++;
    const { fn, res, rej } = q.shift();
    fn().then(res, rej).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((res, rej) => { q.push({ fn, res, rej }); next(); });
}

export const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
