// Live events shared by every server instance (fan chat rooms, watch parties, private messages).
// On Vercel each request can land on a different server, so events go to Redis lists; every open
// live connection checks its list every 1.5 s. Locally (no Redis) events stay in memory.
// Connections close after ~50 s (Vercel's time limit); browsers reconnect by themselves and use
// Last-Event-ID so nothing is missed or repeated.
import { redis } from './storage.js';

const KEEP = 300;
const mem = new Map(); // channel -> [{ seq, event, data }]
const local = new Map(); // channel -> Set(fn)
const key = (ch) => `starloop:bus:${ch}`;

export async function publish(channel, event, data) {
  let seq;
  if (redis) {
    seq = await redis.incr(`starloop:busseq:${channel}`);
    const item = JSON.stringify({ seq, event, data });
    await redis.rpush(key(channel), item);
    await redis.ltrim(key(channel), -KEEP, -1);
    await redis.expire(key(channel), 7 * 86400);
  } else {
    const list = mem.get(channel) || [];
    seq = (list.at(-1)?.seq || 0) + 1;
    list.push({ seq, event, data });
    if (list.length > KEEP) list.shift();
    mem.set(channel, list);
  }
  for (const fn of local.get(channel) || []) fn({ seq, event, data });
  return seq;
}

/** The last n items on a channel (oldest first). */
export async function recent(channel, n = 100) {
  if (!redis) return (mem.get(channel) || []).slice(-n);
  const rows = await redis.lrange(key(channel), -n, -1);
  return rows.map((r) => (typeof r === 'string' ? JSON.parse(r) : r));
}

/** Permanently removes matching items from a channel (a fan deleted their account). Returns their data. */
export async function scrub(channel, match) {
  const hits = (await recent(channel, KEEP)).filter((x) => match(x.data));
  if (redis) { for (const x of hits) await redis.lrem(key(channel), 0, JSON.stringify(x)); }
  else if (hits.length) mem.set(channel, (mem.get(channel) || []).filter((x) => !hits.includes(x)));
  return hits.map((x) => x.data);
}

/** Who is connected to a channel right now (counted across servers). */
const presence = new Map();
async function here(channel, id, on) {
  if (!redis) { const s = presence.get(channel) || new Set(); on ? s.add(id) : s.delete(id); presence.set(channel, s); return s.size; }
  const k = `starloop:here:${channel}`;
  if (on) await redis.zadd(k, { score: Date.now(), member: id }); else await redis.zrem(k, id);
  await redis.zremrangebyscore(k, 0, Date.now() - 45_000);
  await redis.expire(k, 3600);
  return redis.zcard(k);
}
export async function online(channel) {
  if (!redis) return presence.get(channel)?.size || 0;
  await redis.zremrangebyscore(`starloop:here:${channel}`, 0, Date.now() - 45_000);
  return redis.zcard(`starloop:here:${channel}`);
}

/** Open a Server-Sent Events stream for one or more channels.
 *  opts.init(res): send initial data; opts.filter(item): skip items; opts.presence: broadcast online counts. */
export async function stream(req, res, channels, opts = {}) {
  channels = [].concat(channels);
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const last = {};
  const since = Number(req.get('last-event-id')) || 0; // seq is per channel; only used for single-channel streams
  for (const ch of channels) {
    const items = await recent(ch, 1).catch(() => []);
    last[ch] = channels.length === 1 && since ? since : items.at(-1)?.seq || 0;
  }
  const send = (ch, item) => {
    if (item.seq <= last[ch]) return;
    last[ch] = item.seq;
    if (opts.filter && !opts.filter(item)) return;
    res.write(`${channels.length === 1 ? `id: ${item.seq}\n` : ''}event: ${item.event}\ndata: ${JSON.stringify(item.data)}\n\n`);
  };
  if (opts.init) await opts.init(res);
  const subs = channels.map((ch) => { const fn = (item) => send(ch, item); if (!local.has(ch)) local.set(ch, new Set()); local.get(ch).add(fn); return [ch, fn]; });
  const id = Math.random().toString(36).slice(2);
  const pres = async (on) => { if (!opts.presence) return; const n = await here(channels[0], id, on).catch(() => null); if (n !== null && on) res.write(`event: presence\ndata: ${JSON.stringify({ online: n })}\n\n`); };
  await pres(true);
  let busy = false, ticks = 0;
  const poll = setInterval(async () => {
    if (busy || !redis) return;
    busy = true;
    try { for (const ch of channels) (await recent(ch, 50)).forEach((it) => send(ch, it)); if (++ticks % 8 === 0) await pres(true); /* who's online: every 12 s is enough */ } catch { /* try again next tick */ }
    busy = false;
  }, 1500);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  const stop = () => { clearInterval(poll); clearInterval(ping); clearTimeout(end); subs.forEach(([ch, fn]) => local.get(ch)?.delete(fn)); pres(false); };
  const end = setTimeout(() => { stop(); res.end(); }, process.env.VERCEL ? 50_000 : 10 * 60_000);
  req.on('close', stop);
}
