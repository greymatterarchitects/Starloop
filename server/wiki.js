import { notFree } from './credits.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { INDUSTRIES, INDUSTRY_IDS } from './industries.js';
import { cached, chunk, clamp, expire, getJson, limiter } from './util.js';
import { waitUntil } from '@vercel/functions';
import { discoveredStars } from './discover.js';
import { tmdbPortrait } from './portraits.js';

const H = 3600_000;
const wikiLimit = limiter(6);
const LOCAL = !process.env.VERCEL;
const pvLimit = limiter(LOCAL ? 4 : 20); // pageviews come from a different Wikimedia service (REST API), so they get their own queue

const ROLE_WORDS = [
  ['actress', 'Actress'], ['actor', 'Actor'], ['producer', 'Producer'], ['director', 'Director'],
  ['screenwriter', 'Writer'], ['playback singer', 'Singer'], ['singer', 'Singer'], ['dancer', 'Dancer'],
  ['politician', 'Politician'], ['model', 'Model'], ['television personality', 'TV Host'], ['wrestler', 'Wrestler'],
];

function rolesFrom(text = '') {
  const t = text.toLowerCase();
  const found = [];
  for (const [w, label] of ROLE_WORDS) {
    const i = t.indexOf(w);
    if (i >= 0 && !found.some((f) => f.label === label || (label === 'Actor' && f.label === 'Actress'))) found.push({ i, label });
  }
  return found.sort((a, b) => a.i - b.i).slice(0, 2).map((f) => f.label).join(' · ') || 'Actor';
}

const cleanImg = (u) => (u ? u.replace(/\?utm_[^]*$/, '') : null);

/** Live Wikipedia profile data (photo, description, intro, regional-language title) for a set of titles.
 *  Batches run in parallel. With `until` (a timestamp), batches not finished by then are skipped;
 *  out.__skipped counts skipped batches so callers can treat the result as unfinished. */
export async function wikiProfiles(titles, regionalLang, until = Infinity) {
  const out = {};
  let skipped = 0;
  await Promise.all(chunk(titles, 20).map(async (group) => {
    const params = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', redirects: '1',
      prop: 'pageimages|description|extracts|langlinks|pageprops', ppprop: 'wikibase_item',
      piprop: 'thumbnail|original', pithumbsize: '720', pilicense: 'any',
      exintro: '1', explaintext: '1', exsentences: '2', exlimit: 'max', lllimit: 'max',
      titles: group.join('|'),
    });
    if (regionalLang) params.set('lllang', regionalLang);
    let j;
    try {
      j = await wikiLimit(async () => (Date.now() > until ? null : getJson(`https://en.wikipedia.org/w/api.php?${params}`)));
      if (!j) { skipped++; return; }
    } catch (e) { skipped++; console.warn('profiles batch skipped:', e.message.slice(0, 80)); return; } // one bad batch must not sink the whole list
    const q = j.query || {};
    const norm = Object.fromEntries((q.normalized || []).map((n) => [n.from, n.to]));
    const redir = Object.fromEntries((q.redirects || []).map((n) => [n.from, n.to]));
    const pages = Object.fromEntries((q.pages || []).map((p) => [p.title, p]));
    for (const t of group) {
      let k = norm[t] || t.replace(/_/g, ' ');
      k = redir[k] || k;
      const p = pages[k];
      if (!p || p.missing) continue;
      out[t] = {
        title: p.title,
        description: p.description || '',
        extract: p.extract || '',
        image: cleanImg(p.thumbnail?.source || p.original?.source),
        imageOriginal: cleanImg(p.original?.source),
        regionalTitle: p.langlinks?.[0]?.title || null,
        qid: p.pageprops?.wikibase_item || null,
        wikiUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
      };
    }
  }));
  if (skipped) out.__skipped = skipped;
  return out;
}

const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

/** Daily human page views (last 14 days) – the real-world popularity signal behind trend scores. */
/** Total English Wikipedia views over the last 12 months — a steady measure of fan-base size (not a weekly spike). */
export async function yearlyViews(title) {
  return cached(`pvy:${title}`, 24 * H, async () => {
    const end = new Date(); end.setUTCDate(1);
    const start = new Date(end); start.setUTCFullYear(end.getUTCFullYear() - 1);
    const f = (d) => d.toISOString().slice(0, 7).replace('-', '') + '0100';
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(title.replace(/ /g, '_'))}/monthly/${f(start)}/${f(end)}`;
    try { return ((await wikiLimit(() => getJson(url))).items || []).reduce((a, i) => a + i.views, 0); } catch { return 0; }
  }, { local: true });
}

// Wikipedia limits how many requests one computer may make. When it says "wait N seconds", a long-running
// local server pauses every lookup for that long and then carries on, instead of giving up on those stars.
let pausedUntil = 0;
async function viewsJson(url) {
  if (!LOCAL) return getJson(url);
  for (let attempt = 0; ; attempt++) {
    while (Date.now() < pausedUntil) await new Promise((r) => setTimeout(r, pausedUntil - Date.now() + Math.random() * 500));
    const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'StarLoop/1.0 (local development app)' }, signal: AbortSignal.timeout(25_000) });
    if (r.ok) return r.json();
    if ((r.status !== 429 && r.status !== 503) || attempt >= 20) throw new Error(`HTTP ${r.status} for ${url}`);
    const wait = Math.min(90, Number(r.headers.get('retry-after')) || 5) * 1000;
    pausedUntil = Math.max(pausedUntil, Date.now() + wait);
  }
}

/** rank: place in the industry's list, so the biggest stars are looked up first. */
export async function pageviews(project, title, rank = 0) {
  return cached(`pv:${project}:${title}`, 3 * H, async () => {
    const end = new Date(Date.now() - 86400_000);
    const start = new Date(end.getTime() - 13 * 86400_000);
    const art = encodeURIComponent(title.replace(/ /g, '_'));
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${project}/all-access/user/${art}/daily/${ymd(start)}00/${ymd(end)}00`;
    try {
      const j = await pvLimit(() => viewsJson(url), rank);
      return (j.items || []).map((i) => ({ day: i.timestamp.slice(0, 8), views: i.views }));
    } catch (e) {
      if (/HTTP 404/.test(e.message)) return []; // page has no views recorded: genuinely zero
      throw e; // busy/failed: not cached, so it is retried on the next build
    }
  }, { local: true });
}

function scoreFrom(series, ceiling) {
  const views = series.map((s) => s.views);
  const last7 = views.slice(-7).reduce((a, b) => a + b, 0);
  const prev7 = views.slice(-14, -7).reduce((a, b) => a + b, 0);
  const growth = prev7 ? (last7 - prev7) / prev7 : 0;
  const trend = clamp(Math.round((100 * Math.log10(last7 + 1)) / Math.log10(ceiling)), 1, 99);
  const engagement = clamp(Math.round(70 + 29 * Math.tanh(growth * 1.5)), 1, 99);
  const score = Math.round(trend * 0.65 + engagement * 0.35) / 10;
  return { trend, engagement, score: Number(score.toFixed(1)), weeklyViews: last7, growthPct: Math.round(growth * 100) };
}

const norm = (t) => t.replace(/ /g, '_').toLowerCase();

/** Canonical Wikipedia page title → industry, for every curated headliner (so no star appears twice). */
// Page title -> industry for everyone in every roster, from the saved profiles (no live Wikipedia call).
let homeMap = null;
async function curatedHome() {
  if (!homeMap) {
    homeMap = new Map();
    for (const id of INDUSTRY_IDS) for (const [, t] of INDUSTRIES[id].roster) {
      const p = STATIC_PROFILES[`${INDUSTRIES[id].lang}|${t}`];
      if (p && !homeMap.has(p.title)) homeMap.set(p.title, id);
    }
  }
  return homeMap;
}

/** Curated headliners + everyone Wikipedia readers are trending on right now for this industry. */
export async function roster(id) {
  const ind = INDUSTRIES[id];
  const list = ind.roster.map(([name, title, newsQuery]) => ({ name, title, newsQuery, discovered: false }));
  let found = [];
  try {
    const timeout = new Promise((r) => setTimeout(() => r(null), 6000));
    const d = await Promise.race([discoveredStars(), timeout]); // keeps running in the background if slow
    found = d?.[id] || [];
  } catch (e) { console.warn('discovery failed:', e.message); }
  const seen = new Set(list.map((s) => norm(s.title)));
  for (const d of found.slice(0, 30)) {
    if (seen.has(norm(d.title))) continue;
    seen.add(norm(d.title));
    list.push({ name: d.name, title: d.title, newsQuery: d.qualified ? `${d.name} actor` : d.name, discovered: true });
  }
  return list;
}

// Profiles saved by scripts/build-profiles.mjs (Wikipedia refuses most requests from cloud servers like
// Vercel, so the live site reads this file and only looks up stars that are not in it yet).
const STATIC_PROFILES = (() => { try { return JSON.parse(fs.readFileSync(new URL('./profiles.json', import.meta.url), 'utf8')); } catch { return {}; } })();

export async function industryProfiles(id, titles) {
  const ind = INDUSTRIES[id];
  const out = {};
  const missing = [];
  for (const t of titles) {
    const p = STATIC_PROFILES[`${ind.lang}|${t}`];
    if (p) out[t] = p; else if (p === undefined) missing.push(t);
  }
  if (!missing.length) return out;
  // New names (e.g. stars trending on Wikipedia right now): a short live lookup that may fail without harm.
  const sig = crypto.createHash('sha1').update(missing.join('|')).digest('hex').slice(0, 16);
  const live = await cached(`profiles2:${id}:${sig}`, 12 * H, () => wikiProfiles(missing, ind.lang, Date.now() + 8_000), { partial: (v) => v?.__skipped > 0 }).catch(() => ({}));
  return { ...live, ...out };
}

/** Ranked stars for an industry. scope: 'india' (regional-language Wikipedia readers) | 'global' (English Wikipedia). */
// A full roster (up to 500 stars) needs one pageviews call per star. Builds get a time budget so a
// request never runs into the 60s serverless limit: stars not reached yet keep their previous score,
// and the list is marked unfinished so it is completed in the background a minute later.
const BUILD_BUDGET_MS = 18_000;
const NO_VIEWS = { trend: 0, engagement: 0, score: 0, weeklyViews: 0, growthPct: 0, viewsAt: 0 }; // not fetched yet: sorts last
const byDeadline = (p, until) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), Math.max(0, until - Date.now())))]);

export async function industryStars(id, scope = 'global') {
  let partial = false;
  const key = `stars:v6:${id}:${scope}:${INDUSTRIES[id].roster.length}`;
  return cached(key, 2 * H, async (previous) => {
    const before = new Map((Array.isArray(previous) ? previous : []).map((r) => [r.id, r]));
    const ind = INDUSTRIES[id];
    const list = await roster(id);
    const profiles = await industryProfiles(id, list.map((x) => x.title));
    if (profiles.__skipped) partial = true;
    const seenPages = new Set();
    // 1) Who is in the list (profile data only).
    const rows = (await Promise.all(
      list.map(async ({ name, title, newsQuery, discovered }) => {
        const p = profiles[title];
        if (!p || seenPages.has(p.title)) return null;
        seenPages.add(p.title);
        if (discovered) {
          if (!p.image || notFree(p.image)) return null; // only people with a real photo
          if (!/actor|actress|film|director|singer|filmmaker/i.test(p.description)) return null; // film people only
          if ((await curatedHome()).get(p.title)) return null; // already headlining an industry
        }
        const useRegional = scope === 'india' && p.regionalTitle;
        return {
          id: title, name, fullName: p.title.replace(/ \(.*\)$/, ''), industry: id, industryLabel: ind.label,
          role: rolesFrom(`${p.description}. ${p.extract}`), description: p.description, bio: p.extract,
          image: notFree(p.image) ? null : p.image, imageOriginal: notFree(p.imageOriginal) ? null : p.imageOriginal, wikiUrl: p.wikiUrl, qid: p.qid,
          portrait: (await tmdbPortrait(p.title.replace(/ (.*)$/, ''))) || null,
          newsQuery: newsQuery || name, discovered,
          source: useRegional ? `${ind.lang}.wikipedia` : 'en.wikipedia',
          _page: useRegional ? p.regionalTitle : p.title, _ceiling: useRegional ? 10_000 : 1_000_000,
        };
      }),
    )).filter(Boolean);
    if (!rows.length) throw new Error(`No profiles for ${id} yet`); // never cache an empty list

    // 2) View counts: reuse ones fetched in the last 6 hours, fetch the rest (stars with no data first).
    const now = Date.now();
    const keep = (o) => ({ trend: o.trend, engagement: o.engagement, score: o.score, weeklyViews: o.weeklyViews, growthPct: o.growthPct, viewsAt: o.viewsAt });
    const need = [];
    for (const r of rows) {
      const old = before.get(r.id);
      if (old?.viewsAt && old.source === r.source && now - old.viewsAt < 6 * H) Object.assign(r, keep(old));
      else { Object.assign(r, old?.viewsAt && old.source === r.source ? keep(old) : NO_VIEWS); need.push(r); }
    }
    need.sort((a, b) => (a.viewsAt || 0) - (b.viewsAt || 0));
    const until = Date.now() + BUILD_BUDGET_MS;
    const lookups = need.map((r, i) => pageviews(r.source, r._page, i).catch(() => null));
    await Promise.all(need.map(async (r, i) => {
      const series = await byDeadline(lookups[i], until);
      if (series) Object.assign(r, scoreFrom(series, r._ceiling), { viewsAt: Date.now() });
      else partial = true;
    }));
    // Lookups still running keep going after we answer; once they land (they're now in memory),
    // rebuild once more so the saved list is completed without waiting for another visitor.
    const scored = rows.filter((r) => r.viewsAt).length;
    const scoredBefore = [...before.values()].filter((r) => r.viewsAt).length;
    if (partial && scored > scoredBefore) {
      waitUntil(Promise.allSettled(lookups).then(() => { expire(key); return industryStars(id, scope); }).catch(() => {}));
    }
    const ready = rows.map(({ _page, _ceiling, ...r }) => r);

    // A rebuild that lost most stars (e.g. Wikipedia refusing requests) keeps the previous list instead.
    if (before.size && ready.length < before.size * 0.8) { partial = true; return previous; }
    // Ranking: this week's readership (40%), its growth (10%) and fame (50%) = Instagram + X followers
    // (150M+ = top). Growth alone used to put one-week spikes above the industry's biggest stars.
    // Stars with no follower data get a slightly lower stand-in based on their readership.
    const { socialFollowers } = await import('./facts.js'); // loaded here: facts.js imports this file
    const social = await Promise.race([socialFollowers(ready).catch(() => ({})), new Promise((r) => setTimeout(() => r({}), 6000))]);
    for (const r of ready) {
      const f = social[r.id]?.total || 0;
      r.fame = f ? clamp(Math.round((100 * Math.log10(f)) / Math.log10(150e6)), 1, 99) : Math.round((r.trend || 0) * 0.8);
      r.followers = f || null;
      r.score = r.viewsAt ? Number((Math.round((r.trend || 0) * 0.4 + (r.engagement || 0) * 0.1 + r.fame * 0.5) / 10).toFixed(1)) : 0;
    }
    return ready.sort((a, b) => b.score - a.score || b.weeklyViews - a.weeklyViews).map((r, i) => ({ ...r, rank: i + 1 }));
  }, { partial: () => partial });
}

export async function allStars(scope = 'global') {
  const lists = await Promise.all(INDUSTRY_IDS.map((id) => industryStars(id, scope)));
  // Mix industries fairly: each industry's #1s first, then #2s… (otherwise Hollywood's huge
  // worldwide view counts fill the whole "All" list).
  return lists.flatMap((l) => l.map((r, i) => ({ r, tier: i })))
    .sort((a, b) => a.tier - b.tier || b.r.score - a.r.score || b.r.weeklyViews - a.r.weeklyViews)
    .map(({ r }, i) => ({ ...r, rank: i + 1 }));
}

export async function findStar(id) {
  // Look in the star's own industry first, so opening one star page never builds all six lists.
  const home = INDUSTRY_IDS.filter((ind) => INDUSTRIES[ind].roster.some((s) => s[1] === id));
  for (const ind of [...home, ...INDUSTRY_IDS.filter((x) => !home.includes(x))]) {
    const s = (await industryStars(ind, 'global')).find((x) => x.id === id);
    if (s) return s;
  }
  return null;
}

/** Current & upcoming films from Wikidata, enriched with Wikipedia posters/descriptions, ordered by global coverage. */
export async function movies(id) {
  return cached(`movies:${id}`, 6 * H, async () => {
    const ind = INDUSTRIES[id];
    const from = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 240 * 86400_000).toISOString().slice(0, 10);
    const country = ind.wdCountry ? `?film wdt:P495 wd:${ind.wdCountry}.` : '';
    const sparql = `SELECT ?film ?filmLabel (MIN(?date) AS ?release) ?article ?links WHERE {
      ?film wdt:P31 wd:Q11424; wdt:P364 wd:${ind.wdLang}; wdt:P577 ?date; wikibase:sitelinks ?links. ${country}
      FILTER(?date >= "${from}T00:00:00Z"^^xsd:dateTime && ?date <= "${to}T00:00:00Z"^^xsd:dateTime)
      ?article schema:about ?film; schema:isPartOf <https://en.wikipedia.org/>.
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } GROUP BY ?film ?filmLabel ?article ?links ORDER BY DESC(?links) LIMIT 30`;
    const j = await getJson(`https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}`, { Accept: 'application/sparql-results+json' });
    const rows = j.results.bindings.map((b) => ({
      wikidata: b.film.value.split('/').pop(),
      title: b.filmLabel.value,
      release: b.release.value.slice(0, 10),
      wikiTitle: decodeURIComponent(b.article.value.split('/wiki/')[1]),
      links: Number(b.links.value),
    }));
    const seen = new Set();
    const unique = rows.filter((r) => !seen.has(r.wikidata) && seen.add(r.wikidata));
    const prof = await wikiProfiles(unique.map((r) => r.wikiTitle));
    const today = new Date().toISOString().slice(0, 10);
    return unique.map((r) => {
      const p = prof[r.wikiTitle] || {};
      return {
        ...r, industry: id, industryLabel: ind.label, language: ind.language,
        poster: p.image || null, description: p.description || '', synopsis: p.extract || '',
        wikiUrl: p.wikiUrl, status: r.release > today ? 'Upcoming' : 'Released',
      };
    });
  });
}

/** Free-text search across Wikipedia (people/films) with photos. */
export async function searchWiki(q) {
  return cached(`search:${q.toLowerCase()}`, 2 * H, async () => {
    const params = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: q, gsrlimit: '8',
      prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '200', pilicense: 'any',
    });
    const j = await getJson(`https://en.wikipedia.org/w/api.php?${params}`);
    return (j.query?.pages || [])
      .sort((a, b) => a.index - b.index)
      .map((p) => ({ id: p.title.replace(/ /g, '_'), name: p.title, description: p.description || '', image: cleanImg(p.thumbnail?.source) }));
  });
}
