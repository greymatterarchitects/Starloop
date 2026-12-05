import zlib from 'node:zlib';
import { waitUntil } from '@vercel/functions';
import { redis } from './storage.js';
const UA = 'StarLoop/1.0 (local development app)';

export async function getText(url, headers = {}) {
  // Retries politely when a source says it's busy (429/503), honouring Retry-After.
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, 'Api-User-Agent': UA, ...headers },
      signal: AbortSignal.timeout(25000),
    });
    if ((r.status === 429 || r.status === 503) && attempt < 3) {
      const wait = Math.min(8000, (Number(r.headers.get('retry-after')) || 0) * 1000 || 700 * 2 ** attempt);
      await new Promise((res) => setTimeout(res, wait));
      continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return r.text();
  }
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
// Keep the last good copy for a month: an old copy shows instantly (and refreshes in the background),
// while an expired one makes the next visitor wait for a full rebuild (up to ~45 s for star lists).
const KEEP_MS = 30 * 86400_000;
const rkey = (k) => `starloop:c:${k}`;
// Stored gzip-compressed: big lists (500 stars with bios) are several hundred KB as JSON, which Upstash
// refused to store; compressed they are a fraction of that, and every server instance can share them.
const pack = (hit) => ({ t: hit.t, z: zlib.gzipSync(JSON.stringify(hit.v)).toString('base64') });
const unpack = (r) => (r && typeof r === 'object' && 't' in r ? ('z' in r ? { t: r.t, v: JSON.parse(zlib.gunzipSync(Buffer.from(r.z, 'base64'))) } : r) : null);

function refresh(key, ttlMs, fn, fallback, opts = {}) {
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const v = await fn(fallback?.v);
      // opts.partial(): result is unfinished; mark it as expiring in a minute so it gets completed soon.
      const hit = { t: opts.partial?.(v) ? Date.now() - ttlMs + 20_000 : Date.now(), v };
      store.set(key, hit);
      // waitUntil: a Vercel function would otherwise stop before this save finishes.
      if (redis && !opts.local) waitUntil(redis.set(rkey(key), pack(hit), { px: Math.max(ttlMs * STALE, KEEP_MS) }).catch((e) => console.warn('cache save failed', key.slice(0, 60), e.message)));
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

/** opts.local: keep in this server's memory only (for many small items, to save Redis commands).
 *  fn receives the previous value (if any), so a rebuild can reuse parts of it. */
export async function cached(key, ttlMs, fn, opts = {}) {
  let hit = store.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  if (!hit && redis && !opts.local) {
    try {
      const r = unpack(await redis.get(rkey(key)));
      if (r) { hit = r; store.set(key, hit); }
    } catch { /* Redis down: fall through to a live fetch */ }
  }
  if (hit) {
    // waitUntil keeps a Vercel function alive after it has answered, so the refresh actually finishes.
    if (Date.now() - hit.t >= ttlMs) waitUntil(refresh(key, ttlMs, fn, hit, opts).catch(() => {}));
    return hit.v;
  }
  return refresh(key, ttlMs, fn, null, opts);
}

/** Marks a cached item as out of date, so the next read starts a refresh (and serves the old value meanwhile). */
export function expire(key) {
  const hit = store.get(key);
  if (hit) hit.t = 0;
}

/** Waits at most `ms` for a slow lookup; past that returns `fallback` and lets the lookup finish
 *  in the background (so its cache is filled for the next visitor). */
export async function within(p, ms, fallback) {
  waitUntil(Promise.resolve(p).catch(() => {}));
  return Promise.race([Promise.resolve(p).catch(() => fallback), new Promise((r) => setTimeout(() => r(fallback), ms))]);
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
