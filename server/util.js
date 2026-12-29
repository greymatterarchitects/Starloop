import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { waitUntil } from '@vercel/functions';
import { DATA_DIR } from './paths.js';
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

// On a developer's computer (no Redis) the same copies are kept as files, so a restart does not lose them
// and fetch everything from Wikipedia again.
const DISK = !redis && !process.env.VERCEL ? path.join(DATA_DIR, 'cache', 'lists') : null;
const diskFile = (key) => path.join(DISK, `${crypto.createHash('sha1').update(key).digest('hex')}.json`);
async function readDisk(key) {
  try { return unpack(JSON.parse(await fs.promises.readFile(diskFile(key), 'utf8'))); } catch { return null; }
}
const saving = new Map(); // one save at a time per file: Windows refuses two at once
function writeDisk(key, hit) {
  const p = (saving.get(key) || Promise.resolve()).then(async () => {
    const tmp = `${diskFile(key)}.tmp`;
    try {
      await fs.promises.mkdir(DISK, { recursive: true });
      await fs.promises.writeFile(tmp, JSON.stringify(pack(hit)));
      await fs.promises.rename(tmp, diskFile(key));
    } catch (e) { console.warn('cache file not saved', key.slice(0, 60), e.message); }
  });
  saving.set(key, p);
  p.then(() => { if (saving.get(key) === p) saving.delete(key); });
}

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
      if (DISK && !opts.local) writeDisk(key, hit);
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
  if (!hit && DISK && !opts.local) {
    const r = await readDisk(key);
    if (r && Date.now() - r.t < KEEP_MS) { hit = store.get(key) || r; store.set(key, hit); }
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

/** Runs at most n jobs at once. A job's optional rank decides who goes first (lowest first, then oldest). */
export function limiter(n) {
  let active = 0;
  const q = [];
  const next = () => {
    if (active >= n || !q.length) return;
    active++;
    let at = 0;
    for (let i = 1; i < q.length; i++) if (q[i].rank < q[at].rank) at = i;
    const [{ fn, res, rej }] = q.splice(at, 1);
    fn().then(res, rej).finally(() => { active--; next(); });
  };
  return (fn, rank = 0) => new Promise((res, rej) => { q.push({ fn, res, rej, rank }); next(); });
}

export const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
