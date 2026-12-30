/* Country-wide headline collector.
     GDELT Project      free, no key. Watches news sites across India in English and Indian languages.
     Currents News API  optional, needs CURRENTS_API_KEY.
   Both give a headline, publisher, link and time. Article pages are never opened or copied. */
import { INDUSTRIES, INDUSTRY_IDS } from './industries.js';
import { redis } from './storage.js';
import { cached, limiter, within } from './util.js';

const KEY = process.env.CURRENTS_API_KEY || '';
const REFRESH_MS = 45 * 60_000; // 6 industries x 32 refreshes a day = 192 requests (Currents free plan: 250)
const KEEP_MS = 48 * 3600_000;
const MAX_KEPT = 200;
// Publishers who asked to be left out: comma-separated domains in NEWS_BLOCKED_DOMAINS. Applies to every source.
const BLOCKED = String(process.env.NEWS_BLOCKED_DOMAINS || '').toLowerCase().split(',').map((d) => d.trim()).filter(Boolean);

const PUBLISHERS = {
  'hindustantimes.com': 'Hindustan Times', 'timesofindia.indiatimes.com': 'Times of India', 'indianexpress.com': 'The Indian Express',
  'thehindu.com': 'The Hindu', 'ndtv.com': 'NDTV', 'news18.com': 'News18', 'bollywoodhungama.com': 'Bollywood Hungama',
  'freepressjournal.in': 'Free Press Journal', 'ibtimes.co.in': 'IBTimes India', 'pinkvilla.com': 'Pinkvilla', 'koimoi.com': 'Koimoi',
  'moneycontrol.com': 'Moneycontrol', 'deccanchronicle.com': 'Deccan Chronicle', 'deccanherald.com': 'Deccan Herald', 'firstpost.com': 'Firstpost',
  'indiatoday.in': 'India Today', '123telugu.com': '123Telugu', 'filmibeat.com': 'Filmibeat', 'dnaindia.com': 'DNA India', 'mid-day.com': 'Mid-day',
  'zeenews.india.com': 'Zee News', 'variety.com': 'Variety', 'deadline.com': 'Deadline', 'hollywoodreporter.com': 'The Hollywood Reporter',
  'economictimes.indiatimes.com': 'The Economic Times',
};
export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^(www|m|amp)\./, '').toLowerCase(); } catch { return ''; } };
export const allowedUrl = (url) => { const h = hostOf(url); return !!h && !BLOCKED.some((d) => h === d || h.endsWith(`.${d}`)); };

// GDELT puts spaces around punctuation ("Rs . 30 . 42 lakhs", "17 , 701"); this puts the headline back as published.
const tidyTitle = (s = '') => String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
  .replace(/(\d) ([.,]) (?=\d)/g, '$1$2').replace(/ ([,.;:!?%)\]])/g, '$1').replace(/([([]) /g, '$1')
  .replace(/(\w) (['’]) ?(s|t|re|ve|ll|d|m)\b/gi, '$1$2$3').replace(/(\w) - (?=[a-z])/g, '$1-').replace(/\bpan - India/gi, 'pan-India').trim();

function item(title, url, at, via, language = 'English') {
  const host = hostOf(url), when = new Date(at);
  if (!/^https?:\/\//.test(url || '') || !allowedUrl(url) || Number.isNaN(+when)) return null;
  // Drop the publisher's name at the end ("... - TeluguPeople.com News"): it is shown separately.
  const site = host.split('.')[0].replace(/[^a-z0-9]/g, '');
  const t = tidyTitle(title).replace(/\s+[-|–]\s+([^-|–]{3,40})$/, (m, end) => (end.toLowerCase().replace(/[^a-z0-9]/g, '').includes(site) ? '' : m));
  if (t.length < 16 || !/\s/.test(t)) return null; // not a real headline
  return { title: t, url, source: PUBLISHERS[host] || host, publishedAt: new Date(Math.min(+when, Date.now())).toISOString(), via, language, summary: '', image: null };
}

/** What to ask for: the industry's name and its biggest stars. */
function topicOf(id) {
  const names = INDUSTRIES[id].stars.map(([name]) => name.replace(/\./g, '').trim()).filter((n) => n.includes(' ')).slice(0, 9);
  return `(${[INDUSTRIES[id].label, ...names.map((n) => `"${n}"`)].join(' OR ')})`;
}

async function fromCurrents(id) {
  const q = new URLSearchParams({ query: topicOf(id), language: 'en', page_size: '20' });
  const r = await fetch(`https://api.currentsapi.services/v1/search?${q}`, { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Currents HTTP ${r.status}`);
  return ((await r.json()).news || []).map((n) => item(n.title, n.url, String(n.published || '').replace(' +0000', 'Z').replace(' ', 'T'), 'currents')).filter(Boolean);
}

const oneAtATime = limiter(1);
let lastGdelt = 0, secureDownUntil = 0;
const pause = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
// GDELT allows one request every 5 seconds. It searches translated text, so English names also find Telugu, Hindi ... stories.
const fromGdelt = (id) => oneAtATime(async () => {
  const q = new URLSearchParams({ mode: 'artlist', format: 'json', maxrecords: '150', timespan: '2d', sort: 'datedesc', query: `${topicOf(id)} ${id === 'hollywood' ? 'sourcelang:english' : 'sourcecountry:india'}` });
  for (let attempt = 0; ; attempt++) {
    await pause(lastGdelt + 6000 - Date.now());
    // Its secure address is often unreachable while the plain one answers. Only public headlines travel here, never keys or user data.
    const ask = (scheme, ms) => fetch(`${scheme}://api.gdeltproject.org/api/v2/doc/doc?${q}`, { signal: AbortSignal.timeout(ms) });
    const r = await (secureDownUntil > Date.now() ? ask('http', 25_000) : ask('https', 8000).catch(() => { secureDownUntil = Date.now() + 30 * 60_000; return ask('http', 25_000); })).finally(() => { lastGdelt = Date.now(); });
    if (r.status === 429 && attempt < 2) { await pause(6000); continue; }
    if (!r.ok) throw new Error(`GDELT HTTP ${r.status}`);
    const text = await r.text();
    if (!text.trim().startsWith('{')) throw new Error(`GDELT: ${text.slice(0, 80)}`);
    return (JSON.parse(text).articles || []).map((a) => item(a.title, a.url, String(a.seendate).replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'), 'gdelt', a.language)).filter(Boolean);
  }
});

// At most one attempt per industry every 10 minutes, across all servers, even when a source is failing.
const RETRY_MS = 10 * 60_000;
const tried = new Map();
async function claim(id) {
  if (Date.now() - (tried.get(id) || 0) < RETRY_MS) return false;
  tried.set(id, Date.now());
  if (!redis) return true;
  return !!(await redis.set(`starloop:newslock:${id}`, 1, { nx: true, px: RETRY_MS }).catch(() => true));
}

function wire(id) {
  return cached(`wire:v1:${id}`, REFRESH_MS, async (previous) => {
    if (!(await claim(id))) throw new Error('wire: tried a moment ago'); // the previous list is served
    const got = await Promise.allSettled([...(KEY ? [fromCurrents(id)] : []), fromGdelt(id)]);
    got.filter((g) => g.status === 'rejected').forEach((g) => console.warn('News wire:', id, g.reason?.message));
    if (got.every((g) => g.status === 'rejected')) throw got[0].reason;
    const since = new Date(Date.now() - KEEP_MS).toISOString(), seen = new Set();
    return [...got.flatMap((g) => g.value || []), ...(previous || [])]
      .filter((n) => n.publishedAt > since && !seen.has(n.url) && seen.add(n.url))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_KEPT);
  });
}
/** Recent headlines of all (or some) industries. Never waits long: a list still loading shows up on the next visit. */
export async function wireItems(ids = INDUSTRY_IDS) {
  const lists = await Promise.all(ids.map((id) => within(wire(id), 1200, [])));
  const seen = new Set();
  return lists.flat().filter((n) => allowedUrl(n.url) && !seen.has(n.url) && seen.add(n.url));
}
export const warmWire = () => Promise.allSettled(INDUSTRY_IDS.map(wire));
export const wireSources = () => ['GDELT Project', ...(KEY ? ['Currents News API'] : [])];
