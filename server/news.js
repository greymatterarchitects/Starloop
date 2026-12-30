import { XMLParser } from 'fast-xml-parser';
import { INDUSTRIES, INDUSTRY_IDS } from './industries.js';
import { cached, getText, limiter, within } from './util.js';
import { outletMatches } from './outlets.js';
import { allowedUrl, wireItems } from './wire.js';
import { briefs } from './brief.js';
import { starVideos } from './videos.js';
import { findStar } from './wiki.js';

// NEWS_LICENSED_ONLY=1 uses only GDELT and Currents, and leaves out Bing, Google News and publishers' own feeds.
const LICENSED_ONLY = process.env.NEWS_LICENSED_ONLY === '1';

const parser = new XMLParser({ ignoreAttributes: true, processEntities: true, htmlEntities: true });
const newsLimit = limiter(4);
const MIN = 60_000;

const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const strip = (s = '') => String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function realUrl(link) {
  try {
    const u = new URL(link);
    return u.searchParams.get('url') || link;
  } catch {
    return link;
  }
}

function bingImage(src) {
  if (!src) return null;
  const u = src.replace(/^http:/, 'https:');
  return `${u}${u.includes('?') ? '&' : '?'}w=800&h=600&c=7&rs=1`;
}

async function bing(query) {
  const xml = await newsLimit(() => getText(`https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=en-IN&cc=IN`));
  const j = parser.parse(xml);
  return arr(j?.rss?.channel?.item).map((it) => ({
    title: strip(it.title),
    summary: strip(it.description),
    url: realUrl(it.link),
    source: strip(it['News:Source']).replace(/ on MSN$/, ''),
    image: bingImage(it['News:Image']),
    publishedAt: it.pubDate ? new Date(it.pubDate).toISOString() : null,
  }));
}

async function google(query) {
  const xml = await newsLimit(() => getText(`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`));
  const j = parser.parse(xml);
  return arr(j?.rss?.channel?.item).map((it) => {
    const source = typeof it.source === 'string' ? it.source : '';
    return {
      title: strip(it.title).replace(new RegExp(` - ${source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), ''),
      summary: '',
      url: it.link,
      source,
      image: null,
      publishedAt: it.pubDate ? new Date(it.pubDate).toISOString() : null,
    };
  });
}

/** Raw stories for a query from Bing News and Google News together. */
function searchFeeds(query) {
  if (LICENSED_ONLY) return Promise.resolve([]);
  return cached(`news:v2:${query.toLowerCase()}`, 12 * MIN, async () => {
    const got = await Promise.allSettled([bing(query), google(query)]);
    got.forEach((g, i) => g.status === 'rejected' && console.warn(`${['bing', 'google'][i]} news failed:`, g.reason?.message));
    if (got.every((g) => g.status === 'rejected')) throw got[0].reason; // keep the previous list
    return got.flatMap((g) => g.value || []);
  });
}
const headKey = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().slice(0, 90);
function newestUnique(items) {
  const seen = new Set();
  return items.filter((n) => {
    const u = String(n.url || '').split(/[?#]/)[0].replace(/\/+$/, ''), h = headKey(n.title || '');
    n.title = String(n.title || '').replace(/\s+[|–-]\s+[\w-]+\.(com|in|net|org)$/i, ''); // site name left at the end
    if (!n.title || !allowedUrl(n.url) || !realHeadline(n) || seen.has(u) || seen.has(h)) return false;
    seen.add(u); seen.add(h);
    return true;
  }).sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
}

/** Every star's name -> industry and page id. */
let roster = null;
const allNames = () => (roster ||= INDUSTRY_IDS.flatMap((id) => INDUSTRIES[id].roster.map(([name, title]) => ({ id, title, names: [name, title.replace(/_/g, ' ').replace(/ \(.*\)$/, '')], words: nameWords(name) }))));
const rosterStar = (names) => allNames().find((s) => s.names.some((n) => names.includes(n)));
export { mentions };

/** Stories for a query, rewritten as StarLoop briefs (own heading, 30-40 word summary, publisher linked). Newest first.
 *  `person`: one name or several, e.g. ['Duniya Vijay', 'Vijay Kumar']: keeps only stories that actually name them. */
export async function news(query, limit = 12, person = null) {
  const names = (Array.isArray(person) ? person : [person]).filter(Boolean);
  if (!names.length) {
    const items = newestUnique(await searchFeeds(query)).slice(0, limit);
    return briefs(items, `q:${query.toLowerCase()}`);
  }
  const home = rosterStar(names);
  const [found, direct, wired, star] = await Promise.all([
    searchFeeds(query).catch(() => []),
    LICENSED_ONLY ? [] : outletMatches(names[0]).catch(() => []),
    // A one-word name ("Vijay") is only looked for in the star's own industry.
    wireItems(home && names.some((n) => nameWords(n).length === 1) ? [home.id] : INDUSTRY_IDS).catch(() => []),
    home ? within(findStar(home.title).catch(() => null), 1500, null) : null,
  ]);
  // "Vijay" also finds the Vijay Hazare Trophy: sport is left out for stars with a one-word name.
  const oneWord = names.every((n) => nameWords(n).length === 1);
  const items = newestUnique([...found, ...direct, ...wired].filter((n) => mentions(n, names) && !(oneWord && SPORT.test(n.title)))).slice(0, limit);
  return briefs(items, `star:${home?.title || names[0].toLowerCase()}`, star);
}

/** Newest official YouTube videos that name a star. */
export const videosOf = (names, limit = 2) => starVideos(names, (title, who) => mentions({ title }, who), limit).catch(() => []);

const SPORT = /\b(trophy|cricket|wickets?|ranji|innings|batters?|bowlers?|quarter-?finals?|semi-?finals?|t20|odi|test match|all-round|hazare|ipl|cricbuzz)\b/i;
const CLUB_WORDS = {
  'box-office-buzz': /box ?office|crore|collections?|advance booking|opening day|gross|earns|blockbuster/i,
  'events-premieres': /premiere|pre-?release|event|launch|trailer|teaser|red carpet|audio|screening|award/i,
  'on-set-stories': /shoot|filming|on set|schedule|wraps?\b|joins? (the )?cast/i,
  'behind-the-scenes': /behind|making|reveals?|recalls?|director|interview|opens up|script/i,
};
const FILM = /\b(films?|movies?|cinema|box ?office|trailer|teaser|actors?|actress|director|OTT|sequel|[btkm]ollywood|hollywood|sandalwood)\b/i;
/** Stories for a "Hot Now" club: the usual search plus matching country-wide headlines. */
export async function clubNews(key, query, industry, limit = 12) {
  const [found, wired] = await Promise.all([searchFeeds(query).catch(() => []), wireItems(INDUSTRIES[industry] ? [industry] : INDUSTRY_IDS)]);
  const items = newestUnique([...found, ...wired.filter((n) => CLUB_WORDS[key]?.test(n.title) && FILM.test(n.title))]).slice(0, limit);
  return briefs(items, `club:${key}:${industry || 'all'}`);
}
/** The first well-known star named in a headline (for a club story's picture). */
export const starIn = (title) => allNames().find((s) => s.words.length > 1 && mentions({ title }, [s.names[0]]))?.title || null;

// Words of a name that must all appear (ignores initials, "Jr", "Sr" and dots), e.g. "Jr. NTR" -> ["ntr"].
const nameWords = (name) => String(name).toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9ऀ-෿]+/)
  .filter((w) => w.length > 1 && !['jr', 'sr'].includes(w));
function mentions(item, names) {
  let text = ` ${item.title} ${item.summary || ''} `.toLowerCase().replace(/[^a-z0-9ऀ-෿]+/g, ' ');
  // A one-word name ("Vijay") must not match someone else's ("Vijay Deverakonda").
  for (const n of names) { const w = nameWords(n); if (w.length === 1) for (const o of allNames()) if (o.words.length > 1 && o.words.includes(w[0])) text = text.replaceAll(` ${o.words.join(' ')} `, ' '); }
  // every word of the name, also as a possessive ("Prabhas's" becomes "prabhas s")
  return names.some((n) => { const w = nameWords(n); return w.length > 0 && w.every((x) => text.includes(` ${x} `)); });
}
// Drops "headlines" that are really a web-address slug or a single word, like "puri-jagannadh".
function realHeadline(n) {
  const t = String(n.title || '').replace(/^["'\s]+|["'\s]+$/g, '');
  return t.length >= 16 && /\s/.test(t) && !/^[\w-]+$/.test(t);
}
