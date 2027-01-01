// Fan accounts (email + password), celebrity clubs, posts & goal campaigns, comments, shares,
// release check-ins, badges and notifications.
import { within } from './util.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from './paths.js';
import { redis, storageKind, turso } from './storage.js';
import { findStar, industryStars, allStars } from './wiki.js';
import { news, videosOf } from './news.js';
import { withPhotos } from './commons.js';
import { photoCredit } from './credits.js';
import { birthdays, daysToBirthday, nextRelease, starFacts } from './facts.js';
import { publish, recent, scrub, stream, online } from './bus.js';
import { handleUpload } from '@vercel/blob/client';
import { del as deleteBlob } from '@vercel/blob';

const DIR = DATA_DIR;
const FILE = path.join(DIR, 'db.json');
export const UPLOADS = path.join(DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const empty = () => ({ resets: {}, wallets: {}, starOnce: {}, redeems: [], predictions: {}, users: {}, sessions: {}, clubs: {}, starFollows: {}, fanFollows: {}, posts: [], checkins: {}, quiz: {}, notifications: [], bestRank: {}, battles: {}, dms: {}, dmRead: {}, campaigns: {}, cityVotes: {} });
const durable = turso || redis;
const createState = () => ({ data: empty(), version: null, dirty: false, scores: new Map(), counted: new Map(), after: [] });
const processState = createState();
if (!durable) {
  try { Object.assign(processState.data, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch {}
}
const requests = new AsyncLocalStorage();
const fanState = () => requests.getStore() || processState;
const db = new Proxy({}, {
  get: (_, key) => fanState().data[key],
  set: (_, key, value) => Reflect.set(fanState().data, key, value),
});
console.log(`Fan data storage: ${storageKind}`);

/* Durable storage: the fan database is one JSON document plus a version stamp.
   Every request reloads it if another server instance changed it, and writes it back before responding. */
const DB_KEY = 'starloop:db', VER_KEY = 'starloop:ver';
// The last document this server saw, as text. Each request parses its own copy, so two requests running at
// the same time can never overwrite (or save) each other's half-finished changes.
let lastSeen = { version: null, text: null };
export async function ensureFresh(force = false) {
  if (!durable) return;
  const state = fanState();
  const snapshot = turso ? await turso.load() : null;
  const version = turso ? snapshot.version : await redis.get(VER_KEY);
  if (!force && version !== null && String(version) === String(state.version)) return;
  let text = version !== null && String(version) === String(lastSeen.version) ? lastSeen.text : null;
  if (text === null) {
    const document = turso ? snapshot.document : version === null ? null : await redis.get(DB_KEY);
    text = typeof document === 'string' ? document : JSON.stringify(document || {});
    lastSeen = { version, text };
  }
  state.data = { ...empty(), ...JSON.parse(text) };
  state.scores.clear();
  state.version = version;
  state.dirty = false;
}
// Saves only if nobody else saved since we loaded (otherwise their change would be silently lost).
// Returns false on a conflict; the request is then re-run on fresh data.
const CAS = `local cur = redis.call('GET', KEYS[2])
if cur and cur ~= ARGV[3] then return 0 end
redis.call('SET', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], ARGV[2])
return 1`;
export async function flush() {
  const state = fanState();
  if (!durable || !state.dirty) return true;
  const ver = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const document = JSON.stringify(state.data);
  const saved = turso
    ? await turso.replace(document, ver, state.version)
    : Number(await redis.eval(CAS, [DB_KEY, VER_KEY], [document, ver, String(state.version ?? '')])) === 1;
  if (!saved) return false;
  state.dirty = false;
  state.version = ver;
  lastSeen = { version: ver, text: document };
  return true;
}
const save = () => {
  const state = fanState();
  state.scores.clear();
  if (durable) { state.dirty = true; return; }
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(state.data));
  fs.renameSync(`${FILE}.tmp`, FILE);
};

const POINTS = { post: 5, campaign: 8, comment: 2, share: 1, like: 1, join: 1, backed: 3, going: 1, watched: 2, quiz: 2, wish: 2, city: 1 };
const newId = () => crypto.randomBytes(8).toString('hex');
const clean = (s, n) => String(s ?? '').trim().slice(0, n);
// Abuse filter for everything fans write: swear words are starred out.
const BAD_WORDS = /\b(f+u+c+k+\w*|bitch\w*|bastard|madarchod|behenchod|bhenchod|chutiya|randi|gandu|lavda|lauda|bhosdi\w*)\b/gi;
const tidy = (s, n) => clean(s, n).replace(BAD_WORDS, (w) => '*'.repeat(w.length));
// Display names: no swear words, and nothing that pretends to be official or a star's own account.
const nameProblem = (name) => (BAD_WORDS.test(name) ? (BAD_WORDS.lastIndex = 0, 'Please pick a different name') : /\b(official|verified|admin|starloop)\b/i.test(name) ? 'Names can’t include “official”, “verified”, “admin” or “StarLoop”' : '');
// Words like "constructor" or "__proto__" mean something to JavaScript itself, so they can never be an id.
const unsafeId = (s) => String(s) in {};
const starKey = (s) => { const k = clean(s, 200); need(!unsafeId(k), 'Unknown star', 404); return k; };
const refOf = (req) => { const r = String(req.body?.ref || ''); return /^[a-f0-9]{16}$/.test(r) && db.users[r] ? r : null; };
const now = () => new Date().toISOString();
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const need = (cond, msg, status = 400) => { if (!cond) throw err(msg, status); };

/* ---------- passwords & sessions ---------- */
const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex'), b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Used when an email has no account, so a wrong email takes as long as a wrong password
// (otherwise response time reveals which emails are registered).
const DUMMY_HASH = hashPassword('not-a-real-password-' + crypto.randomBytes(8).toString('hex'));

const SESSION_DAYS = 60;          // a login stays valid this long
const MAX_SESSIONS_PER_USER = 10; // oldest logins are signed out beyond this
function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[crypto.createHash('sha256').update(token).digest('hex')] = { userId, at: now() };
  const mine = Object.entries(db.sessions).filter(([, s]) => s.userId === userId).sort((a, b) => a[1].at.localeCompare(b[1].at));
  mine.slice(0, Math.max(0, mine.length - MAX_SESSIONS_PER_USER)).forEach(([k]) => delete db.sessions[k]);
  return token;
}
function userFromReq(req) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.get('authorization') || '');
  if (!m) return null;
  const key = crypto.createHash('sha256').update(m[1]).digest('hex');
  const s = db.sessions[key];
  if (!s || !db.users[s.userId] || db.users[s.userId].banned) return null; // banned accounts are signed out everywhere
  if (Date.now() - new Date(s.at).getTime() > SESSION_DAYS * 864e5) { delete db.sessions[key]; save(); return null; }
  return s.userId;
}

/* ---------- abuse limits (Redis counters shared by all servers; memory when running locally) ---------- */
const memHits = new Map();
async function hit(key, windowSec) {
  if (redis?.incr) {
    const k = `starloop:rl:${key}`;
    const n = await redis.incr(k);
    if (n === 1) await redis.expire(k, windowSec);
    return n;
  }
  const e = memHits.get(key);
  if (!e || e.until < Date.now()) { memHits.set(key, { n: 1, until: Date.now() + windowSec * 1000 }); return 1; }
  return ++e.n;
}
async function limit(key, max, windowSec, msg) {
  // A request that is re-run after a save conflict counts once, not once per try.
  const { counted } = fanState(), mine = requests.getStore() ? counted.get(key) : undefined;
  const n = mine ?? await hit(key, windowSec);
  counted.set(key, n);
  need(n <= max, msg, 429);
}
const ipOf = (req) => String(req.ip || req.get('x-forwarded-for') || 'unknown').split(',')[0].trim();

/* ---------- password & email rules ---------- */
const COMMON_PASSWORDS = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop', '11111111', '00000000', 'iloveyou', 'abcd1234', 'abc12345', 'letmein1', 'welcome1', 'admin123', 'starloop', 'starloop1', 'sunshine', 'princess', 'football', 'baseball', 'superman', 'whatever', 'trustno1', 'passw0rd', 'india123', 'prabhas123', 'qwerty12', '1q2w3e4r', 'asdfghjk', 'zxcvbnm1']);
function passwordProblem(pw, email, name) {
  if (pw.length < 8) return 'Password must be at least 8 characters';
  if (pw.length > 128) return 'Password is too long (128 characters max)';
  if (!/[a-z]/i.test(pw) || !/[^a-z]/i.test(pw)) return 'Use letters and at least one number or symbol';
  const low = pw.toLowerCase();
  if (COMMON_PASSWORDS.has(low) || /^(.)\1+$/.test(pw)) return 'That password is too common. Pick something harder to guess';
  const local = String(email || '').split('@')[0].toLowerCase(); // accounts made with a mobile number have no email
  if ((local.length >= 4 && low.includes(local)) || (name.length >= 4 && low.includes(name.toLowerCase().replace(/\s+/g, '')))) return 'Don’t use your email or name in your password';
  return null;
}
// Throwaway inboxes are a common way to farm referral Stars.
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'tempail.com', 'moakt.com', 'spamgourmet.com']);

function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, handle: u.handle, bio: u.bio, avatar: u.avatar, createdAt: u.createdAt, tier: u.tier || null,
    frame: u.style?.frame || null, title: u.style?.title || null, superfan: !!u.superfan, creator: !!u.creator };
}

const pendingImages = [];
/** Serve an uploaded image stored in Redis (used by /uploads when the file isn't on disk). */
export async function readImage(name) {
  if (!/^[a-f0-9]{16}\.(jpg|png|webp|gif)$/.test(name)) return null;
  const b64 = redis ? await redis.get(`starloop:img:${name}`) : turso ? await turso.getImage(name) : null;
  return b64 ? Buffer.from(String(b64), 'base64') : null;
}
async function flushImages() {
  while (pendingImages.length) { const [k, v] = pendingImages.shift(); if (redis) await redis.set(k, v); else await turso.putImage(k.slice('starloop:img:'.length), v); }
}
/** Erases uploaded photos/videos from storage, once the change that removed them is saved. */
function dropMedia(urls) {
  const list = [...new Set(urls.filter(Boolean))];
  if (!list.length) return;
  afterSave(async () => {
    for (const u of list) {
      const name = /^\/uploads\/([a-f0-9]{16}\.(?:jpg|png|webp|gif))$/.exec(u)?.[1];
      if (name) {
        if (redis) await redis.del(`starloop:img:${name}`); else if (turso) await turso.deleteImage(name); else fs.rmSync(path.join(UPLOADS, name), { force: true });
      } else if (videoReady() && VIDEO_URL.test(u)) await deleteBlob(u);
    }
  });
}
/** Runs once the request's changes are safely stored (so a re-run request never sends anything twice). */
const afterSave = (fn) => fanState().after.push(fn);

function saveImage(dataUrl) {
  if (!dataUrl) return null;
  const m = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  need(m, 'Image must be a PNG, JPEG, WebP or GIF');
  const buf = Buffer.from(m[2], 'base64');
  need(buf.length <= 3 * 1024 * 1024, 'Image too large (max 3 MB)');
  const name = `${newId()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  if (durable) {
    need(buf.length <= 700 * 1024, 'Image too large for cloud storage (max 700 KB after resizing)');
    pendingImages.push([`starloop:img:${name}`, m[2]]);
  } else fs.writeFileSync(path.join(UPLOADS, name), buf);
  return `/uploads/${name}`;
}

/* ---------- notifications ---------- */
function notify(userId, type, text, link, actorId) {
  if (!userId || userId === actorId || !db.users[userId] || blocked(userId, actorId)) return;
  // Tapping like/unlike (or follow/unfollow...) again and again alerts the other fan only once.
  if (actorId && ['like', 'follow', 'campaign', 'squad'].includes(type)
    && db.notifications.some((n) => n.userId === userId && n.actorId === actorId && n.type === type && n.link === link)) return;
  db.notifications.push({ id: newId(), userId, type, text, link, actorId: actorId || null, at: now(), read: false });
  if (db.notifications.length > 5000) db.notifications.splice(0, db.notifications.length - 5000);
}

/* ---------- engagement & ranking ---------- */
function fanScores(star) {
  const scoreMemo = fanState().scores;
  if (scoreMemo.has(star)) return scoreMemo.get(star);
  const out = computeScores(star);
  scoreMemo.set(star, out);
  return out;
}
function computeScores(star) {
  const scores = new Map();
  const add = (uid, kind, n = 1) => {
    if (!db.users[uid]) return;
    const s = scores.get(uid) || { points: 0, posts: 0, campaigns: 0, comments: 0, shares: 0, likes: 0, backed: 0, checkins: 0, quiz: 0, joined: false };
    s.points += POINTS[kind] * n;
    if (kind === 'post') s.posts += n;
    else if (kind === 'campaign') s.campaigns += n;
    else if (kind === 'comment') s.comments += n;
    else if (kind === 'share') s.shares += n;
    else if (kind === 'like') s.likes += n;
    else if (kind === 'backed') s.backed += n;
    else if (kind === 'going' || kind === 'watched') s.checkins += 1;
    else if (kind === 'quiz') s.quiz += n;
    else if (kind === 'join') s.joined = true;
    scores.set(uid, s);
  };
  (db.clubs[star]?.members || []).forEach((uid) => add(uid, 'join'));
  for (const p of db.posts.filter((x) => x.starId === star)) {
    add(p.userId, p.kind === 'campaign' ? 'campaign' : 'post');
    (p.artVotes || []).forEach((uid) => add(uid, 'like'));
    p.comments.forEach((c) => add(c.userId, 'comment'));
    Object.entries(p.shares).forEach(([uid, n]) => add(uid, 'share', Math.min(n, 3)));
    p.likes.forEach((uid) => add(uid, 'like'));
    (p.backers || []).forEach((uid) => add(uid, 'backed'));
  }
  for (const c of Object.values(db.checkins).filter((x) => x.starId === star)) {
    Object.entries(c.fans).forEach(([uid, f]) => add(uid, f.status));
  }
  Object.values(db.campaigns || {}).filter((c) => c.starId === star).forEach((c) => Object.keys(c.entries).forEach((uid) => add(uid, 'wish')));
  Object.keys(db.cityVotes?.[star] || {}).forEach((uid) => add(uid, 'city'));
  return [...scores].map(([uid, s]) => ({ user: publicUser(db.users[uid]), ...s })).sort((a, b) => b.points - a.points);
}

/** After any engagement, tell fans who climbed to a new best rank (top 10) in that club. */
export function trackWeekly(star, all) {
  db.prevPts ||= {}; db.weekly ||= {};
  const first = !db.prevPts[star];
  const prev = (db.prevPts[star] ||= {});
  const wk = weekKey();
  const w = (db.weekly[wk] ||= {});
  const club = (w[star] ||= { total: 0, fans: {} });
  for (const f of all) {
    const id = f.user?.id; if (!id) continue;
    const d = f.points - (prev[id] || 0);
    if (!first && d > 0) { club.total += d; club.fans[id] = (club.fans[id] || 0) + d; }
    prev[id] = f.points;
  }
  const keep = new Set([weekKey(), weekKey(-1), weekKey(-2), weekKey(-3)]);
  Object.keys(db.weekly).forEach((k) => { if (!keep.has(k)) delete db.weekly[k]; });
}
function rankAlerts(star, starName) {
  const link = `/star/${encodeURIComponent(star)}?share=rank`; // opens the rank card ready to share
  const all = fanScores(star);
  trackWeekly(star, all);
  const top = all.slice(0, 10);
  db.curRank ||= {};
  top.forEach((f, i) => {
    const key = `${star}|${f.user.id}`;
    const best = db.bestRank[key];
    if (best === undefined || i + 1 < best) {
      db.bestRank[key] = i + 1;
      if (best !== undefined || i === 0) notify(f.user.id, 'rank', `You're now #${i + 1} in ${starName || star}'s Top Fans. Share your fan card!`, link);
    }
    // Overtaken: tell the fan who just got passed (at most once a day per star), so they come back to win it back.
    const was = db.curRank[key];
    if (was && i + 1 > was) {
      const passer = top[was - 1]?.user;
      const dayKey = `drop:${key}:${new Date().toISOString().slice(0, 10)}`;
      if (passer && passer.id !== f.user.id && !db.curRank[dayKey]) {
        db.curRank[dayKey] = 1;
        notify(f.user.id, 'overtaken', `${passer.name} just passed you for #${was} in ${starName || star}'s Top Fans. Take it back!`, `/star/${encodeURIComponent(star)}`);
      }
    }
    db.curRank[key] = i + 1;
  });
}

function badgesFor(uid) {
  const myPosts = db.posts.filter((p) => p.userId === uid);
  const comments = db.posts.reduce((n, p) => n + p.comments.filter((c) => c.userId === uid).length, 0);
  const goingEarly = Object.values(db.checkins).some((c) => c.fans[uid]?.status === 'going' || (c.fans[uid]?.status === 'watched' && c.date && c.fans[uid].at.slice(0, 10) <= c.date));
  const ledCampaign = myPosts.some((p) => p.kind === 'campaign' && p.goal && (p.backers || []).length >= p.goal);
  const topFan = Object.keys(db.clubs).some((star) => fanScores(star)[0]?.user?.id === uid);
  const list = [];
  if (myPosts.length) list.push({ id: 'first-post', label: 'First Post', icon: 'pen' });
  if (goingEarly) list.push({ id: 'day-1', label: 'Day-1 Fan', icon: 'ticket' });
  if (ledCampaign) list.push({ id: 'campaign-leader', label: 'Campaign Leader', icon: 'megaphone' });
  if (comments >= 10) list.push({ id: 'voice', label: 'Voice of the Club', icon: 'message' });
  if (topFan) list.push({ id: 'top-fan', label: 'Top Fan', icon: 'crown' });
  if (Object.values(db.campaigns).some((c) => c.kind === 'birthday' && c.entries[uid] && Object.keys(c.entries).length >= c.goal)) list.push({ id: 'birthday-squad', label: 'Birthday Squad', icon: 'cake' });
  const tier = inviteStats(uid).tier;
  if (tier !== 'Fan') list.push({ id: 'tier', label: tier, icon: 'users' });
  if (Object.values(db.checkins).some((c) => c.fans[uid]?.fdfs)) list.push({ id: 'fdfs', label: 'FDFS Gang', icon: 'ticket' });
  if (myPosts.some((p) => p.kind === 'art' && isFeaturedArt(p))) list.push({ id: 'featured-artist', label: 'Featured Artist', icon: 'palette' });
  return list;
}

function postView(p, viewer) {
  return {
    id: p.id, starId: p.starId, starName: p.starName, starImage: p.starImage, kind: p.kind, text: p.text, image: p.image, video: p.video || null, at: p.at,
    artVotes: (p.artVotes || []).length, voted: !!viewer && (p.artVotes || []).includes(viewer),
    title: p.title || null, goal: p.goal || null, endsAt: p.endsAt || null, backers: (p.backers || []).length, backed: !!viewer && (p.backers || []).includes(viewer),
    user: publicUser(db.users[p.userId]),
    likes: p.likes.length, liked: !!viewer && p.likes.includes(viewer),
    shares: Object.values(p.shares).reduce((a, b) => a + b, 0),
    comments: p.comments.filter((c) => !blocked(viewer, c.userId)).map((c) => ({ ...c, user: publicUser(db.users[c.userId]), canDelete: !!viewer && (viewer === c.userId || viewer === p.userId || isAdmin(viewer)) })),
    canEdit: !!viewer && viewer === p.userId, canDelete: !!viewer && (viewer === p.userId || isAdmin(viewer)), edited: p.editedAt || null,
  };
}

/* ---------- video posts: files go straight from the phone to Vercel Blob storage ---------- */
// Works once a Blob store is connected to the Vercel project (it adds BLOB_READ_WRITE_TOKEN).
const videoReady = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const VIDEO_URL = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/videos\/[\w.-]+$/i;
const VIDEO_MAX_MB = 50;
/* ---------- blocking ---------- */
/** True when `owner` has blocked `other`. */
const blocked = (owner, other) => !!owner && !!other && (db.blocks?.[owner] || []).includes(other);

/* ---------- router ---------- */
export const fanRouter = express.Router();
/** Filled in by server/extras.js (levels, frames, pinned badges...). */
export const hooks = { profile: () => ({}) };
fanRouter.use(express.json({ limit: '5mb' }));
fanRouter.use((req, res, next) => {
  let parts = [];
  try { parts = req.path.split('/').filter(Boolean).map(decodeURIComponent); } catch { return res.status(400).json({ error: 'Bad address' }); }
  if (parts.some(unsafeId)) return res.status(404).json({ error: 'Not found' });
  const load = async () => {
    try { await ensureFresh(); } catch (error) {
      console.error('Fan storage unavailable:', error.code || error.name);
      return res.status(503).json({ error: 'Account storage is temporarily unavailable. Please try again.' });
    }
    req.uid = userFromReq(req);
    next();
  };
  return durable ? requests.run(createState(), load) : load();
});

const route = (fn) => async (req, res) => {
  for (let attempt = 0; ; attempt++) {
    fanState().after.length = 0;
    try {
      const out = await fn(req, res);
      if (req.uid && db.users[req.uid]?.invitedBy && !db.users[req.uid].referralPaid) settleReferral(req.uid);
      if (durable) {
        await flushImages();
        if (!(await flush())) {
          // Someone else saved first: reload their version and run this request again on top of it.
          fanState().dirty = false;
          await ensureFresh(true);
          req.uid = userFromReq(req);
          if (attempt < 9) { await new Promise((r) => setTimeout(r, Math.random() * 40 * (attempt + 1))); continue; }
          throw err('StarLoop is busy right now. Please try again', 503);
        }
      }
      for (const fn of fanState().after.splice(0)) await Promise.resolve().then(fn).catch((e) => console.warn('after save:', e.message));
      if (out !== undefined) res.json(out);
    } catch (e) {
      if (durable && fanState().dirty) await ensureFresh(true).catch(() => {}); // drop half-done changes
      res.status(e.status || 500).json({ error: e.message });
    }
    return;
  }
};
/** Who is signed in (for routes outside this router, e.g. fan chat rooms). */
export async function whoIs(req) { await ensureFresh(); const id = userFromReq(req); return id ? publicUser(db.users[id]) : null; }
const authed = (req) => { need(req.uid, 'Please sign in first', 401); return req.uid; };

// ----- auth -----
fanRouter.post('/auth/signup', route(async (req) => {
  // Bots: a hidden field people never see or fill, and a form filled in under 2 seconds.
  need(!req.body?.website, 'Sign-up failed. Please try again', 400);
  need(!(Number(req.body?.elapsed) >= 0 && Number(req.body.elapsed) < 2000), 'That was quick! Please try again', 400);
  // Many fans share one internet address (mobile carriers, college Wi-Fi), so these limits are generous:
  // 40 tries an hour, and 10 accounts actually created an hour (counted below, once the details are valid).
  await limit(`signuptry:${ipOf(req)}`, 40, 3600, 'Too many sign-up attempts from this network. Try again in an hour');
  const email = clean(req.body?.email, 120).toLowerCase(), pw = String(req.body?.password || '').slice(0, 200), name = clean(req.body?.name, 30);
  need(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email), 'Enter a valid email');
  need(!DISPOSABLE.has(email.split('@')[1]), 'Please use your regular email, not a temporary one');
  need(name.length >= 2, 'Pick a display name (2+ characters)');
  need(!nameProblem(name), nameProblem(name));
  need(req.body?.adult === true, 'You must be 18 or older to join');
  const problem = passwordProblem(pw, email, name);
  need(!problem, problem);
  need(!Object.values(db.users).some((u) => u.email === email), 'An account with this email already exists. Log in instead', 409);
  await limit(`signup:${ipOf(req)}`, 10, 3600, 'Too many new accounts from this network. Try again in an hour');
  const id = newId();
  const ref = refOf(req);
  db.users[id] = { id, email, pass: hashPassword(pw), name, handle: name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18) + id.slice(0, 4), createdAt: now(), invitedBy: db.users[ref] ? ref : null, net: netOf(req) };
  await sendVerify(db.users[id]).catch(() => {});
  if (db.users[ref]) notify(ref, 'invite', `${name} joined StarLoop from your invite`, `/fan/${id}`, id);
  const token = newSession(id);
  save();
  return { token, user: publicUser(db.users[id]) };
}));

fanRouter.post('/auth/login', route(async (req) => {
  const email = clean(req.body?.email, 120).toLowerCase(), pw = String(req.body?.password || '').slice(0, 200);
  // Guessing limits: 30 tries per network and 8 per email every 15 minutes.
  await limit(`login:ip:${ipOf(req)}`, 30, 900, 'Too many login attempts. Wait 15 minutes and try again');
  const failKey = `loginfail:${crypto.createHash('sha256').update(email).digest('hex').slice(0, 24)}`;
  const u = Object.values(db.users).find((x) => x.email === email);
  const ok = checkPassword(pw, u ? u.pass : DUMMY_HASH) && !!u; // same work whether or not the email exists
  if (!ok) {
    await limit(failKey, 8, 900, 'Too many wrong passwords for this account. Wait 15 minutes and try again');
    throw err('Wrong email or password', 401);
  }
  need(!u.banned, 'This account has been suspended for breaking the rules', 403);
  const token = newSession(u.id);
  save();
  return { token, user: publicUser(u) };
}));

// ----- mobile number + OTP (Firebase Phone Auth) -----
// Firebase sends the SMS code and checks it in the browser; we then confirm the result with Google and
// sign the fan in to their StarLoop account for that number. Hidden until FIREBASE_API_KEY and
// FIREBASE_PROJECT_ID are set (the Firebase web config is public by design).
const phoneReady = () => !!(process.env.FIREBASE_API_KEY && process.env.FIREBASE_PROJECT_ID);
fanRouter.get('/auth/phone/config', route(() => phoneReady()
  ? { ready: true, apiKey: process.env.FIREBASE_API_KEY, projectId: process.env.FIREBASE_PROJECT_ID, authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${process.env.FIREBASE_PROJECT_ID}.firebaseapp.com` }
  : { ready: false }));

/** Asks Google which Firebase user an ID token belongs to (checks it was issued for our project). */
async function firebaseUser(raw) {
  const idToken = String(raw || '').slice(0, 4000);
  need(idToken, 'Verify first', 400);
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(process.env.FIREBASE_API_KEY)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) }).catch(() => null);
  const info = r?.ok ? await r.json().catch(() => null) : null;
  return info?.users?.[0] || null;
}

// Continue with Google: Firebase signs the fan in with Google; we match or create the account by email.
fanRouter.post('/auth/google', route(async (req) => {
  need(phoneReady(), 'Google sign-in isn’t available yet', 503);
  await limit(`google:ip:${ipOf(req)}`, 30, 3600, 'Too many attempts. Try again in an hour');
  const fb = await firebaseUser(req.body?.idToken);
  const email = String(fb?.email || '').toLowerCase();
  need(email && fb.emailVerified !== false && (fb.providerUserInfo || []).some((p) => p.providerId === 'google.com'), 'Google sign-in failed. Please try again', 401);
  let u = Object.values(db.users).find((x) => x.email === email);
  if (!u) {
    const name = clean(req.body?.name || fb.displayName, 30);
    if (name.length < 2 || nameProblem(name) || req.body?.adult !== true) return { needName: true, suggested: clean(fb.displayName, 30) };
    await limit(`signup:${ipOf(req)}`, 10, 3600, 'Too many new accounts from this network. Try again in an hour');
    const id = newId(), ref = refOf(req);
    u = db.users[id] = { id, email, verified: true, name, handle: name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18) + id.slice(0, 4), createdAt: now(), invitedBy: db.users[ref] ? ref : null, net: netOf(req) };
    if (db.users[ref]) notify(ref, 'invite', `${name} joined StarLoop from your invite`, `/fan/${id}`, id);
  }
  need(!u.banned, 'This account has been suspended for breaking the rules', 403);
  if (!u.verified) {
    // Nobody had proved they own this email until now, so whoever made the account may not be its owner.
    // Google just proved it: drop the old password, number and sign-ins, and keep only this one.
    const hadPassword = !!u.pass;
    delete u.pass; delete u.phone;
    for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k];
    for (const list of [db.resets, db.verifies]) for (const [k, r] of Object.entries(list || {})) if (r.userId === u.id) delete list[k];
    if (hadPassword) notify(u.id, 'security', 'Your email is confirmed with Google. For safety your old password was removed. You can set a new one in Profile → Account security.', '/profile');
  }
  u.verified = true;
  const token = newSession(u.id);
  save();
  return { token, user: publicUser(u) };
}));

// Forgot password, by mobile OTP: the verified number picks the account, then a new password is set.
fanRouter.post('/auth/phone/reset', route(async (req) => {
  need(phoneReady(), 'Mobile verification isn’t available yet', 503);
  await limit(`reset:ip:${ipOf(req)}`, 20, 3600, 'Too many attempts. Try again in an hour');
  const phone = (await firebaseUser(req.body?.idToken))?.phoneNumber;
  need(/^\+\d{8,15}$/.test(phone || ''), 'That code has expired. Please try again', 401);
  const u = Object.values(db.users).find((x) => x.phone === phone);
  need(u, 'No account uses this number. If you joined with email, log in with Google using the same email, then add your number in Profile → Account security', 404);
  need(!u.banned, 'This account has been suspended for breaking the rules', 403);
  const pw = String(req.body?.password || '').slice(0, 200);
  const problem = passwordProblem(pw, u.email, u.name);
  need(!problem, problem);
  u.pass = hashPassword(pw);
  for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k];
  const token = newSession(u.id);
  save();
  return { token, user: publicUser(u) };
}));

// Add / change the mobile number on a signed-in account (so OTP sign-in and OTP password reset work for it).
fanRouter.post('/me/phone', route(async (req) => {
  const uid = authed(req);
  need(phoneReady(), 'Mobile verification isn’t available yet', 503);
  await limit(`addphone:${uid}`, 10, 3600, 'Too many attempts. Try again in an hour');
  const phone = (await firebaseUser(req.body?.idToken))?.phoneNumber;
  need(/^\+\d{8,15}$/.test(phone || ''), 'That code has expired. Please try again', 401);
  need(!Object.values(db.users).some((x) => x.phone === phone && x.id !== uid), 'This number is already used by another account', 409);
  db.users[uid].phone = phone;
  save();
  return { ok: true, phone: `•••• ${phone.slice(-4)}` };
}));

fanRouter.post('/auth/phone', route(async (req) => {
  need(phoneReady(), 'Mobile sign-in isn’t available yet', 503);
  await limit(`phone:ip:${ipOf(req)}`, 30, 3600, 'Too many attempts. Try again in an hour');
  const phone = (await firebaseUser(req.body?.idToken))?.phoneNumber;
  need(/^\+\d{8,15}$/.test(phone || ''), 'That code has expired. Please try again', 401);
  let u = Object.values(db.users).find((x) => x.phone === phone);
  if (!u) {
    const name = clean(req.body?.name, 30);
    if (name.length < 2) return { needName: true }; // new number: ask for a display name, then call again
    need(!nameProblem(name), nameProblem(name));
    need(req.body?.adult === true, 'You must be 18 or older to join');
    await limit(`signup:${ipOf(req)}`, 10, 3600, 'Too many new accounts from this network. Try again in an hour');
    const id = newId(), ref = refOf(req);
    u = db.users[id] = { id, email: null, phone, verified: true, name, handle: name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18) + id.slice(0, 4), createdAt: now(), invitedBy: db.users[ref] ? ref : null, net: netOf(req) };
    if (db.users[ref]) notify(ref, 'invite', `${name} joined StarLoop from your invite`, `/fan/${id}`, id);
  }
  need(!u.banned, 'This account has been suspended for breaking the rules', 403);
  const token = newSession(u.id);
  save();
  return { token, user: publicUser(u) };
}));

// Change password: needs the current one; every other device is signed out.
fanRouter.post('/auth/password', route(async (req) => {
  const uid = authed(req), u = db.users[uid];
  await limit(`pwchange:${uid}`, 5, 900, 'Too many attempts. Wait 15 minutes and try again');
  // Fans who joined with Google or a mobile number have no password yet: they can set their first one.
  if (u.pass) need(checkPassword(String(req.body?.current || '').slice(0, 200), u.pass), 'Your current password is wrong', 401);
  const next = String(req.body?.next || '').slice(0, 200);
  const problem = passwordProblem(next, u.email, u.name);
  need(!problem, problem);
  u.pass = hashPassword(next);
  const keep = crypto.createHash('sha256').update(/^Bearer ([a-f0-9]{64})$/.exec(req.get('authorization'))[1]).digest('hex');
  for (const [k, s] of Object.entries(db.sessions)) if (s.userId === uid && k !== keep) delete db.sessions[k];
  save();
  return { ok: true };
}));

/* ----- password reset by email (Resend: set RESEND_API_KEY and STARLOOP_MAIL_FROM on Vercel) -----
   The emailed link holds a random token; only its hash is stored. It works once and expires in 30 minutes. */
const RESET_MINUTES = 30;
// STARLOOP_MAIL_LOG=1 (local testing only): write emails to the server log instead of sending them.
const mailReady = () => !!process.env.RESEND_API_KEY || process.env.STARLOOP_MAIL_LOG === '1';
// Never built from the request's Host header: an attacker could fake it so a real reset email links to their
// site. STARLOOP_SITE_URL (e.g. a custom domain) wins, then Vercel's own production address, then localhost.
const siteUrl = () => (process.env.STARLOOP_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:5280')).replace(/\/+$/, '');
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sendMail(to, subject, html, text) {
  if (!process.env.RESEND_API_KEY) { console.log(`[mail log] to ${to}: ${subject}\n${text}`); return; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.STARLOOP_MAIL_FROM || 'StarLoop <onboarding@resend.dev>', to: [to], subject, html, text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) console.warn('reset email failed', r.status, (await r.text()).slice(0, 200));
}

/* ----- email verification (needs the email service, like password reset) ----- */
const netOf = (req) => crypto.createHash('sha256').update(`net:${ipOf(req)}`).digest('hex').slice(0, 16);
async function sendVerify(u) {
  if (!mailReady() || u.verified) return;
  const token = crypto.randomBytes(32).toString('hex');
  db.verifies ||= {};
  for (const [k, v] of Object.entries(db.verifies)) if (v.userId === u.id || new Date(v.expires) < new Date()) delete db.verifies[k];
  db.verifies[crypto.createHash('sha256').update(token).digest('hex')] = { userId: u.id, expires: new Date(Date.now() + 3 * 864e5).toISOString() };
  save();
  const link = `${siteUrl()}/verify?token=${token}`;
  await sendMail(u.email, 'Confirm your StarLoop email',
    `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#2b2145">
      <h2 style="margin:0 0 12px">Welcome to StarLoop, ${escHtml(u.name)}!</h2>
      <p>Confirm your email to unlock Stars rewards and invite bonuses.</p>
      <p style="margin:24px 0"><a href="${link}" style="background:#7b4fd0;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Confirm my email</a></p>
      <p style="font-size:13px;color:#6a5b7a">This link expires in 3 days. If you didn’t sign up, ignore this email.</p></div>`,
    `Confirm your StarLoop email (expires in 3 days): ${link}`);
}
/** Real-money features need a confirmed email, once email sending is set up. */
const emailOk = (uid) => !mailReady() || !!db.users[uid]?.verified;
fanRouter.post('/auth/verify', route(async (req) => {
  await limit(`verify:ip:${ipOf(req)}`, 30, 3600, 'Too many attempts. Try again in an hour');
  const token = String(req.body?.token || '');
  need(/^[a-f0-9]{64}$/.test(token), 'This link is invalid', 400);
  const key = crypto.createHash('sha256').update(token).digest('hex');
  const v = db.verifies?.[key];
  need(v && new Date(v.expires) > new Date() && db.users[v.userId], 'This link has expired. Ask for a new one from your Profile', 400);
  db.users[v.userId].verified = now();
  delete db.verifies[key];
  save();
  return { ok: true };
}));
fanRouter.post('/auth/verify/resend', route(async (req) => {
  const uid = authed(req);
  need(mailReady(), 'Email isn’t set up yet', 503);
  need(!db.users[uid].verified, 'Your email is already confirmed');
  await limit(`verifysend:${uid}`, 3, 3600, 'We already sent a few emails. Check your inbox and spam folder');
  await sendVerify(db.users[uid]);
  return { ok: true };
}));

fanRouter.get('/auth/reset-available', route(() => ({ available: mailReady() })));

// Always answers the same way, so it can't be used to find out which emails have accounts.
fanRouter.post('/auth/forgot', route(async (req) => {
  need(mailReady(), 'Password reset by email isn’t set up yet', 503);
  await limit(`forgot:ip:${ipOf(req)}`, 10, 3600, 'Too many reset requests from this network. Try again in an hour');
  const email = clean(req.body?.email, 120).toLowerCase();
  need(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email), 'Enter a valid email');
  const u = Object.values(db.users).find((x) => x.email === email);
  if (u && (await hit(`forgot:${u.id}`, 3600)) <= 3) { // at most 3 emails an hour per account
    const token = crypto.randomBytes(32).toString('hex');
    db.resets ||= {};
    for (const [k, r] of Object.entries(db.resets)) if (r.userId === u.id || new Date(r.expires) < new Date()) delete db.resets[k]; // one live link per account
    db.resets[crypto.createHash('sha256').update(token).digest('hex')] = { userId: u.id, expires: new Date(Date.now() + RESET_MINUTES * 60_000).toISOString() };
    save();
    const link = `${siteUrl()}/reset?token=${token}`;
    await sendMail(u.email, 'Reset your StarLoop password',
      `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#2b2145">
        <h2 style="margin:0 0 12px">Reset your password</h2>
        <p>Hi ${escHtml(u.name)}, we got a request to reset the password for your StarLoop account.</p>
        <p style="margin:24px 0"><a href="${link}" style="background:#7b4fd0;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
        <p style="font-size:13px;color:#6a5b7a">This link works once and expires in ${RESET_MINUTES} minutes. If you didn’t ask for this, ignore this email; your password stays the same.</p>
      </div>`,
      `Hi ${u.name}, reset your StarLoop password here (works once, expires in ${RESET_MINUTES} minutes): ${link}\nIf you didn't ask for this, ignore this email.`);
  }
  return { ok: true };
}));

// Sets the new password from an emailed link, signs out every device, and logs this one in.
fanRouter.post('/auth/reset', route(async (req) => {
  await limit(`reset:ip:${ipOf(req)}`, 20, 3600, 'Too many attempts. Try again in an hour');
  const token = String(req.body?.token || '');
  need(/^[a-f0-9]{64}$/.test(token), 'This reset link is invalid. Ask for a new one', 400);
  const key = crypto.createHash('sha256').update(token).digest('hex');
  const r = db.resets?.[key];
  need(r && new Date(r.expires) > new Date() && db.users[r.userId], 'This reset link has expired or was already used. Ask for a new one', 400);
  const u = db.users[r.userId];
  const pw = String(req.body?.password || '').slice(0, 200);
  const problem = passwordProblem(pw, u.email, u.name);
  need(!problem, problem);
  u.pass = hashPassword(pw);
  delete db.resets[key];
  for (const [k, s] of Object.entries(db.sessions)) if (s.userId === u.id) delete db.sessions[k];
  const fresh = newSession(u.id);
  save();
  return { token: fresh, user: publicUser(u) };
}));

// Sign out on every device (e.g. a lost phone).
fanRouter.post('/auth/logout-all', route((req) => {
  const uid = authed(req);
  for (const [k, s] of Object.entries(db.sessions)) if (s.userId === uid) delete db.sessions[k];
  save();
  return { ok: true };
}));

fanRouter.post('/auth/logout', route((req) => {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.get('authorization') || '');
  if (m) delete db.sessions[crypto.createHash('sha256').update(m[1]).digest('hex')];
  save();
  return { ok: true };
}));

fanRouter.get('/me', route((req) => { const u = db.users[authed(req)]; return { ...publicUser(u), verified: !!u.verified, mailReady: mailReady(), hasPassword: !!u.pass, phone: u.phone ? `•••• ${u.phone.slice(-4)}` : null }; }));

fanRouter.post('/me', route((req) => {
  const u = db.users[authed(req)];
  const { name, bio, avatar } = req.body || {};
  if (name !== undefined) { const n = clean(name, 30); need(n.length >= 2, 'Name too short'); need(!nameProblem(n), nameProblem(n)); u.name = n; }
  if (bio !== undefined) u.bio = tidy(bio, 160);
  if (avatar) u.avatar = saveImage(avatar);
  save();
  return publicUser(u);
}));

// ----- users -----
fanRouter.get('/users/:id', route((req) => {
  const u = db.users[req.params.id];
  need(u, 'Fan not found', 404);
  const viewer = req.uid;
  const posts = db.posts.filter((p) => p.userId === u.id).sort((a, b) => b.at.localeCompare(a.at));
  const clubs = Object.entries(db.clubs).filter(([, c]) => c.members.includes(u.id)).map(([starId, c]) => ({ starId, starName: c.starName, starImage: c.starImage }));
  const followers = Object.values(db.fanFollows).filter((list) => list.includes(u.id)).length;
  const stars = new Set([...Object.keys(db.clubs), ...db.posts.map((p) => p.starId), ...Object.values(db.checkins).map((c) => c.starId), ...Object.keys(db.quiz)]);
  const points = [...stars].map((s) => fanScores(s).find((x) => x.user?.id === u.id)?.points || 0).reduce((a, b) => a + b, 0);
  return {
    ...publicUser(u),
    stats: { posts: posts.length, clubs: clubs.length, followers, following: (db.fanFollows[u.id] || []).length, points },
    badges: badgesFor(u.id),
    ...hooks.profile(u.id, viewer),
    following: !!viewer && (db.fanFollows[viewer] || []).includes(u.id),
    clubs,
    posts: posts.map((p) => postView(p, viewer)),
  };
}));

fanRouter.post('/users/:id/follow', route((req) => {
  const by = authed(req), target = req.params.id;
  need(db.users[target] && by !== target, 'Invalid follow');
  const list = (db.fanFollows[by] ||= []);
  const i = list.indexOf(target);
  need(i >= 0 || (!blocked(target, by) && !blocked(by, target)), 'You can’t follow this fan');
  if (i >= 0) list.splice(i, 1);
  else { list.push(target); notify(target, 'follow', `${db.users[by].name} started following you`, `/fan/${by}`, by); }
  save();
  return { following: i < 0 };
}));

// ----- celebrity clubs -----
fanRouter.get('/club/:starId', route((req) => {
  const star = starKey(req.params.starId), viewer = req.uid;
  const club = db.clubs[star] || { members: [] };
  const followers = db.starFollows[star] || [];
  return {
    starId: star, members: club.members.length, followers: followers.length,
    // Club rank by members: #1 is the biggest club; clubs with no members are unranked.
    clubRank: club.members.length ? 1 + Object.values(db.clubs).filter((c) => (c.members?.length || 0) > club.members.length).length : null,
    clubCount: Object.values(db.clubs).filter((c) => c.members?.length).length,
    champion: battleChampion(star), artTop: weeklyArt(star).filter((p) => !blocked(viewer, p.userId)).slice(0, 3).map((p) => postView(p, viewer)),
    joined: !!viewer && club.members.includes(viewer), following: !!viewer && followers.some((f) => (f.id || f) === viewer),
    ...(() => { const all = fanScores(star), i = viewer ? all.findIndex((f) => f.user?.id === viewer) : -1; return { topFans: all.slice(0, 20), myRank: i >= 0 ? i + 1 : null, myPoints: i >= 0 ? all[i].points : 0, totalFans: all.length }; })(),
    posts: db.posts.filter((p) => p.starId === star && !blocked(viewer, p.userId)).sort((a, b) => b.at.localeCompare(a.at)).map((p) => postView(p, viewer)),
  };
}));

/** A star's name and photo, always from our own star list: never from the fan's request, or anyone could rename a club. */
async function starMeta(star) {
  const found = await within(findStar(star).then((s) => ({ s })), 6000, null);
  const club = db.clubs[star];
  need(!found || found.s || club, 'Unknown star', 404); // the list answered and has no such star
  if (found?.s) return { starName: found.s.name, starImage: found.s.image || '' };
  return { starName: club?.starName || star.replace(/_/g, ' ').replace(/ \(.*\)$/, ''), starImage: club?.starImage || '' };
}

fanRouter.post('/club/:starId/join', route(async (req) => {
  const by = authed(req), star = starKey(req.params.starId), meta = await starMeta(star);
  const club = (db.clubs[star] ||= { members: [] });
  Object.assign(club, meta);
  const i = club.members.indexOf(by);
  i >= 0 ? club.members.splice(i, 1) : club.members.push(by);
  rankAlerts(star, club.starName);
  save();
  return { joined: i < 0, members: club.members.length };
}));

fanRouter.post('/club/:starId/follow', route(async (req) => {
  const by = authed(req), star = starKey(req.params.starId), meta = await starMeta(star);
  const list = (db.starFollows[star] ||= []);
  const i = list.findIndex((f) => (f.id || f) === by);
  if (i >= 0) list.splice(i, 1);
  else list.push({ id: by, at: now(), ...meta });
  save();
  return { following: i < 0, followers: list.length };
}));

fanRouter.post('/club/:starId/posts', route(async (req) => {
  const userId = authed(req), star = starKey(req.params.starId);
  await limit(`post:${userId}`, 20, 3600, 'You’re posting a lot. Take a short break and try again later');
  const meta = await starMeta(star), { text, kind, image, goal, endsAt, title } = req.body || {};
  const t = tidy(text, 1000);
  const video = videoReady() && VIDEO_URL.test(String(req.body?.video || '')) ? String(req.body.video).slice(0, 400) : null;
  const ttl = kind === 'campaign' ? tidy(title, 80) : '';
  if (kind === 'campaign') need(ttl, 'Give your campaign a title');
  need(t || image || video, 'Write something or add a photo or video');
  const CONTEST = ['art', 'meme', 'edit'];
  if (CONTEST.includes(kind)) need(image, 'Contest entries need a photo or image');
  const isCampaign = kind === 'campaign';
  const g = isCampaign ? Math.round(Number(goal) || 0) : 0;
  if (isCampaign) need(g >= 2 && g <= 1000000, 'Set a goal between 2 and 1,000,000 fans');
  const end = isCampaign && endsAt ? new Date(endsAt) : null;
  if (end) need(!isNaN(end) && end > new Date(), 'End date must be in the future');
  const p = {
    id: newId(), starId: star, ...meta, userId, kind: isCampaign ? 'campaign' : CONTEST.includes(kind) ? kind : 'post', ...(CONTEST.includes(kind) ? { artVotes: [] } : {}),
    text: t, image: saveImage(image), ...(video ? { video } : {}), at: now(), likes: [], shares: {}, comments: [],
    ...(isCampaign ? { title: ttl, goal: g, endsAt: end ? end.toISOString() : null, backers: [userId] } : {}),
  };
  db.posts.push(p);
  award(userId, 'post', p.id);
  rankAlerts(star, p.starName);
  save();
  return postView(p, userId);
}));

const findPost = (id) => { const p = db.posts.find((x) => x.id === id); need(p, 'Post not found', 404); return p; };
const postLink = (p) => `/post/${p.id}`;

fanRouter.post('/posts/:id/comments', route(async (req) => {
  const userId = authed(req), p = findPost(req.params.id), t = tidy(req.body?.text, 500);
  await limit(`comment:${userId}`, 60, 3600, 'You’re commenting a lot. Take a short break');
  need(!blocked(p.userId, userId), 'You can’t comment on this fan’s posts');
  need(t, 'Comment is empty');
  p.comments.push({ id: newId(), userId, text: t, at: now() });
  if (p.userId !== userId) award(userId, 'comment', p.id); // first comment on each post only
  notify(p.userId, 'comment', `${db.users[userId].name} commented: “${t.slice(0, 60)}”`, postLink(p), userId);
  rankAlerts(p.starId, p.starName);
  save();
  return postView(p, userId);
}));

// Owners can edit the text of their post, and delete it; admins can delete any post.
fanRouter.post('/posts/:id/edit', route((req) => {
  const uid = authed(req), p = findPost(req.params.id), t = tidy(req.body?.text, 2000);
  need(p.userId === uid, 'You can only edit your own posts', 403);
  need(t || p.image || p.video, 'Post is empty');
  if (p.kind === 'campaign' && req.body?.title !== undefined) { const ttl = tidy(req.body.title, 80); need(ttl, 'Give your campaign a title'); p.title = ttl; }
  p.text = t; p.editedAt = now();
  save();
  return postView(p, uid);
}));
fanRouter.post('/posts/:id/delete', route((req) => {
  const uid = authed(req), p = findPost(req.params.id);
  need(p.userId === uid || isAdmin(uid), 'You can only delete your own posts', 403);
  // Stars earned for posting come back off, so posting and deleting can't farm Stars.
  const key = `post:${p.userId}:${p.id}`;
  if (db.starOnce?.[key] && db.users[p.userId]) { delete db.starOnce[key]; addStars(p.userId, 'post', -STARS.post, 'Post deleted'); }
  db.posts = db.posts.filter((x) => x.id !== p.id);
  dropMedia([p.image, p.video]);
  db.notifications = db.notifications.filter((n) => !String(n.link || '').includes(p.id));
  save();
  return { ok: true };
}));
// Comment writers, the post's owner and admins can delete a comment.
fanRouter.post('/posts/:id/comments/:cid/delete', route((req) => {
  const uid = authed(req), p = findPost(req.params.id);
  const c = p.comments.find((x) => x.id === req.params.cid);
  need(c, 'Comment not found', 404);
  need(c.userId === uid || p.userId === uid || isAdmin(uid), 'You can’t delete this comment', 403);
  p.comments = p.comments.filter((x) => x.id !== c.id);
  save();
  return postView(p, uid);
}));

fanRouter.post('/posts/:id/like', route((req) => {
  const by = authed(req), p = findPost(req.params.id);
  const i = p.likes.indexOf(by);
  if (i >= 0) p.likes.splice(i, 1);
  else { p.likes.push(by); notify(p.userId, 'like', `${db.users[by].name} liked your post`, postLink(p), by); }
  rankAlerts(p.starId, p.starName);
  save();
  return postView(p, by);
}));

fanRouter.post('/posts/:id/share', route((req) => {
  const by = authed(req), p = findPost(req.params.id);
  p.shares[by] = (p.shares[by] || 0) + 1;
  award(by, 'share', `post:${p.id}`);
  if (p.shares[by] === 1) notify(p.userId, 'share', `${db.users[by].name} shared your post`, postLink(p), by);
  rankAlerts(p.starId, p.starName);
  save();
  return postView(p, by);
}));

fanRouter.post('/posts/:id/back', route((req) => {
  const by = authed(req), p = findPost(req.params.id);
  need(p.kind === 'campaign', 'Only campaigns can be joined');
  need(!p.endsAt || new Date(p.endsAt) > new Date(), 'This campaign has ended');
  p.backers ||= [];
  const i = p.backers.indexOf(by);
  if (i >= 0) { need(by !== p.userId, 'You started this campaign'); p.backers.splice(i, 1); }
  else {
    p.backers.push(by);
    notify(p.userId, 'campaign', `${db.users[by].name} joined your campaign (${p.backers.length}/${p.goal})`, postLink(p), by);
    if (p.backers.length === p.goal) p.backers.forEach((u) => notify(u, 'campaign', `Campaign goal reached: ${p.goal} fans for ${p.starName}!`, postLink(p)));
  }
  rankAlerts(p.starId, p.starName);
  save();
  return postView(p, by);
}));

// ----- release countdown & check-ins -----
fanRouter.get('/club/:starId/release', route(async (req) => {
  const star = await findStar(starKey(req.params.starId));
  need(star, 'Unknown star', 404);
  const film = await within(nextRelease(star), 6000, null); // first lookup of a star with many films can be slow; it finishes in the background
  if (!film) return { film: null };
  // New film announced: tell the star's followers and club members once.
  db.lastFilm ||= {};
  const prevFilm = db.lastFilm[star.id];
  if (prevFilm !== film.qid) {
    db.lastFilm[star.id] = film.qid;
    if (prevFilm && film.upcoming) {
      const fans = new Set([...(db.starFollows[star.id] || []).map((f) => f.id || f), ...(db.clubs[star.id]?.members || [])]);
      fans.forEach((uid) => notify(uid, 'film', `${star.name} has a new film: ${film.title}${film.date ? ` (${film.date})` : ''}`, `/film/${film.qid}`));
    }
    save();
  }
  const c = db.checkins[film.qid] || { fans: {} };
  const fans = Object.values(c.fans);
  const ratings = fans.filter((f) => f.rating).map((f) => f.rating);
  const mine = req.uid ? c.fans[req.uid] || null : null;
  return {
    film,
    going: fans.filter((f) => f.status === 'going').length,
    watched: fans.filter((f) => f.status === 'watched').length,
    fdfs: fans.filter((f) => f.fdfs).length,
    // Fans going, by city (from fans who shared their location), biggest first.
    cities: Object.entries(fans.filter((f) => f.status === 'going' && f.city).reduce((m, f) => ({ ...m, [f.city]: (m[f.city] || 0) + 1 }), {}))
      .map(([city, n]) => ({ city, n })).sort((a, b) => b.n - a.n).slice(0, 6),
    rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    ratings: ratings.length,
    mine,
    hype: hypeOf(star.id, fans),
  };
}));

/** 0–100 buzz for a release: fans going / FDFS, club posts this week and club size. */
function hypeOf(starId, fans) {
  const week = Date.now() - 7 * 864e5;
  const posts = db.posts.filter((p) => p.starId === starId && new Date(p.at).getTime() > week).length;
  const raw = fans.filter((f) => f.status === 'going').length * 3 + fans.filter((f) => f.fdfs).length * 5 + posts * 2 + (db.clubs[starId]?.members.length || 0) * 0.5;
  const score = Math.round(100 * (1 - Math.exp(-raw / 60)));
  return { score, label: score >= 85 ? 'Mass hysteria' : score >= 60 ? 'On fire' : score >= 30 ? 'Buzzing' : score > 0 ? 'Warming up' : 'Be the first' };
}

fanRouter.post('/club/:starId/release/:filmQid', route(async (req) => {
  const uid = authed(req), starId = starKey(req.params.starId), qid = clean(req.params.filmQid, 20);
  const { status, rating } = req.body || {};
  need(['going', 'watched', 'none'].includes(status), 'Invalid status');
  const star = await findStar(starId);
  need(star, 'Unknown star', 404);
  const film = await nextRelease(star);
  need(film && film.qid === qid, 'That film is not the current release for this star');
  if (status === 'watched') need(!film.date || film.date <= new Date().toISOString().slice(0, 10), 'You can rate it once it has released');
  const c = (db.checkins[qid] ||= { starId, title: film.title, date: film.date, fans: {} });
  Object.assign(c, { starName: star.name, starImage: star.image, poster: film.poster || c.poster || null, description: film.description || c.description || '' });
  if (status === 'none') delete c.fans[uid];
  else {
    const r = status === 'watched' && rating ? Math.round(Number(rating)) : null;
    if (r !== null) need(r >= 1 && r <= 5, 'Rating must be 1–5');
    // FDFS = marked "going" before release, or "watched" on the release day itself (India time).
    const today = new Date(Date.now() + IST).toISOString().slice(0, 10);
    const fdfs = !!film.date && ((status === 'going' && today <= film.date) || (status === 'watched' && today === film.date) || !!c.fans[uid]?.fdfs);
    const city = cityName(req.body?.city) || c.fans[uid]?.city || null;
    const review = status === 'watched' ? tidy(req.body?.review, 280) || c.fans[uid]?.review || '' : '';
    c.fans[uid] = { ...c.fans[uid], status, rating: r ?? (status === 'watched' ? c.fans[uid]?.rating ?? null : null), at: now(), fdfs, city, review };
  }
  rankAlerts(starId, star.name);
  save();
  return { ok: true };
}));

// ----- notifications (stored + live news for followed stars) -----
fanRouter.get('/notifications', route(async (req) => {
  const uid = authed(req), u = db.users[uid];
  const stored = db.notifications.filter((n) => n.userId === uid).slice(-60);
  const since = u.lastNewsSeen || new Date(Date.now() - 48 * 3600_000).toISOString();
  const followed = Object.entries(db.starFollows).filter(([, list]) => list.some((f) => (f.id || f) === uid)).slice(0, 8);
  const newsItems = (await Promise.all(followed.map(async ([starId, list]) => {
    const meta = list.find((f) => (f.id || f) === uid);
    const name = meta.starName || starId.replace(/_/g, ' ').replace(/ \(.*\)$/, '');
    const items = await news(name, 3, name).catch(() => []);
    return items.filter((n) => n.publishedAt && n.publishedAt > new Date(Date.now() - 72 * 3600_000).toISOString())
      .map((n) => ({ id: `news:${n.url}`, type: /instagram|tweet|X post|posts? on X|social media|shares? (a )?(new )?(photo|video|pic|post)|selfie|reel/i.test(n.title) ? 'social' : 'news', text: `${name}: ${n.title}`, link: n.url, external: true, image: meta.starImage, at: n.publishedAt, read: n.publishedAt <= since,
        story: { url: n.url, title: n.title, summary: n.summary, image: n.image, source: n.source, publishedAt: n.publishedAt }, star: { id: starId, name, image: meta.starImage } }));
  }))).flat();
  const all = [...stored.map((n) => ({ ...n, actor: publicUser(db.users[n.actorId]) })), ...newsItems].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
  return { unread: all.filter((n) => !n.read).length, items: all };
}));

fanRouter.post('/notifications/read', route((req) => {
  const uid = authed(req);
  db.notifications.forEach((n) => { if (n.userId === uid) n.read = true; });
  db.users[uid].lastNewsSeen = now();
  save();
  return { ok: true };
}));

/* =====================================================================
   Weeks (Monday 00:00 IST), fan art of the week, star vs star battles,
   personal feed, release-day watch parties
   ===================================================================== */
const IST = 5.5 * 3600_000;
function weekStart(offsetWeeks = 0, at = Date.now()) {
  const d = new Date(at + IST);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - day + offsetWeeks * 7);
  return new Date(d.getTime() - IST);
}
const weekKey = (offset = 0) => new Date(weekStart(offset).getTime() + IST).toISOString().slice(0, 10);
const todayIST = () => new Date(Date.now() + IST).toISOString().slice(0, 10);

/* ---------- fan art ---------- */
export function weeklyArt(star, offset = 0, kind = 'art') {
  const from = weekStart(offset).toISOString(), to = weekStart(offset + 1).toISOString();
  return db.posts
    .filter((p) => p.kind === kind && (!star || p.starId === star) && p.at >= from && p.at < to)
    .sort((a, b) => (b.artVotes?.length || 0) - (a.artVotes?.length || 0) || a.at.localeCompare(b.at));
}
function isFeaturedArt(p) {
  const at = new Date(p.at).getTime();
  const offset = Math.round((weekStart(0, at).getTime() - weekStart(0).getTime()) / (7 * 86400_000));
  if (offset >= 0) return false; // only finished weeks award the badge
  const top = weeklyArt(p.starId, offset, p.kind).slice(0, 3);
  return top.some((x) => x.id === p.id) && (p.artVotes?.length || 0) >= 1;
}

fanRouter.post('/posts/:id/vote', route((req) => {
  const by = authed(req), p = findPost(req.params.id);
  need(['art', 'meme', 'edit'].includes(p.kind), 'Only contest entries can be voted on');
  p.artVotes ||= [];
  const i = p.artVotes.indexOf(by);
  if (i >= 0) p.artVotes.splice(i, 1);
  else {
    need(by !== p.userId, 'You cannot vote for your own art');
    p.artVotes.push(by);
    notify(p.userId, 'like', `${db.users[by].name} voted for your ${p.kind === 'art' ? 'fan art' : p.kind === 'meme' ? 'meme' : 'fan edit'}`, postLink(p), by);
  }
  rankAlerts(p.starId, p.starName);
  save();
  return postView(p, by);
}));

fanRouter.get('/art/top', route((req) => {
  const star = req.query.starId ? starKey(req.query.starId) : null;
  return weeklyArt(star).filter((p) => !blocked(req.uid, p.userId)).slice(0, 3).map((p) => postView(p, req.uid));
}));

/* ---------- star vs star battles (one per industry per week) ---------- */
const BATTLE_INDUSTRIES = ['tollywood', 'kollywood', 'bollywood', 'sandalwood', 'mollywood', 'hollywood'];
async function battleFor(industry, offset = 0) {
  const key = `${weekKey(offset)}|${industry}`;
  if (db.battles[key]) return db.battles[key];
  if (offset !== 0) return null;
  const top = (await industryStars(industry, 'global')).slice(0, 2);
  if (top.length < 2) return null;
  const pick = (s) => ({ id: s.id, name: s.name, image: s.image, score: s.score });
  db.battles[key] = { week: weekKey(), industry, a: pick(top[0]), b: pick(top[1]), votes: {} };
  save();
  return db.battles[key];
}
function tally(b) {
  const t = { a: { votes: 0, weighted: 0 }, b: { votes: 0, weighted: 0 } };
  Object.values(b.votes).forEach((v) => { t[v.pick].votes += 1; t[v.pick].weighted += v.weight; });
  return t;
}
function battleChampion(star) {
  for (const ind of BATTLE_INDUSTRIES) {
    const b = db.battles[`${weekKey(-1)}|${ind}`];
    if (!b) continue;
    const t = tally(b);
    if (t.a.weighted === t.b.weighted) continue;
    const winner = t.a.weighted > t.b.weighted ? b.a : b.b;
    if (winner.id === star) return { week: b.week, against: (winner === b.a ? b.b : b.a).name, weighted: Math.max(t.a.weighted, t.b.weighted) };
  }
  return null;
}
const battleView = (b, viewer) => b && ({
  week: b.week, industry: b.industry, endsAt: weekStart(1).toISOString(),
  a: { ...b.a, ...tally(b).a }, b: { ...b.b, ...tally(b).b },
  myVote: viewer ? b.votes[viewer]?.pick || null : null,
});

fanRouter.get('/battle', route(async (req) => {
  const ind = BATTLE_INDUSTRIES.includes(req.query.industry) ? req.query.industry : 'tollywood';
  const [cur, last] = await Promise.all([battleFor(ind), battleFor(ind, -1)]);
  return { current: battleView(cur, req.uid), last: battleView(last, req.uid) };
}));

fanRouter.post('/battle/vote', route(async (req) => {
  const uid = authed(req);
  const ind = BATTLE_INDUSTRIES.includes(req.body?.industry) ? req.body.industry : null;
  need(ind, 'Unknown industry');
  const pick = req.body?.pick;
  need(pick === 'a' || pick === 'b', 'Pick a or b');
  const b = await battleFor(ind);
  need(b, 'No battle this week');
  need(!b.votes[uid], 'You already voted in this battle');
  const starId = b[pick].id;
  const isTopFan = fanScores(starId).slice(0, 10).some((f) => f.user?.id === uid);
  b.votes[uid] = { pick, weight: isTopFan ? 2 : 1, at: now() };
  award(uid, 'vote', `${ind}:${b.week}`);
  save();
  return battleView(b, uid);
}));

/* ---------- campaign engine: goal + countdown + wall, shared by birthday drives and FDFS ---------- */
// db.campaigns[key] = { kind, starId, starName, title, goal, endsAt, entries: { uid: { text, at } } }
const CAMPAIGN_GOAL = { birthday: 100, fdfs: 50 };
function campaign(key, init) {
  if (!db.campaigns[key] && init) { db.campaigns[key] = { ...init, entries: {} }; save(); }
  return db.campaigns[key] || null;
}
const campaignView = (c, viewer) => c && ({
  key: c.key, kind: c.kind, starId: c.starId, starName: c.starName, title: c.title, goal: c.goal, endsAt: c.endsAt,
  count: Object.keys(c.entries).length, reached: Object.keys(c.entries).length >= c.goal,
  joined: !!viewer && !!c.entries[viewer],
  wall: Object.entries(c.entries).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 30)
    .map(([uid, e]) => ({ user: publicUser(db.users[uid]), text: e.text, city: e.city || null, at: e.at })).filter((e) => e.user),
});
function joinCampaign(c, uid, text, city) {
  need(c, 'Campaign not found', 404);
  need(!c.endsAt || new Date(c.endsAt) > new Date(), 'This campaign has ended');
  const before = Object.keys(c.entries).length;
  c.entries[uid] = { text: clean(text, 140), city: clean(city, 40) || null, at: c.entries[uid]?.at || now() };
  if (before < c.goal && Object.keys(c.entries).length >= c.goal) {
    Object.keys(c.entries).forEach((id) => notify(id, 'goal', `Goal reached! ${c.goal} fans joined ${c.title}`, `/star/${encodeURIComponent(c.starId)}`));
  }
  save();
}

/* ----- birthday drives (a wish wall opens 14 days before and closes the day after) ----- */
const BDAY_OPEN = Number(process.env.STARLOOP_BDAY_OPEN) || 14; // env override for testing
async function birthdayCampaign(star) {
  const birth = (await starFacts(star).catch(() => ({}))).birth;
  if (!birth) return { birth: null, days: null, campaign: null };
  const days = daysToBirthday(birth);
  const open = days <= BDAY_OPEN;
  const year = new Date(Date.now() + IST + days * 864e5).getUTCFullYear();
  const key = `bday:${star.id}:${year}`;
  const endsAt = new Date(Date.now() + (days + 2) * 864e5).toISOString().slice(0, 10) + 'T00:00:00+05:30';
  const c = open ? campaign(key, { key, kind: 'birthday', starId: star.id, starName: star.name, title: `${star.name}'s birthday wish wall`, goal: CAMPAIGN_GOAL.birthday, endsAt }) : db.campaigns[key] || null;
  return { birth, days, age: Number(String(year)) - Number(birth.slice(0, 4)), campaign: c };
}

fanRouter.get('/birthdays', route(async (req) => {
  const list = (await industryStars(BATTLE_INDUSTRIES.includes(req.query.industry) ? req.query.industry : 'tollywood', 'global')).slice(0, 40);
  const dates = await birthdays(list).catch(() => ({}));
  return list.filter((s) => dates[s.id]).map((s) => {
    const days = daysToBirthday(dates[s.id]);
    const c = db.campaigns[`bday:${s.id}:${new Date(Date.now() + IST + days * 864e5).getUTCFullYear()}`];
    return { id: s.id, name: s.name, image: s.image, birth: dates[s.id], days, wishes: c ? Object.keys(c.entries).length : 0 };
  }).filter((s) => s.days <= 30).sort((a, b) => a.days - b.days).slice(0, 12);
}));

fanRouter.get('/club/:starId/birthday', route(async (req) => {
  const star = await findStar(starKey(req.params.starId));
  need(star, 'Unknown star', 404);
  const b = await birthdayCampaign(star);
  return { birth: b.birth, days: b.days, age: b.age ?? null, open: b.days !== null && b.days <= BDAY_OPEN, campaign: campaignView(b.campaign, req.uid) };
}));

fanRouter.post('/club/:starId/birthday', route(async (req) => {
  const uid = authed(req);
  const star = await findStar(starKey(req.params.starId));
  need(star, 'Unknown star', 404);
  const b = await birthdayCampaign(star);
  need(b.campaign && b.days <= BDAY_OPEN, 'The wish wall opens two weeks before the birthday');
  const text = tidy(req.body?.text, 140);
  need(text.length >= 2, 'Write a short wish');
  joinCampaign(b.campaign, uid, text, req.body?.city);
  rankAlerts(star.id, star.name);
  return campaignView(b.campaign, uid);
}));

/* ----- invites & fan tiers -----
   An invite only counts once the new fan does something real (joins/follows a club, votes, posts,
   wishes or checks in), so throwaway sign-ups don't climb the tiers. */
const TIERS = [[0, 'Fan'], [1, 'Bronze Fan'], [3, 'Silver Fan'], [10, 'Gold Fan'], [25, 'Platinum Fan']];
function isActiveFan(uid) {
  return Object.values(db.clubs).some((c) => c.members.includes(uid))
    || Object.values(db.starFollows).some((l) => l.some((f) => (f.id || f) === uid))
    || Object.values(db.battles).some((b) => b.votes[uid])
    || Object.values(db.cityVotes || {}).some((v) => v[uid])
    || Object.values(db.campaigns || {}).some((c) => c.entries[uid])
    || Object.values(db.checkins).some((c) => c.fans[uid])
    || db.posts.some((p) => p.userId === uid);
}
function inviteStats(uid) {
  const invited = Object.values(db.users).filter((u) => u.invitedBy === uid);
  const active = invited.filter((u) => isActiveFan(u.id)).length;
  const i = TIERS.reduce((k, [min], j) => (active >= min ? j : k), 0);
  const next = TIERS[i + 1] || null;
  return { invited: invited.length, active, tier: TIERS[i][1], next: next ? { tier: next[1], need: next[0] - active } : null };
}

fanRouter.get('/invites', route((req) => {
  const uid = authed(req);
  return { code: uid, by: db.users[uid].name, ...inviteStats(uid) };
}));

/* ----- city battles: which city backs a star the most (one city per fan per star) ----- */
const cityName = (c) => clean(String(c || '').replace(/^Near\s+/i, ''), 40);
function cityBoard(starId, viewer) {
  const votes = db.cityVotes[starId] || {};
  const counts = {};
  Object.values(votes).forEach((v) => { counts[v.city] = (counts[v.city] || 0) + 1; });
  const cities = Object.entries(counts).map(([city, fans]) => ({ city, fans })).sort((a, b) => b.fans - a.fans);
  const mine = viewer ? votes[viewer] || null : null;
  return { cities: cities.slice(0, 8), totalFans: Object.keys(votes).length, myCity: mine?.city || null, myCityRank: mine ? cities.findIndex((c) => c.city === mine.city) + 1 : null };
}

fanRouter.get('/club/:starId/cities', route((req) => cityBoard(starKey(req.params.starId), req.uid)));

fanRouter.post('/club/:starId/cities', route((req) => {
  const uid = authed(req), star = starKey(req.params.starId);
  const city = cityName(req.body?.city);
  need(city.length >= 2 && /^[\p{L} .'-]+$/u.test(city), 'Pick a city');
  const votes = (db.cityVotes[star] ||= {});
  const prev = votes[uid];
  // Fans can move their city at most once a day, so one person can't hop around boosting cities.
  need(!prev || prev.city === city || Date.now() - new Date(prev.at) > 864e5, 'You can change your city once a day');
  if (!prev || prev.city !== city) votes[uid] = { city, at: now() };
  save();
  return cityBoard(star, uid);
}));

/* ---------- personal feed ---------- */
function interestsOf(uid) {
  const w = new Map();
  const bump = (star, n, why) => {
    if (!star) return;
    const cur = w.get(star) || { score: 0, why, top: 0 };
    cur.score += n;
    if (n > cur.top) { cur.why = why; cur.top = n; }
    w.set(star, cur);
  };
  Object.entries(db.starFollows).forEach(([star, list]) => { if (list.some((f) => (f.id || f) === uid)) bump(star, 5, 'follow'); });
  Object.entries(db.clubs).forEach(([star, c]) => { if (c.members.includes(uid)) bump(star, 4, 'club'); });
  Object.entries(db.quiz).forEach(([star, byUser]) => { if (byUser[uid]) bump(star, 2, 'quiz'); });
  db.posts.forEach((p) => { if (p.likes.includes(uid) || p.comments.some((c) => c.userId === uid) || (p.artVotes || []).includes(uid)) bump(p.starId, 1, 'liked'); });
  Object.values(db.checkins).forEach((c) => { if (c.fans[uid]) bump(c.starId, 2, 'checkin'); });
  return [...w].sort((a, b) => b[1].score - a[1].score);
}
const REASON = { follow: 'Because you follow', club: 'From your club:', quiz: 'Because you played the quiz on', liked: 'Because you engaged with', checkin: 'Because you are going to see' };

fanRouter.get('/feed', route(async (req) => {
  const uid = req.uid;
  const industry = clean(req.query.industry, 20);
  const interests = uid ? interestsOf(uid).slice(0, 8) : [];
  const followSet = new Set(uid ? Object.entries(db.starFollows).filter(([, l]) => l.some((f) => (f.id || f) === uid)).map(([s]) => s) : []);
  let stars = [];
  for (const [id, info] of interests) {
    const s = await findStar(id).catch(() => null);
    if (s) stars.push({ s, reason: `${REASON[info.why]} ${s.name}` });
  }
  const personal = stars.length > 0;
  if (!personal) {
    const list = BATTLE_INDUSTRIES.includes(industry) ? await industryStars(industry, 'global') : await allStars('global');
    stars = list.slice(0, 6).map((s) => ({ s, reason: null }));
  }
  const pickStar = (s) => ({ id: s.id, name: s.name, fullName: s.fullName, image: s.image, credit: photoCredit(s.image), industry: s.industry, role: s.role });
  const newsItems = (await Promise.all(stars.map(async ({ s, reason }) => {
    const items = await news(s.newsQuery, 12, [s.fullName, s.name]).catch(() => []);
    return [...await videosOf([s.fullName, s.name], 1), ...await withPhotos(items.slice(0, personal ? 4 : 3), s)]
      .map((n) => ({ type: 'news', key: n.url, at: n.publishedAt, ...n, star: pickStar(s), following: followSet.has(s.id), reason }));
  }))).flat();
  const starIds = new Set(stars.map((x) => x.s.id));
  const reasonFor = Object.fromEntries(stars.map((x) => [x.s.id, x.reason]));
  const fanItems = db.posts
    .filter((p) => (personal ? starIds.has(p.starId) : true) && p.userId !== uid && !blocked(uid, p.userId))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20)
    .map((p) => ({ type: 'fan', key: p.id, at: p.at, post: postView(p, uid), reason: reasonFor[p.starId] || null }));
  const art = weeklyArt(null).filter((p) => !blocked(uid, p.userId)).slice(0, 3).map((p, i) => ({ type: 'fan', key: `art-${p.id}`, at: p.at, post: postView(p, uid), reason: `Fan Art of the Week · #${i + 1}` }));
  const seen = new Set(art.map((a) => a.post.id));
  const rest = [...newsItems, ...fanItems].filter((x) => !seen.has(x.key) && seen.add(x.key)).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  return { personal, items: [...art, ...rest].slice(0, 40) };
}));

/* ---------- release-day watch parties (live over Server-Sent Events) ---------- */
const parties = new Map();
const REACTIONS = ['🔥', '❤️', '😂', '😭', '👏', '🤯', '⭐', '🎉'];
// Messages and reactions go through the shared bus; the running poll is kept in the database.
const partyRoom = (qid) => { if (!parties.has(qid)) parties.set(qid, { qid, get poll() { return db.partyPolls?.[qid] || null; }, set poll(p) { (db.partyPolls ||= {})[qid] = p; save(); } }); return parties.get(qid); };
const broadcast = (room, event, data) => publish(`party:${room.qid}`, event, data).catch(() => {});

async function partyInfo(starId) {
  const star = await findStar(starId);
  need(star, 'Unknown star', 404);
  const film = await nextRelease(star);
  if (!film?.date) return { star, film, open: false };
  const today = todayIST();
  const closesOn = new Date(new Date(film.date).getTime() + 3 * 86400_000).toISOString().slice(0, 10);
  const eve = new Date(new Date(film.date).getTime() - 864e5).toISOString().slice(0, 10);
  const open = process.env.STARLOOP_PARTY_ALWAYS_OPEN === '1' || (today >= eve && today < closesOn);
  return { star, film, open, closesOn };
}
const pollView = (poll, viewer) => poll && ({
  id: poll.id, question: poll.question, options: poll.options, by: publicUser(db.users[poll.by]),
  counts: poll.options.map((_, i) => Object.values(poll.votes).filter((v) => v === i).length),
  mine: viewer != null && poll.votes[viewer] !== undefined ? poll.votes[viewer] : null,
});
const canTalk = (uid, film) => !!uid && !!db.checkins[film.qid]?.fans[uid];

fanRouter.get('/party/:starId', route(async (req) => {
  const { star, film, open, closesOn } = await partyInfo(starKey(req.params.starId));
  const room = film?.qid ? partyRoom(film.qid) : null;
  return {
    star: { id: star.id, name: star.name, image: star.image }, film, open, closesOn,
    online: film?.qid ? await online(`party:${film.qid}`).catch(() => 0) : 0, canTalk: film ? canTalk(req.uid, film) : false,
    messages: open && room ? (await recent(`party:${film.qid}`, 120).catch(() => [])).filter((x) => x.event === 'message').map((x) => x.data).slice(-80) : [], poll: open && room ? pollView(room.poll, req.uid) : null,
    reactions: REACTIONS,
  };
}));

fanRouter.get('/party/:starId/stream', async (req, res) => {
  try {
    const { film, open } = await partyInfo(starKey(req.params.starId));
    if (!open) return res.status(403).json({ error: 'The party opens the day before release' });
    await stream(req, res, `party:${film.qid}`, { presence: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

async function openParty(req) {
  const uid = authed(req);
  const info = await partyInfo(starKey(req.params.starId));
  need(info.open, 'The party opens the day before release', 403);
  need(canTalk(uid, info.film), 'Check in as Going or Watched to join the party', 403);
  return { uid, ...info, room: partyRoom(info.film.qid) };
}

fanRouter.post('/party/:starId/message', route(async (req) => {
  const { uid, room } = await openParty(req);
  const text = tidy(req.body?.text, 300);
  need(text, 'Message is empty');
  await limit(`party:${uid}`, 20, 60, 'Slow down a little');
  const msg = { id: newId(), user: publicUser(db.users[uid]), text, at: now() };
  await broadcast(room, 'message', msg);
  return msg;
}));

fanRouter.post('/party/:starId/react', route(async (req) => {
  const { uid, room } = await openParty(req);
  need(REACTIONS.includes(req.body?.emoji), 'Unknown reaction');
  broadcast(room, 'reaction', { emoji: req.body.emoji, by: uid });
  return { ok: true };
}));

fanRouter.post('/party/:starId/poll', route(async (req) => {
  const { uid, room } = await openParty(req);
  const question = tidy(req.body?.question, 120);
  const options = (Array.isArray(req.body?.options) ? req.body.options : []).map((o) => tidy(o, 40)).filter(Boolean).slice(0, 4);
  need(question && options.length >= 2, 'Add a question and at least 2 options');
  await limit(`react:${uid}`, 1, 1, 'ok').catch(() => {});
  need(!room.poll || Date.now() - new Date(room.poll.at).getTime() > 3 * 60_000, 'A poll is already running, try again in a few minutes');
  room.poll = { id: newId(), question, options, by: uid, votes: {}, at: now() };
  broadcast(room, 'poll', pollView(room.poll, null));
  return pollView(room.poll, uid);
}));

fanRouter.post('/party/:starId/vote', route(async (req) => {
  const { uid, room } = await openParty(req);
  need(room.poll, 'No poll running');
  const i = Number(req.body?.option);
  need(Number.isInteger(i) && i >= 0 && i < room.poll.options.length, 'Invalid option');
  room.poll = { ...room.poll, votes: { ...room.poll.votes, [uid]: i } };
  broadcast(room, 'poll', pollView(room.poll, null));
  return pollView(room.poll, uid);
}));

/* =====================================================================
   Direct messages between fans (persisted, live over SSE) + single post
   ===================================================================== */
const convKey = (a, b) => [a, b].sort().join(':');
const pushTo = (uid, event, data) => publish(`dm:${uid}`, event, data).catch(() => {});

function unreadIn(conv, uid) {
  const seen = db.dmRead?.[uid]?.[conv.key] || '';
  return conv.messages.filter((m) => m.from !== uid && m.at > seen).length;
}

fanRouter.get('/dm', route((req) => {
  const uid = authed(req);
  db.dms ||= {};
  const list = Object.values(db.dms)
    .filter((c) => c.members.includes(uid) && c.messages.length)
    .map((c) => {
      const other = c.members.find((m) => m !== uid);
      const last = c.messages.at(-1);
      return { user: publicUser(db.users[other]), last: { text: last.text, at: last.at, mine: last.from === uid }, unread: unreadIn(c, uid) };
    })
    .filter((c) => c.user)
    .sort((a, b) => b.last.at.localeCompare(a.last.at));
  return { conversations: list, unread: list.reduce((n, c) => n + c.unread, 0) };
}));

fanRouter.get('/dm/stream', async (req, res) => {
  await ensureFresh().catch(() => {});
  const t = /^[a-f0-9]{64}$/.test(String(req.query.token || '')) ? String(req.query.token) : null;
  const s = t ? db.sessions[crypto.createHash('sha256').update(t).digest('hex')] : null;
  if (!s || !db.users[s.userId]) return res.status(401).json({ error: 'Please sign in first' });
  stream(req, res, `dm:${s.userId}`).catch(() => res.end());
});

fanRouter.get('/dm/:userId', route((req) => {
  const uid = authed(req), other = req.params.userId;
  need(db.users[other] && other !== uid, 'Fan not found', 404);
  db.dms ||= {};
  const key = convKey(uid, other);
  const conv = db.dms[key];
  if (conv && unreadIn(conv, uid)) { ((db.dmRead ||= {})[uid] ||= {})[key] = now(); save(); } // only write when something new was read
  return {
    user: publicUser(db.users[other]),
    followsYou: (db.fanFollows[other] || []).includes(uid),
    youFollow: (db.fanFollows[uid] || []).includes(other),
    messages: (conv?.messages || []).slice(-200).map((m) => ({ ...m, mine: m.from === uid })),
  };
}));

fanRouter.post('/dm/:userId', route(async (req) => {
  const uid = authed(req), other = req.params.userId;
  need(db.users[other] && other !== uid, 'Fan not found', 404);
  need(!blocked(other, uid) && !blocked(uid, other), 'You can’t message this fan');
  await limit(`dm:${uid}`, 120, 3600, 'You’re sending a lot of messages. Take a short break');
  const text = tidy(req.body?.text, 1000);
  need(text, 'Message is empty');
  db.dms ||= {};
  const key = convKey(uid, other);
  const conv = (db.dms[key] ||= { key, members: [uid, other], messages: [] });
  const last = conv.messages.filter((m) => m.from === uid).at(-1);
  need(!last || Date.now() - new Date(last.at).getTime() > 800, 'Slow down a little');
  const msg = { id: newId(), from: uid, text, at: now() };
  conv.messages.push(msg);
  if (conv.messages.length > 2000) conv.messages.shift();
  ((db.dmRead ||= {})[uid] ||= {})[key] = msg.at;
  const isNew = conv.messages.length === 1 || !conv.messages.slice(0, -1).some((m) => m.from === uid);
  if (isNew) notify(other, 'message', `${db.users[uid].name} sent you a message`, `/messages/${uid}`, uid);
  save();
  const sender = publicUser(db.users[uid]);
  afterSave(() => pushTo(other, 'dm', { ...msg, mine: false, user: sender }));
  afterSave(() => pushTo(uid, 'dm', { ...msg, mine: true, to: other }));
  return { ...msg, mine: true };
}));

fanRouter.get('/posts/:id', route((req) => {
  const p = findPost(req.params.id);
  return postView(p, req.uid);
}));

// Delete your own private message: removed for both fans.
fanRouter.post('/dm/:userId/:msgId/delete', route(async (req) => {
  const uid = authed(req), other = req.params.userId;
  const conv = db.dms?.[convKey(uid, other)];
  const m = conv?.messages.find((x) => x.id === req.params.msgId);
  need(m, 'Message not found', 404);
  need(m.from === uid, 'You can only delete your own messages', 403);
  conv.messages = conv.messages.filter((x) => x.id !== m.id);
  save();
  afterSave(() => pushTo(other, 'dmdelete', { id: m.id, from: uid }));
  afterSave(() => pushTo(uid, 'dmdelete', { id: m.id, to: other }));
  return { ok: true };
}));

fanRouter.get('/dm-contacts', route((req) => {
  const uid = authed(req);
  const following = db.fanFollows[uid] || [];
  const followers = Object.entries(db.fanFollows).filter(([, l]) => l.includes(uid)).map(([id]) => id);
  const q = clean(req.query.q, 40).toLowerCase();
  const ids = q
    ? Object.keys(db.users).filter((id) => id !== uid && `${db.users[id].name} ${db.users[id].handle}`.toLowerCase().includes(q)).slice(0, 20)
    : [...new Set([...following, ...followers])];
  return ids.map((id) => ({ ...publicUser(db.users[id]), youFollow: following.includes(id), followsYou: followers.includes(id) })).filter((u) => u.id);
}));

/* ---------- Stars: a reward wallet fans earn by taking part, redeemable for money via UPI ----------
   db.wallets[uid] = { balance, ledger: [{ at, kind, amount, note }], streak, lastCheckin }
   db.starOnce[key] = 1   makes each award happen once (per post, per day, per battle...)
   db.redeems = [{ id, uid, upi, stars, rupees, status: 'pending'|'paid'|'rejected', at, doneAt }]
   Redemptions are paid by hand by an admin (emails in STARLOOP_ADMINS) from their own UPI app. */
const STARS = { checkin: 2, vote: 3, comment: 3, post: 5, share: 5, prediction: 10, quiz: 10, streak: 20, referFirst: 300, refer2: 200, refer3: 100, referNext: 50 };
const STARS_DAILY_LIMIT = { post: 3, share: 5, comment: 10 }; // anti-farming: Stars count for this many per day
const REDEEM = {
  stars: Number(process.env.STARLOOP_REDEEM_STARS) || 1000,
  rupees: Number(process.env.STARLOOP_REDEEM_RUPEES) || 100,
  until: process.env.STARLOOP_REDEEM_UNTIL || '2027-01-31', // limited-time offer: last day redemptions are accepted (IST)
  perFanMonth: Number(process.env.STARLOOP_REDEEM_PER_FAN_MONTH) || 3, // payouts one fan can request per calendar month
  budgetMonth: Number(process.env.STARLOOP_REDEEM_BUDGET_MONTH) || 10000, // ₹ paid out across all fans per calendar month
};
const STAR_LABEL = { checkin: 'Daily check-in', vote: 'Voted in Star vs Star', comment: 'First comment on a post', post: 'Posted', share: 'Shared', prediction: 'Correct prediction', quiz: 'Perfect quiz', streak: '7-day streak bonus', referFirst: 'First friend joined', refer2: '2nd friend joined', refer3: '3rd friend joined', referNext: 'Friend joined', redeem: 'Redeemed', refund: 'Redemption refunded' };
const wallet = (uid) => ((db.wallets ||= {})[uid] ||= { balance: 0, ledger: [], streak: 0, lastCheckin: null });
// Payouts are paused for Google Play review; fans keep earning Stars. To resume, set STARLOOP_REDEEM_PAUSED=false (and a later STARLOOP_REDEEM_UNTIL).
const REDEEM_PAUSED = process.env.STARLOOP_REDEEM_PAUSED !== 'false';
const redeemOpen = () => !REDEEM_PAUSED && todayIST() <= REDEEM.until;

function addStars(uid, kind, amount, note = '') {
  const w = wallet(uid);
  w.balance += amount;
  w.ledger.unshift({ at: now(), kind, amount, note });
  if (w.ledger.length > 200) w.ledger.length = 200;
}
/** Awards Stars once per `ref` (e.g. a post id), within the daily limit for that action. Returns Stars given. */
function award(uid, kind, ref, note) {
  if (!uid || !db.users[uid] || !STARS[kind]) return 0;
  db.starOnce ||= {};
  const key = `${kind}:${uid}:${ref}`;
  if (db.starOnce[key]) return 0;
  const lim = STARS_DAILY_LIMIT[kind];
  if (lim) {
    const dayKey = `day:${kind}:${uid}:${todayIST()}`;
    if ((db.starOnce[dayKey] || 0) >= lim) return 0;
    db.starOnce[dayKey] = (db.starOnce[dayKey] || 0) + 1;
  }
  db.starOnce[key] = 1;
  addStars(uid, kind, STARS[kind], note);
  return STARS[kind];
}
/** Pays the inviter once the invited friend becomes an active fan: 300 Stars for the 1st friend, 200 for the 2nd, 100 for the 3rd, then 50 each. */
function settleReferral(uid) {
  const u = db.users[uid];
  if (!u?.invitedBy || u.referralPaid || !db.users[u.invitedBy] || !isActiveFan(uid)) return;
  // Anti-farming: the friend must have confirmed their email (once email is set up), signed up from a
  // different network than the inviter, and checked in on at least 2 different days.
  if (!emailOk(uid)) return;
  if (u.net && u.net === db.users[u.invitedBy].net) return;
  const days = new Set(wallet(uid).ledger.filter((l) => l.kind === 'checkin').map((l) => String(l.at).slice(0, 10)));
  if (days.size < 2) return;
  u.referralPaid = now();
  const inviter = u.invitedBy;
  const paidBefore = Object.values(db.users).filter((x) => x.invitedBy === inviter && x.referralPaid && x.id !== uid).length;
  const kind = ['referFirst', 'refer2', 'refer3'][paidBefore] || 'referNext';
  const paid = paidBefore + 1;
  db.users[inviter].tier = TIERS.reduce((name, [min, label]) => (paid >= min && min > 0 ? label : name), null);
  addStars(inviter, kind, STARS[kind], u.name);
  notify(inviter, 'stars', `+${STARS[kind]} Stars: ${u.name} joined with your invite`, '/profile');
  save();
}

const walletView = (uid) => {
  const w = wallet(uid);
  return {
    balance: w.balance, streak: w.streak, checkedInToday: w.lastCheckin === todayIST(),
    ledger: w.ledger.slice(0, 30).map((e) => ({ ...e, label: STAR_LABEL[e.kind] || e.kind })),
    earn: STARS, dailyLimit: STARS_DAILY_LIMIT,
    offer: { ...REDEEM, open: redeemOpen() },
    redeems: (db.redeems || []).filter((r) => r.uid === uid).slice(-10).reverse().map(({ id, upi, stars, rupees, status, at, doneAt }) => ({ id, upi, stars, rupees, status, at, doneAt })),
  };
};

fanRouter.get('/stars', route((req) => walletView(authed(req))));

// Daily check-in: 2 Stars, and 20 more on every 7th day in a row.
fanRouter.post('/stars/checkin', route((req) => {
  const uid = authed(req), w = wallet(uid), today = todayIST();
  need(w.lastCheckin !== today, 'Already checked in today. Come back tomorrow!');
  const yesterday = new Date(Date.now() + IST - 864e5).toISOString().slice(0, 10);
  w.streak = w.lastCheckin === yesterday ? w.streak + 1 : 1;
  w.lastCheckin = today;
  award(uid, 'checkin', today);
  if (w.streak % 7 === 0) award(uid, 'streak', today, `${w.streak} days`);
  save();
  return walletView(uid);
}));

// Shared a card outside the app (WhatsApp, Instagram...): 5 Stars, up to 5 a day.
fanRouter.post('/stars/shared', route((req) => {
  const uid = authed(req);
  const what = clean(req.body?.what, 120) || 'card';
  // Sharing itself earns nothing (it can't be checked). Stars come when a friend opens the link: /stars/visit.
  void what;
  return { got: 0, balance: wallet(uid).balance };
}));

// Someone opened a shared link (?by=<fan>): the sharer earns share Stars (max 5 a day),
// once per visitor network per day, never for opening your own link.
fanRouter.post('/stars/visit', route(async (req) => {
  const by = String(req.body?.by || '').replace(/[^a-f0-9]/g, '').slice(0, 16); // the sharer (from ?sb=)
  if (!db.users[by] || by === req.uid) return { ok: true };
  const net = netOf(req);
  if (net === db.users[by].net) return { ok: true };
  await limit(`visit:${net}`, 20, 86400, 'ok');
  const got = award(by, 'share', `visit:${net}:${todayIST()}`, 'A friend opened your link');
  if (got) save();
  return { ok: true };
}));

fanRouter.post('/stars/redeem', route((req) => {
  const uid = authed(req), w = wallet(uid);
  need(!REDEEM_PAUSED, 'Redemptions are paused for now. Your Stars are safe');
  need(emailOk(uid), 'Confirm your email first (check your inbox, or resend from Profile)');
  need(Date.now() - new Date(db.users[uid].createdAt).getTime() > 3 * 864e5, 'Accounts can redeem 3 days after joining');
  need(redeemOpen(), 'This offer has ended');
  const upi = clean(req.body?.upi, 60).toLowerCase();
  need(/^[a-z0-9._-]{2,49}@[a-z][a-z0-9]{1,30}$/.test(upi), 'Enter a valid UPI ID, like name@okaxis');
  need(w.balance >= REDEEM.stars, `You need ${REDEEM.stars} Stars to redeem`);
  // Caps: per fan per month, a monthly budget for everyone, and one UPI ID per account (stops multi-account farming).
  const month = todayIST().slice(0, 7), live = (db.redeems || []).filter((r) => r.status !== 'rejected' && String(r.at).slice(0, 7) === month);
  need(live.filter((r) => r.uid === uid).length < REDEEM.perFanMonth, `You can redeem up to ${REDEEM.perFanMonth} times a month. Try again next month`);
  need(live.reduce((n, r) => n + r.rupees, 0) + REDEEM.rupees <= REDEEM.budgetMonth, 'This month’s rewards budget is used up. Redemptions open again next month — your Stars are safe');
  need(!(db.redeems || []).some((r) => r.upi === upi && r.uid !== uid && r.status !== 'rejected'), 'This UPI ID is already used by another account');
  addStars(uid, 'redeem', -REDEEM.stars, `Rs ${REDEEM.rupees} to ${upi}`);
  (db.redeems ||= []).push({ id: newId(), uid, upi, stars: REDEEM.stars, rupees: REDEEM.rupees, status: 'pending', at: now(), doneAt: null });
  save();
  return walletView(uid);
}));

/* ----- admin: pay redemption requests by hand ----- */
const ADMINS = String(process.env.STARLOOP_ADMINS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
// The email must be confirmed (Google sign-in or an emailed link), so nobody becomes admin by typing the admin's address.
const isAdmin = (uid) => !!uid && !!db.users[uid]?.verified && ADMINS.includes(String(db.users[uid].email || '').toLowerCase());
fanRouter.get('/admin/me', route((req) => ({ admin: isAdmin(req.uid) })));
fanRouter.get('/admin/redeems', route((req) => {
  need(isAdmin(authed(req)), 'Admins only', 403);
  return (db.redeems || []).slice().reverse().map((r) => ({ ...r, user: publicUser(db.users[r.uid]), email: db.users[r.uid]?.email || null, balance: wallet(r.uid).balance }));
}));
fanRouter.post('/admin/redeems/:id', route((req) => {
  need(isAdmin(authed(req)), 'Admins only', 403);
  const r = (db.redeems || []).find((x) => x.id === req.params.id);
  need(r, 'Request not found', 404);
  need(r.status === 'pending', 'Already handled');
  const status = req.body?.status;
  need(status === 'paid' || status === 'rejected', 'Status must be paid or rejected');
  r.status = status; r.doneAt = now();
  if (status === 'rejected') addStars(r.uid, 'refund', r.stars, clean(req.body?.reason, 120));
  notify(r.uid, 'stars', status === 'paid' ? `Rs ${r.rupees} sent to ${r.upi}` : `Your Rs ${r.rupees} redemption was declined; ${r.stars} Stars are back in your wallet`, '/profile');
  save();
  return { ok: true };
}));

/* ---------- Predictions: pick an answer, earn Stars when you're right, build a streak ----------
   Automatic daily one per industry: "Who will be #1 trending tomorrow?" from today's top 3 (settled
   the next day from the live ranking). Admins can also post custom questions and settle them by hand.
   db.predictions[id] = { id, kind: 'trend'|'custom', industry, question, options: [{ id, label, image }],
                          closesAt, answer, votes: { uid: optionId }, settledAt }
   db.predStreak[uid] = { streak, best } */
const dayIST = (offset = 0) => new Date(Date.now() + IST + offset * 864e5).toISOString().slice(0, 10);
const endOfDayIST = (day) => new Date(`${day}T23:59:59+05:30`).toISOString();

async function trendPrediction(ind, day) {
  const id = `trend:${ind}:${day}`;
  db.predictions ||= {};
  if (!db.predictions[id] && day === dayIST()) {
    const top = (await industryStars(ind, 'global')).slice(0, 3);
    if (top.length < 3) return null;
    db.predictions[id] = {
      id, kind: 'trend', industry: ind, day, question: 'Who will be #1 trending tomorrow?',
      options: top.map((s) => ({ id: s.id, label: s.name, image: s.image })),
      closesAt: endOfDayIST(day), answer: null, votes: {}, settledAt: null,
    };
    save();
  }
  return db.predictions[id] || null;
}

function settle(p, answer) {
  if (p.answer) return;
  p.answer = answer; p.settledAt = now();
  db.predStreak ||= {};
  for (const [uid, pick] of Object.entries(p.votes)) {
    const s = (db.predStreak[uid] ||= { streak: 0, best: 0 });
    if (pick === answer) {
      s.streak += 1; s.best = Math.max(s.best, s.streak);
      award(uid, 'prediction', p.id, p.question);
      notify(uid, 'prediction', `You called it! ${p.options.find((o) => o.id === answer)?.label} · +${STARS.prediction} Stars · ${s.streak} in a row`, '/');
    } else s.streak = 0;
  }
  save();
}

// Settles yesterday's trend prediction from today's live ranking (the first visit of the day does it).
async function settleTrend(ind) {
  const p = db.predictions?.[`trend:${ind}:${dayIST(-1)}`];
  if (!p || p.answer) return;
  const ranked = await industryStars(ind, 'global');
  const pos = (id) => { const i = ranked.findIndex((s) => s.id === id); return i < 0 ? 1e9 : i; };
  const winner = p.options.slice().sort((a, b) => pos(a.id) - pos(b.id))[0];
  settle(p, winner.id);
}

const predView = (p, uid) => p && ({
  id: p.id, kind: p.kind, question: p.question, options: p.options, closesAt: p.closesAt,
  open: !p.answer && new Date(p.closesAt) > new Date(), answer: p.answer,
  counts: Object.fromEntries(p.options.map((o) => [o.id, Object.values(p.votes).filter((v) => v === o.id).length])),
  total: Object.keys(p.votes).length, mine: uid ? p.votes[uid] || null : null,
});

fanRouter.get('/predictions', route(async (req) => {
  const ind = BATTLE_INDUSTRIES.includes(req.query.industry) ? req.query.industry : 'tollywood';
  await settleTrend(ind).catch(() => {});
  const today = await trendPrediction(ind, dayIST()).catch(() => null);
  const yesterday = db.predictions?.[`trend:${ind}:${dayIST(-1)}`] || null;
  const custom = Object.values(db.predictions || {}).filter((p) => p.kind === 'custom' && (!p.industry || p.industry === ind) && (!p.answer || Date.now() - new Date(p.settledAt) < 3 * 864e5));
  return {
    today: predView(today, req.uid), yesterday: predView(yesterday, req.uid),
    custom: custom.map((p) => predView(p, req.uid)),
    streak: req.uid ? db.predStreak?.[req.uid] || { streak: 0, best: 0 } : null,
    reward: STARS.prediction,
  };
}));

fanRouter.post('/predictions/:id', route((req) => {
  const uid = authed(req), p = db.predictions?.[req.params.id];
  need(p, 'Prediction not found', 404);
  need(!p.answer && new Date(p.closesAt) > new Date(), 'Predictions are closed for this one');
  need(!p.votes[uid], 'You already made your pick');
  need(p.options.some((o) => o.id === req.body?.option), 'Pick one of the options');
  p.votes[uid] = req.body.option;
  save();
  return predView(p, uid);
}));

// Admin: post a custom prediction ("Will Peddi cross Rs 100 Cr on day 1?") and settle it later.
fanRouter.post('/admin/predictions', route((req) => {
  need(isAdmin(authed(req)), 'Admins only', 403);
  const question = clean(req.body?.question, 140);
  const options = (Array.isArray(req.body?.options) ? req.body.options : []).map((o) => clean(o, 60)).filter(Boolean).slice(0, 4);
  need(question && options.length >= 2, 'Give a question and at least 2 options');
  const closesAt = new Date(req.body?.closesAt || Date.now() + 864e5);
  need(!isNaN(closesAt), 'Invalid close time');
  const id = `custom:${newId()}`;
  db.predictions ||= {};
  db.predictions[id] = { id, kind: 'custom', industry: BATTLE_INDUSTRIES.includes(req.body?.industry) ? req.body.industry : null, question, options: options.map((label, i) => ({ id: `o${i}`, label, image: null })), closesAt: closesAt.toISOString(), answer: null, votes: {}, settledAt: null };
  save();
  return predView(db.predictions[id], req.uid);
}));
fanRouter.get('/admin/predictions', route((req) => {
  need(isAdmin(authed(req)), 'Admins only', 403);
  return Object.values(db.predictions || {}).filter((p) => p.kind === 'custom').reverse().map((p) => predView(p, null));
}));
fanRouter.post('/admin/predictions/:id/settle', route((req) => {
  need(isAdmin(authed(req)), 'Admins only', 403);
  const p = db.predictions?.[req.params.id];
  need(p && p.kind === 'custom', 'Prediction not found', 404);
  need(!p.answer, 'Already settled');
  need(p.options.some((o) => o.id === req.body?.option), 'Pick the correct option');
  settle(p, req.body.option);
  return predView(p, null);
}));

/** #1 fan for several stars at once (for the Home trending tiles). ?ids=Prabhas,Allu_Arjun */
fanRouter.get('/topfans', route((req, res) => {
  res.set('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=86400');
  const ids = String(req.query.ids || '').split(',').map((s) => starKey(s)).filter(Boolean).slice(0, 20);
  return Object.fromEntries(ids.map((id) => {
    const top = fanScores(id)[0];
    return [id, top ? { ...top.user, points: top.points } : null];
  }));
}));

/** StarLoop fan base for a star: followers and club members (real accounts). */
export function fanBase(starId) {
  const followers = (db.starFollows[starId] || []).length;
  const members = (db.clubs[starId]?.members || []).length;
  return { followers, members };
}

/** Shared helpers for server/extras.js (fan levels, club wars, squads, digests...). */
export const core = {
  get db() { return fanState().data; }, save, notify, fanScores, publicUser, badgesFor, inviteStats, wallet, addStars, award, authed, route,
  clean, tidy, nameProblem, starKey, need, newId, now, todayIST, weekKey, weekStart, IST, isAdmin, saveImage, limit, ipOf, findPost, postView, rankAlerts, hypeOf,
};

/* ---------- report & block (any post, comment, fan or chat message) ---------- */
fanRouter.post('/report', route(async (req) => {
  const uid = authed(req);
  await limit(`report:${uid}`, 20, 86400, 'You’ve sent a lot of reports today. Thanks — we’ll review them');
  const kind = ['post', 'comment', 'user', 'message', 'chat'].includes(req.body?.kind) ? req.body.kind : null;
  need(kind, 'What are you reporting?');
  const reason = ['spam', 'abuse', 'hate', 'sexual', 'fake', 'other'].includes(req.body?.reason) ? req.body.reason : 'other';
  (db.reports ||= []).push({ id: newId(), by: uid, kind, target: clean(req.body?.target, 80), text: clean(req.body?.text, 300), reason, author: db.users[clean(req.body?.author, 40)] ? clean(req.body.author, 40) : null, status: 'open', at: now() });
  if (db.reports.length > 2000) db.reports.splice(0, db.reports.length - 2000);
  save();
  return { ok: true };
}));
fanRouter.post('/users/:id/block', route((req) => {
  const uid = authed(req), other = req.params.id;
  need(db.users[other] && other !== uid, 'Fan not found', 404);
  const list = ((db.blocks ||= {})[uid] ||= []);
  const i = list.indexOf(other);
  if (i >= 0) list.splice(i, 1);
  else {
    list.push(other);
    // Blocking ends the follow in both directions, and only between these two fans.
    for (const [a, b] of [[uid, other], [other, uid]]) if (db.fanFollows[a]) db.fanFollows[a] = db.fanFollows[a].filter((x) => x !== b);
  }
  save();
  return { blocked: i < 0 };
}));
fanRouter.get('/blocks', route((req) => ({ ids: db.blocks?.[authed(req)] || [] })));
fanRouter.get('/admin/reports', route((req) => {
  need(isAdmin(req.uid), 'Admins only', 403);
  return (db.reports || []).filter((r) => r.status === 'open').slice(-200).reverse().map((r) => ({ ...r, reporter: publicUser(db.users[r.by]) }));
}));
// Suspend (ban) or restore an account. Suspended fans are signed out and can't sign back in.
function banUser(uid) {
  for (const [k, sess] of Object.entries(db.sessions)) if (sess.userId === uid) delete db.sessions[k];
  db.users[uid].banned = now();
}
fanRouter.post('/admin/users/:id/ban', route((req) => {
  need(isAdmin(req.uid), 'Admins only', 403);
  const u = db.users[req.params.id];
  need(u, 'Fan not found', 404);
  need(!isAdmin(u.id), 'Admins can’t be suspended here', 400);
  if (req.body?.restore) delete u.banned; else banUser(u.id);
  save();
  return { banned: !!u.banned };
}));

fanRouter.post('/admin/reports/:id', route(async (req) => {
  need(isAdmin(req.uid), 'Admins only', 403);
  const r = (db.reports || []).find((x) => x.id === req.params.id);
  need(r, 'Not found', 404);
  r.status = 'closed';
  const post = r.kind === 'post' ? db.posts.find((p) => p.id === r.target) : null;
  const comment = r.kind === 'comment' ? db.posts.flatMap((p) => p.comments).find((c) => c.id === r.target) : null;
  const author = r.kind === 'user' ? r.target : post?.userId || comment?.userId || r.author;
  if (req.body?.remove) {
    if (r.kind === 'post') db.posts = db.posts.filter((p) => p.id !== r.target);
    if (r.kind === 'comment') db.posts.forEach((p) => { p.comments = p.comments.filter((c) => c.id !== r.target); });
    if (r.kind === 'chat') { const [room, id] = String(r.target).split('|'); if (room && id) await publish(`chat:${room}`, 'delete', { id }).catch(() => {}); }
  }
  if (req.body?.ban && db.users[author]) banUser(author);
  save();
  return { ok: true };
}));

fanRouter.get('/video/ready', (req, res) => res.json({ ready: videoReady(), maxMb: VIDEO_MAX_MB, maxSeconds: 60 }));
fanRouter.post('/video/upload', async (req, res) => {
  try {
    if (!videoReady()) return res.status(503).json({ error: 'Video uploads aren’t switched on yet' });
    await ensureFresh();
    const out = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // clientPayload carries the fan's sign-in token (the upload helper can't send our auth header).
        const uid = userFromReq({ get: () => `Bearer ${String(clientPayload || '')}` });
        if (!uid) throw err('Sign in to upload videos', 401);
        await limit(`video:${uid}`, 10, 86400, 'You can upload up to 10 videos a day');
        if (!/^videos\/[\w.-]+$/.test(pathname)) throw err('Bad file name', 400);
        return { allowedContentTypes: ['video/mp4', 'video/webm', 'video/quicktime'], maximumSizeInBytes: VIDEO_MAX_MB * 1024 * 1024, addRandomSuffix: true, tokenPayload: uid };
      },
      onUploadCompleted: async () => {},
    });
    res.json(out);
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});


// ----- delete my account (privacy law: fans can erase their data) -----
// Removes the account, sign-ins, posts, comments, follows, club memberships, messages, Stars and alerts.
// Email accounts confirm with their password; mobile accounts are already signed in with a verified number.
fanRouter.post('/me/delete', route(async (req) => {
  const uid = authed(req), u = db.users[uid];
  await limit(`delete:${uid}`, 5, 3600, 'Too many attempts. Try again in an hour');
  if (u.pass) need(checkPassword(String(req.body?.password || '').slice(0, 200), u.pass), 'Wrong password', 401);
  const gone = (x) => x === uid || x?.id === uid;
  const without = (list) => (list || []).filter((x) => !gone(x));
  dropMedia([u.avatar, ...db.posts.filter((p) => p.userId === uid).flatMap((p) => [p.image, p.video]), ...Object.values(db.checkins).map((c) => c.fans?.[uid]?.photo)]);
  // Live copies of their messages: chat rooms, watch parties and private chats.
  const partners = Object.values(db.dms || {}).filter((c) => c.members?.includes(uid)).map((c) => c.members.find((m) => m !== uid));
  const parties = Object.entries(db.checkins).filter(([, c]) => c.fans?.[uid]).map(([qid]) => `party:${qid}`);
  const wrote = (d) => !!d && (d.userId === uid || d.user?.id === uid || d.by?.id === uid || d.from === uid || d.to === uid);
  afterSave(async () => {
    for (const ch of [...['all', ...BATTLE_INDUSTRIES].map((r) => `chat:${r}`), ...parties]) {
      for (const d of await scrub(ch, wrote)) if (d.id) await publish(ch, 'delete', { id: d.id });
    }
    for (const other of partners) await scrub(`dm:${other}`, wrote);
    await scrub(`dm:${uid}`, () => true);
  });
  for (const [k, s] of Object.entries(db.sessions)) if (s.userId === uid) delete db.sessions[k];
  db.posts = db.posts.filter((p) => p.userId !== uid);
  for (const p of db.posts) {
    p.comments = (p.comments || []).filter((c) => c.userId !== uid);
    if (Array.isArray(p.likes)) p.likes = p.likes.filter((x) => !gone(x));
    if (Array.isArray(p.artVotes)) p.artVotes = p.artVotes.filter((x) => !gone(x));
    if (Array.isArray(p.backers)) p.backers = p.backers.filter((x) => !gone(x));
    if (p.shares) delete p.shares[uid];
  }
  for (const c of Object.values(db.clubs)) c.members = (c.members || []).filter((x) => !gone(x));
  for (const k of Object.keys(db.starFollows)) db.starFollows[k] = db.starFollows[k].filter((x) => !gone(x));
  delete db.fanFollows[uid];
  for (const k of Object.keys(db.fanFollows)) db.fanFollows[k] = db.fanFollows[k].filter((x) => x !== uid);
  for (const [k, c] of Object.entries(db.dms || {})) if (c.members?.includes(uid)) delete db.dms[k];
  for (const c of Object.values(db.checkins)) delete c.fans?.[uid];
  for (const c of Object.values(db.campaigns || {})) delete c.entries?.[uid];
  for (const v of Object.values(db.cityVotes || {})) delete v[uid];
  db.notifications = db.notifications.filter((n) => n.userId !== uid && n.actorId !== uid);
  for (const r of db.redeems || []) if (r.uid === uid && r.status === 'pending') { r.status = 'rejected'; r.doneAt = now(); r.note = 'Account deleted'; }
  delete db.wallets?.[uid]; delete db.blocks?.[uid]; 
  for (const [id, s] of Object.entries(db.squads || {})) {
    s.members = without(s.members);
    if (!s.members.length) delete db.squads[id]; else if (s.owner === uid) s.owner = s.members[0];
  }
  // Anything stored per fan, directly (x[uid]) or inside each star / week / battle (x[key][uid]).
  for (const m of [db.albums, db.stickers, db.predStreak, db.dmRead, db.digestSent, db.weeklySent]) if (m) delete m[uid];
  for (const m of [db.colleges, db.quiz, db.prevPts]) for (const v of Object.values(m || {})) delete v?.[uid];
  for (const m of [db.battles, db.predictions, db.partyPolls]) for (const v of Object.values(m || {})) delete v?.votes?.[uid];
  for (const p of Object.values(db.partyPolls || {})) if (p?.by === uid) p.by = null;
  for (const week of Object.values(db.weekly || {})) for (const club of Object.values(week)) delete club.fans?.[uid];
  for (const m of [db.mods, db.blocks]) for (const k of Object.keys(m || {})) m[k] = without(m[k]);
  for (const m of [db.resets, db.verifies]) for (const [k, r] of Object.entries(m || {})) if (r.userId === uid) delete m[k];
  for (const reads of Object.values(db.dmRead || {})) for (const k of Object.keys(reads)) if (k.split(':').includes(uid)) delete reads[k];
  for (const m of [db.bestRank, db.curRank, db.starOnce]) for (const k of Object.keys(m || {})) if (k.split(/[|:]/).includes(uid)) delete m[k];
  db.creatorApps = (db.creatorApps || []).filter((a) => a.uid !== uid);
  db.reports = (db.reports || []).filter((r) => r.by !== uid && r.author !== uid && r.target !== uid);
  for (const x of Object.values(db.users)) if (x.invitedBy === uid) x.invitedBy = null;
  delete db.users[uid];
  save();
  return { ok: true };
}));
