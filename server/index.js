import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLUBS, INDUSTRIES, INDUSTRY_IDS, industryTag } from './industries.js';
import { allStars, findStar, industryStars, movies, searchWiki, yearlyViews } from './wiki.js';
import { clubNews, news, starIn, videosOf } from './news.js';
import { aiOn } from './brief.js';
import { videosOn } from './videos.js';
import { warmWire, wireItems, wireSources } from './wire.js';
import { cached, within } from './util.js';
import { socialFollowers } from './facts.js';
import { core, ensureFresh, fanBase, fanRouter, readImage, UPLOADS, whoIs } from './fans.js';
import { online, publish, recent, stream } from './bus.js';
import { redis, storageEnvNames, storageKind, turso } from './storage.js';
import { tmdbEnabled } from './portraits.js';
import { bestPortrait, starPhotos, withPhotos } from './commons.js';
import { allCredits, photoCredit } from './credits.js';
import { OUTLETS, outletItems } from './outlets.js';
import { discoveredStars } from './discover.js';
import { ogRouter } from './og.js';
import './extras.js';
import { seoRouter } from './seo.js';

const app = express();
app.set('trust proxy', true);
// Same safety headers as vercel.json, for pages the server renders itself (star/fan/film pages, API).
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" });
  next();
});
// The Android app runs the same web code from https://localhost (Capacitor) and calls this API across origins.
// Every API / upload response allows any origin ("*"), never a per-origin value: Vercel's CDN caches
// public responses and may hand a copy made for the website (no Origin header) to the app, and a copy
// without this header is blocked in the app ("Failed to fetch" — e.g. Tollywood never loading).
// Safe because the API uses no cookies: private data needs the Authorization token, which other sites can't read.
app.use((req, res, next) => {
  if (/^\/(api|uploads)\//.test(req.path)) {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Last-Event-ID', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});
// Share links (/s/...) with Open Graph previews, and their preview images.
app.use(ogRouter);
// Search-engine pages for stars, films, fans and leaderboards; sitemap and robots.txt.
app.use(seoRouter);
// Fan profiles, clubs, posts (larger body limit for photo uploads) – mounted before the default JSON parser.
app.use('/api/fans', fanRouter);
app.use('/uploads', express.static(UPLOADS, { maxAge: '7d' }));
app.get('/uploads/:name', async (req, res) => {
  const img = await readImage(req.params.name).catch(() => null);
  if (!img) return res.status(404).end();
  res.type(req.params.name.split('.').pop()).set('Cache-Control', 'public, max-age=604800, immutable').send(img);
});
app.use(express.json({ limit: '20kb' }));
// Public, non-personal data can be served from Vercel's CDN: instant for visitors, fresh within minutes.
const CDN = { '/api/portraits': 86400, '/api/stars': 600, '/api/news': 600, '/api/clubs': 600, '/api/movies': 3600, '/api/industries': 86400, '/api/search': 3600, '/api/sources': 900, '/api/credits': 86400, '/api/feed': 600, '/api/fanbase': 120, '/api/chat/rooms': 30 };
app.use((req, res, next) => {
  if (req.method === 'GET') {
    const hit = Object.keys(CDN).find((p) => req.path === p || req.path.startsWith(p + '/'));
    if (hit) res.set('Cache-Control', `public, max-age=60, s-maxage=${CDN[hit]}, stale-while-revalidate=86400`);
  }
  next();
});
const PORT = process.env.API_PORT || process.env.PORT || 5050;

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (e) {
    console.error(req.path, e.message);
    res.status(502).json({ error: 'Live source unavailable, please retry', detail: e.message });
  }
};
const validIndustry = (x) => (INDUSTRY_IDS.includes(x) ? x : null);
const scopeOf = (x) => (x === 'india' ? 'india' : 'global');
const starsFor = (industry, scope) => (validIndustry(industry) ? industryStars(industry, scope) : allStars(scope));

// Health: which fan-data storage is active and whether it responds (no data returned).
app.get('/api/health', async (req, res) => {
  const out = { ok: true, portraits: tmdbEnabled ? 'tmdb' : 'wikipedia', storage: storageKind, platform: process.env.VERCEL ? 'vercel' : 'local', storageSettingsFound: storageEnvNames };
  if (turso) {
    const started = Date.now();
    try { await turso.ping(); out.turso = { reachable: true, ms: Date.now() - started }; }
    catch { out.ok = false; out.turso = { reachable: false }; }
  }
  if (redis) {
    const t = Date.now();
    try { await redis.get('starloop:ver'); out.redis = { reachable: true, ms: Date.now() - t }; }
    catch (e) { out.ok = false; out.redis = { reachable: false, error: e.message }; }
  }
  if (req.query.sizes === '1' && redis) {
    // How big the stored items are (Upstash refuses items over its request limit, so oversized ones silently never save).
    const keys = ['starloop:db', ...INDUSTRY_IDS.map((id) => `starloop:c:stars:v6:${id}:global:${INDUSTRIES[id].roster.length}`), 'starloop:c:outlets'];
    out.sizes = {};
    for (const k of keys) { try { out.sizes[k] = await redis.strlen(k); } catch (e) { out.sizes[k] = e.message.slice(0, 60); } }
  }
  if (req.query.sources === '1') {
    // Can this server reach the Wikipedia view-count service right now? (status + time for 10 parallel requests)
    const t = Date.now(); const codes = {};
    const titles = ['Zendaya', 'Tom_Cruise', 'Shah_Rukh_Khan', 'Mohanlal', 'Margot_Robbie', 'Aamir_Khan', 'Ryan_Gosling', 'Mammootty', 'Alia_Bhatt', 'Pedro_Pascal'];
    await Promise.all(titles.map(async (a) => {
      try {
        const r = await fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${a}/daily/2026111700/2026113000`, { headers: { 'User-Agent': 'StarLoop/1.0 (local development app)' }, signal: AbortSignal.timeout(10000) });
        codes[r.status] = (codes[r.status] || 0) + 1;
      } catch (e) { codes[e.name] = (codes[e.name] || 0) + 1; }
    }));
    out.pageviews = { codes, ms: Date.now() - t };
    // Wikipedia profile API (photos, bios), 5 parallel batches of 20 like a list build does.
    const t2 = Date.now(); const codes2 = {};
    const ttl = ['Shah_Rukh_Khan', 'Salman_Khan', 'Aamir_Khan', 'Alia_Bhatt', 'Deepika_Padukone', 'Ranbir_Kapoor', 'Akshay_Kumar', 'Hrithik_Roshan', 'Katrina_Kaif', 'Priyanka_Chopra', 'Ranveer_Singh', 'Kareena_Kapoor', 'Ajay_Devgn', 'Vicky_Kaushal', 'Kriti_Sanon', 'Shraddha_Kapoor', 'Varun_Dhawan', 'Tiger_Shroff', 'Kartik_Aaryan', 'Janhvi_Kapoor'];
    await Promise.all([0, 1, 2, 3, 4].map(async () => {
      try {
        const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageimages|description|extracts|langlinks|pageprops&exintro=1&explaintext=1&exsentences=2&exlimit=max&lllimit=max&titles=${ttl.join('|')}`, { headers: { 'User-Agent': 'StarLoop/1.0 (local development app)', 'Api-User-Agent': 'StarLoop/1.0 (local development app)' }, signal: AbortSignal.timeout(15000) });
        codes2[r.status] = (codes2[r.status] || 0) + 1;
      } catch (e) { codes2[e.name] = (codes2[e.name] || 0) + 1; }
    }));
    out.wikiApi = { codes: codes2, ms: Date.now() - t2 };
  }
  res.json(out);
});

// Clean, light-background portraits from Wikimedia Commons for several stars. ?ids=Prabhas,Allu_Arjun
app.get('/api/portraits', wrap(async (req) => {
  const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
  const out = await Promise.all(ids.map(async (id) => [id, await bestPortrait(await findStar(id)).catch(() => null)]));
  return Object.fromEntries(out);
}));

// Stars ordered by fan base: StarLoop followers, then club members, then 12-month Wikipedia readership.
app.get('/api/fanbase', wrap(async (req, res) => {
  await ensureFresh();
  // Only the top 80 by current popularity: a yearly-views lookup for every one of 500 stars would be slow.
  const ind = validIndustry(req.query.industry) ? req.query.industry : 'all';
  const everyone = ind !== 'all' ? await industryStars(ind, 'global') : await allStars('global');
  const list = everyone.slice(0, 80);
  // 12-month views for those 80, saved as one item (Redis) and built within a time budget.
  let partial = false;
  const yearly = await cached(`yearly:${ind}`, 24 * 3600_000, async (prev) => {
    const until = Date.now() + 20_000;
    const out = { ...(prev || {}) };
    await Promise.all(list.map(async (s) => {
      const v = await Promise.race([yearlyViews(s.id), new Promise((r) => setTimeout(() => r(null), Math.max(0, until - Date.now())))]);
      if (v == null) partial = true; else out[s.id] = v;
    }));
    return out;
  }, { partial: () => partial });
  // Instagram + X followers decide the order; stars without a known count follow, by StarLoop fans and readership.
  // Looked up for the whole industry, so a big star who isn't trending this week still gets their place.
  const social = await within(socialFollowers(everyone), 8000, null);
  // Follower lookup still running: let the CDN keep this answer only briefly.
  if (!social) res.set('Cache-Control', 'public, max-age=5, s-maxage=15');
  // Pinned headliners (see industries.js) always lead, in their set order.
  const pinned = (INDUSTRIES[ind]?.pinned || []).filter((id) => everyone.some((s) => s.id === id));
  const pool = [...list, ...everyone.slice(80).filter((s) => social?.[s.id] || pinned.includes(s.id))].filter((s, i, a) => a.findIndex((y) => y.id === s.id) === i);
  const rows = pool.map((s) => ({ ...s, ...fanBase(s.id), yearlyViews: yearly[s.id] || 0, socialFollowers: social?.[s.id]?.total || 0, instagram: social?.[s.id]?.instagram || 0, x: social?.[s.id]?.x || 0 }));
  const pin = (s) => { const i = pinned.indexOf(s.id); return i < 0 ? Infinity : i; };
  rows.sort((a, b) => pin(a) - pin(b) || b.socialFollowers - a.socialFollowers || b.followers - a.followers || b.members - a.members || b.yearlyViews - a.yearlyViews);
  return { stars: rows.slice(0, Number(req.query.limit) || 20) };
}));

// The visitor's country and state, from headers Vercel adds to every request (no third-party lookup).
// Used only to put their home film industry first; never stored on the server.
app.get('/api/region', (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.json({ country: req.get('x-vercel-ip-country') || null, region: req.get('x-vercel-ip-country-region') || null });
});

app.get('/api/industries', (req, res) =>
  res.json(INDUSTRY_IDS.map((id) => ({ id, label: INDUSTRIES[id].label, language: INDUSTRIES[id].language }))),
);

// Ranked stars – scores computed from live Wikimedia pageview data.
app.get('/api/stars', wrap(async (req, res) => {
  const list = await starsFor(req.query.industry, scopeOf(req.query.scope));
  // All industries together: the top 100 (one industry: up to its full 500).
  const max = validIndustry(req.query.industry) ? 500 : 100;
  // Still filling in view counts: let the CDN keep this answer for 30s only, so visitors get the finished list soon.
  if (list.some((s) => !s.viewsAt)) res.set('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
  return { updatedAt: new Date().toISOString(), stars: list.slice(0, Math.min(Number(req.query.limit) || max, max)).map(({ bio, ...s }) => s) };
}));

app.get('/api/stars/:id', wrap(async (req) => {
  const s = await findStar(req.params.id);
  if (!s) throw new Error('Unknown star');
  return { ...s, credit: photoCredit(s.image) };
}));

// Photographer and licence of every star photo.
app.get('/api/credits', wrap(async () => allCredits()));

// Where the data comes from, with live counts.
app.get('/api/sources', wrap(async () => {
  const [items, disc, wired] = await Promise.all([outletItems(), discoveredStars().catch(() => ({})), wireItems()]);
  const perOutlet = Object.fromEntries(OUTLETS.map(([n]) => [n, 0]));
  items.forEach((i) => { perOutlet[i.source] = (perOutlet[i.source] || 0) + 1; });
  const aggregated = new Set(items.map((i) => i.source));
  return {
    wikipedias: ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam'],
    discoveredStars: Object.fromEntries(Object.entries(disc).map(([k, v]) => [k, v.length])),
    outlets: perOutlet,
    outletArticles: items.length,
    aggregators: ['Bing News (hundreds of publishers)', 'Google News (hundreds of publishers)'],
    countrywide: { sources: wireSources(), headlines: wired.length, publishers: new Set(wired.map((n) => n.source)).size, languages: [...new Set(wired.map((n) => n.language))] },
    videos: videosOn() ? 'YouTube Data API' : 'off (no YOUTUBE_API_KEY)',
    rewriter: aiOn() ? 'Claude' : 'rules (no ANTHROPIC_API_KEY)',
    structured: ['Wikidata', 'Wikimedia Pageviews', 'Wikimedia Top Articles'],
    publishersSeen: aggregated.size,
  };
}));

// Live headlines for any query (used by stories).
app.get('/api/news', wrap(async (req) => {
  const q = String(req.query.q || '').slice(0, 120);
  if (!q) return [];
  const items = uniqueNews(await news(q, Math.min(Number(req.query.limit) || 12, 30), [String(req.query.name || '').slice(0, 80), String(req.query.alias || '').slice(0, 80)].filter(Boolean)));
  // ?star=Prabhas: give each story a different photo of that star.
  const star = req.query.star ? await findStar(String(req.query.star).slice(0, 120)).catch(() => null) : null;
  return star ? [...await videosOf([star.fullName, star.name], 3), ...await withPhotos(items, star)] : items;
}));

// The same story often arrives twice (same link, or the same headline from two outlets): keep the first.
function uniqueNews(items) {
  const seen = new Set();
  // letters/digits in English and Indian scripts (Devanagari to Sinhala range) count; punctuation is ignored
  const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-෿]+/g, ' ').trim();
  return (items || []).filter((n) => {
    const u = String(n.url || '').split(/[?#]/)[0].replace(/\/+$/, ''), h = key(n.title).slice(0, 90);
    if (seen.has(u) || (h && seen.has(h))) return false;
    seen.add(u); if (h) seen.add(h);
    return true;
  });
}

// Home feed / For You: latest headlines about the currently trending stars.
app.get('/api/feed', wrap(async (req) => {
  const stars = (await starsFor(req.query.industry, 'global')).slice(0, Number(req.query.stars) || 6);
  const per = await Promise.all(stars.map(async (s) => {
    const items = await news(s.newsQuery, 12, [s.fullName, s.name]);
    const clips = await videosOf([s.fullName, s.name], 1);
    return [...clips, ...await withPhotos(items.slice(0, 3), s)].map((n) => ({ ...n, star: pickStar(s) }));
  }));
  const seen = new Set();
  return per
    .flat()
    .filter((n) => !seen.has(n.url) && seen.add(n.url))
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
}));

const pickStar = (s) => ({ id: s.id, name: s.name, fullName: s.fullName, image: s.image, credit: photoCredit(s.image), industry: s.industry, role: s.role });

// Pictures for club stories: a freely licensed photo of the star named in the headline.
async function clubPhotos(items) {
  const used = new Set();
  return Promise.all(items.map(async (n) => {
    const id = starIn(n.title);
    const star = id && await within(findStar(id).catch(() => null), 1500, null);
    return star ? (await withPhotos([n], star, used))[0] : n;
  }));
}
// Hot Now clubs – each club is a live news channel.
app.get('/api/clubs', wrap(async (req) => {
  const industry = validIndustry(req.query.industry), tag = industryTag(industry);
  const top = (await within(starsFor(industry, 'global').catch(() => []), 3000, [])).slice(0, CLUBS.length);
  return Promise.all(CLUBS.map(async (c, i) => {
    const items = await clubNews(c.key, c.query(tag), industry);
    // Cover: a freely licensed photo of one of the industry's top stars (a different star per club).
    const photos = top[i] ? await within(starPhotos(top[i]).catch(() => []), 2500, []) : [];
    const pic = photos[i % (photos.length || 1)];
    return { key: c.key, title: c.title, cover: pic?.url || top[i]?.image || null, credit: pic ? { by: pic.credit, license: pic.license, page: pic.page } : photoCredit(top[i]?.image), count: items.length, latest: items[0] || null };
  }));
}));

app.get('/api/clubs/:key', wrap(async (req) => {
  const c = CLUBS.find((x) => x.key === req.params.key);
  if (!c) throw new Error('Unknown club');
  const industry = validIndustry(req.query.industry);
  return { key: c.key, title: c.title, items: await clubPhotos(await clubNews(c.key, c.query(industryTag(industry)), industry, 20)) };
}));

app.get('/api/movies', wrap(async (req) => {
  const ids = validIndustry(req.query.industry) ? [req.query.industry] : INDUSTRY_IDS;
  const lists = await Promise.allSettled(ids.map((id) => movies(id)));
  return lists.flatMap((l) => (l.status === 'fulfilled' ? l.value : [])).sort((a, b) => b.links - a.links);
}));

app.get('/api/search', wrap(async (req) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q.length < 2) return [];
  const local = (await allStars('global')).filter((s) => `${s.name} ${s.fullName}`.toLowerCase().includes(q.toLowerCase())).map((s) => ({ ...pickStar(s), description: s.description, kind: 'star' }));
  let wiki = [];
  try { wiki = (await searchWiki(q)).filter((w) => !local.some((l) => l.fullName === w.name)).map((w) => ({ ...w, kind: 'wiki', newsQuery: w.name })); } catch {}
  return [...local, ...wiki].slice(0, 10);
}));

// ---- Fan chat rooms: signed-in fans only, rate limited, shared across servers via the bus. ----
const roomId = (x) => String(x).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
const ROOMS = ['all', ...INDUSTRY_IDS];
// Messages still showing: deleted ones are hidden (a 'delete' event marks them).
const liveMsgs = (items) => { const gone = new Set(items.filter((x) => x.event === 'delete').map((x) => x.data?.id)); return items.filter((x) => x.event === 'message' && !gone.has(x.data?.id)); };

app.get('/api/chat/rooms', async (req, res) =>
  res.json(await Promise.all(ROOMS.map(async (id) => {
    const items = liveMsgs(await recent(`chat:${id}`, 150).catch(() => []));
    return { id, label: id === 'all' ? 'StarLoop Lounge' : `${INDUSTRIES[id].label} Fans`, online: await online(`chat:${id}`).catch(() => 0), messages: items.length, last: items.at(-1)?.data || null };
  }))),
);

// Plain JSON for the mobile app (React Native has no EventSource): it polls this.
app.get('/api/chat/:room/messages', async (req, res) => {
  const items = liveMsgs(await recent(`chat:${roomId(req.params.room)}`, 150).catch(() => []));
  res.json(items.slice(-100).map((x) => x.data));
});

app.get('/api/chat/:room/stream', async (req, res) => {
  const ch = `chat:${roomId(req.params.room)}`;
  const init = liveMsgs(await recent(ch, 150).catch(() => [])).slice(-100).map((x) => x.data);
  await stream(req, res, ch, { presence: true, init: (r) => { if (!req.get('last-event-id')) r.write(`event: init
data: ${JSON.stringify(init)}

`); } });
});

app.post('/api/chat/:room', async (req, res) => {
  try {
    const me = await whoIs(req);
    if (!me) return res.status(401).json({ error: 'Sign in to chat' });
    const id = roomId(req.params.room);
    if (!ROOMS.includes(id)) return res.status(404).json({ error: 'Room not found' });
    const text = core.tidy(req.body?.text, 500);
    if (!text) return res.status(400).json({ error: 'Message is empty' });
    await core.limit(`chat:${me.id}`, 15, 60, 'Slow down a little');
    const msg = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: me.name, userId: me.id, avatar: me.avatar || null, text, at: new Date().toISOString() };
    await publish(`chat:${id}`, 'message', msg);
    res.json(msg);
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// Delete your own chat message (admins: any message): everyone's screen removes it.
app.post('/api/chat/:room/:msgId/delete', async (req, res) => {
  try {
    const me = await whoIs(req);
    if (!me) return res.status(401).json({ error: 'Sign in to chat' });
    const ch = `chat:${roomId(req.params.room)}`;
    const m = (await recent(ch, 300)).find((x) => x.event === 'message' && x.data?.id === req.params.msgId);
    if (!m) return res.status(404).json({ error: 'Message not found' });
    if (m.data.userId !== me.id && !core.isAdmin(me.id)) return res.status(403).json({ error: 'You can only delete your own messages' });
    await publish(ch, 'delete', { id: m.data.id });
    res.json({ ok: true });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// Production: serve the built React app.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

export default app;

// Locally (not on Vercel) run a normal long-lived server.
if (!process.env.VERCEL) app.listen(PORT, () => {
  console.log(`StarLoop API on http://localhost:${PORT}`);
  // Warm the caches so the first page load is fast.
  outletItems().catch(() => {});
  warmWire();
  Promise.allSettled(INDUSTRY_IDS.map((id) => industryStars(id, 'global'))).then(() => console.log('Live star data warmed'));
});
