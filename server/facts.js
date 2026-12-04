import fs from 'node:fs';
// Real facts about a star from Wikidata: filmography with release dates, birth date, birthplace.
// Used for release countdowns and the daily fan quiz.
import crypto from 'node:crypto';
import { cached, getJson, limiter } from './util.js';
import { wikiProfiles, movies } from './wiki.js';

const H = 3600_000;
const UA = { 'User-Agent': 'StarLoop/1.0 (local development app)' };
const lim = limiter(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sparql(q) {
  for (let i = 0; i < 3; i++) {
    const r = await lim(() => fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { ...UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `query=${encodeURIComponent(q)}`,
      signal: AbortSignal.timeout(40000),
    }));
    if (r.ok) return (await r.json()).results.bindings;
    await sleep(Number(r.headers.get('retry-after')) * 1000 || 3000 * (i + 1));
  }
  throw new Error('Wikidata busy, try again shortly');
}

export async function starFacts(star) {
  if (!star?.qid) return { films: [], birth: null, birthplace: null };
  return cached(`facts:${star.qid}`, 12 * H, async () => {
    const [filmRows, bio] = await Promise.all([
      sparql(`SELECT ?film (SAMPLE(?l) AS ?filmLabel) (MIN(?d) AS ?date) (SAMPLE(?a) AS ?article) WHERE {
        ?film wdt:P161 wd:${star.qid}; wdt:P31 wd:Q11424. OPTIONAL { ?film wdt:P577 ?d }
        OPTIONAL { ?film rdfs:label ?l. FILTER(LANG(?l) = "en") }
        OPTIONAL { ?a schema:about ?film; schema:isPartOf <https://en.wikipedia.org/> }
      } GROUP BY ?film`),
      sparql(`SELECT ?b ?placeLabel WHERE { OPTIONAL { wd:${star.qid} wdt:P569 ?b } OPTIONAL { wd:${star.qid} wdt:P19 ?place }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 1`),
    ]);
    const films = filmRows
      .map((b) => ({
        qid: b.film.value.split('/').pop(),
        title: b.filmLabel?.value || b.film.value.split('/').pop(),
        date: b.date?.value?.slice(0, 10) || null,
        wikiTitle: b.article ? decodeURIComponent(b.article.value.split('/wiki/')[1]) : null,
      }))
      .filter((f) => !/^Q\d+$/.test(f.title))
      .sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));
    return {
      films,
      birth: bio[0]?.b?.value?.slice(0, 10) || null,
      birthplace: bio[0]?.placeLabel?.value && !/^Q\d+$/.test(bio[0].placeLabel.value) ? bio[0].placeLabel.value : null,
    };
  });
}

/** Next upcoming film (or the latest release within 60 days), with poster. */
export async function nextRelease(star) {
  return cached(`release2:${star.id}:${new Date().toISOString().slice(0, 10)}`, 6 * H, () => findRelease(star));
}

async function findRelease(star) {
  const { films } = await starFacts(star);
  const today = new Date().toISOString().slice(0, 10);
  const recent = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
  const dated = films.filter((f) => f.date && f.date.length === 10 && !f.date.endsWith('-01-01'));
  const upcoming = dated.filter((f) => f.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  // Films with no date count if Wikipedia itself calls them upcoming. Descriptions come from Wikipedia's
  // page-summary service (the query API refuses cloud servers like Vercel).
  const undated = films.filter((f) => !f.date && f.wikiTitle).slice(0, 8);
  const prof = await filmSummaries([...new Set([...upcoming.slice(0, 2), ...undated].map((f) => f.wikiTitle).filter(Boolean))]);
  const isFilmPage = (f) => { const d = prof[f.wikiTitle]?.description || ''; return /film/i.test(d) && !/born|filmmaker|actor|actress/i.test(d); };
  const announced = undated.filter((f) => /(upcoming[ _]film)/i.test(f.wikiTitle) // e.g. "Spirit (upcoming film)": article not written yet
    || (isFilmPage(f) && /upcoming|unreleased|forthcoming/i.test(`${prof[f.wikiTitle].description} ${prof[f.wikiTitle].extract}`)));
  // Announced projects that have no Wikipedia article yet (e.g. "AA22"): the newest Wikidata entry among them.
  // Entries created since ~2023 (id above Q120,000,000) only, so long-shelved projects don't show up.
  const qnum = (f) => Number(String(f.qid || '').replace(/\D/g, '')) || 0;
  const project = films.filter((f) => !f.date && !f.wikiTitle && qnum(f) > 120_000_000).sort((a, b) => qnum(b) - qnum(a))[0];
  const pick = upcoming[0] || announced[0] || project || dated.filter((f) => f.date >= recent).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!pick) return null;
  let p = pick.wikiTitle ? prof[pick.wikiTitle] : null;
  if (pick.wikiTitle && !p) p = (await filmSummaries([pick.wikiTitle]))[pick.wikiTitle];
  const ok = p && isFilmPage({ wikiTitle: pick.wikiTitle }) ;
  return { ...pick, poster: ok ? p.image || null : null, description: ok ? p.description : '', upcoming: !pick.date || pick.date >= today };
}

/* ---------- Daily quiz (deterministic per star per day; answers stay on the server) ---------- */
const CITIES = ['Chennai', 'Hyderabad', 'Mumbai', 'Bengaluru', 'Kochi', 'Delhi', 'Kolkata', 'Visakhapatnam', 'Mysuru', 'Thiruvananthapuram', 'Madurai', 'Pune', 'Los Angeles', 'New York City', 'London', 'Sydney', 'Toronto', 'Chicago'];

function rng(seed) {
  let h = crypto.createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; };
}
const shuffle = (arr, r) => arr.map((v) => [r(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const pickN = (arr, n, r) => shuffle(arr, r).slice(0, n);

export async function dailyQuiz(star, day = new Date().toISOString().slice(0, 10)) {
  return cached(`quiz:${star.id}:${day}`, 26 * H, async () => {
    const r = rng(`${star.id}|${day}`);
    const facts = await starFacts(star);
    const name = star.name;
    const qs = [];
    const add = (q, correct, wrong) => {
      const opts = shuffle([correct, ...wrong.filter((w) => w !== correct).slice(0, 3)], r);
      if (opts.length >= 3) qs.push({ q, options: opts.map(String), answer: opts.indexOf(correct) });
    };
    if (facts.birth) {
      const y = Number(facts.birth.slice(0, 4));
      add(`In which year was ${name} born?`, y, shuffle([y - 3, y - 1, y + 2, y + 4, y - 5], r));
    }
    if (facts.birthplace) add(`Where was ${name} born?`, facts.birthplace, pickN(CITIES.filter((c) => !facts.birthplace.includes(c)), 3, r));
    const own = facts.films.filter((f) => f.date);
    let industryTitles = [];
    try { industryTitles = (await movies(star.industry)).map((m) => m.title); } catch {}
    const ownTitles = new Set(facts.films.map((f) => f.title));
    const others = industryTitles.filter((t) => !ownTitles.has(t) && !/^Q\d+$/.test(t));
    if (own.length && others.length >= 3) {
      const f = pickN(own, 1, r)[0];
      add(`Which of these films features ${name}?`, f.title, pickN(others, 3, r));
    }
    const yearly = own.filter((f) => f.date < new Date().toISOString().slice(0, 10));
    for (const f of pickN(yearly, 2, r)) {
      const y = Number(f.date.slice(0, 4));
      add(`${name}'s film “${f.title}” released in which year?`, y, shuffle([y - 2, y - 1, y + 1, y + 2], r));
    }
    if (own.length >= 4) {
      const latest = own[0];
      add(`Which is ${name}'s most recent or upcoming film?`, latest.title, pickN(own.slice(2).map((f) => f.title), 3, r));
    }
    return { day, starId: star.id, questions: shuffle(qs, r).slice(0, 5) };
  });
}

/** Birth dates for many stars in one Wikidata query (cached a day). Returns { starId: 'YYYY-MM-DD' }. */
export async function birthdays(stars) {
  const withQid = stars.filter((s) => s.qid);
  if (!withQid.length) return {};
  const key = crypto.createHash('sha1').update(withQid.map((s) => s.qid).sort().join(',')).digest('hex');
  const byQid = await cached(`bdays:${key}`, 24 * H, async () => {
    const rows = await sparql(`SELECT ?s ?b WHERE { VALUES ?s { ${withQid.map((s) => `wd:${s.qid}`).join(' ')} } ?s wdt:P569 ?b }`);
    return Object.fromEntries(rows.map((r) => [r.s.value.split('/').pop(), r.b.value.slice(0, 10)]));
  });
  return Object.fromEntries(withQid.filter((s) => byQid[s.qid]).map((s) => [s.id, byQid[s.qid]]));
}

/** Days until the next birthday (0 = today), using India time. */
export function daysToBirthday(birth, now = Date.now()) {
  const today = new Date(now + 5.5 * 3600_000);
  const y = today.getUTCFullYear();
  const t0 = Date.UTC(y, today.getUTCMonth(), today.getUTCDate());
  const [, m, d] = birth.split('-').map(Number);
  let next = Date.UTC(y, m - 1, d);
  if (next < t0) next = Date.UTC(y + 1, m - 1, d);
  return Math.round((next - t0) / 864e5);
}

/** Instagram + X (Twitter) followers per star, for ordering the star circles on Home.
 *  Source: Wikidata "social media followers" (P8687) — the latest count per platform, told apart by the
 *  account qualifier (P2003 Instagram, P6552/P2002 X). Wikidata rarely has Instagram counts, so
 *  server/social-overrides.json can set up-to-date numbers per star: { "Prabhas": { "instagram": 13000000, "x": 0 } }.
 *  Cached a week. Returns { starId: { instagram, x, total } }. */
const OVERRIDES = (() => { try { return JSON.parse(fs.readFileSync(new URL('./social-overrides.json', import.meta.url), 'utf8')); } catch { return {}; } })();
export async function socialFollowers(stars) {
  const withQid = stars.filter((s) => s.qid);
  const key = crypto.createHash('sha1').update(withQid.map((s) => s.qid).sort().join(',')).digest('hex').slice(0, 16);
  const byQid = withQid.length ? await cached(`social2:${key}`, 7 * 24 * H, async () => {
    const rows = await sparql(`SELECT ?s ?n ?t ?ig ?x WHERE { VALUES ?s { ${withQid.map((s) => `wd:${s.qid}`).join(' ')} }
      ?s p:P8687 ?st. ?st ps:P8687 ?n. OPTIONAL { ?st pq:P585 ?t } OPTIONAL { ?st pq:P2003 ?ig }
      OPTIONAL { ?st pq:P6552 ?x1 } OPTIONAL { ?st pq:P2002 ?x2 } BIND(COALESCE(?x1, ?x2) AS ?x) }`);
    const best = {};
    for (const r of rows) {
      const id = r.s.value.split('/').pop();
      const platform = r.ig ? 'instagram' : r.x ? 'x' : null;
      if (!platform) continue;
      const t = r.t?.value || '';
      const o = (best[id] ||= {});
      if (!o[platform] || t > o[platform].t) o[platform] = { n: Number(r.n.value), t };
    }
    return Object.fromEntries(Object.entries(best).map(([q, o]) => [q, { instagram: o.instagram?.n || 0, x: o.x?.n || 0 }]));
  }) : {};
  const out = {};
  for (const s of stars) {
    const o = { instagram: 0, x: 0, ...(s.qid ? byQid[s.qid] : null), ...(OVERRIDES[s.id] || {}) };
    if (o.instagram || o.x) out[s.id] = { ...o, total: o.instagram + o.x };
  }
  return out;
}

/** Film page descriptions + posters from Wikipedia's page-summary service, cached a day per title. */
async function filmSummaries(titles) {
  const out = {};
  await Promise.all(titles.slice(0, 10).map(async (t) => {
    const s = await cached(`filmsum:${t}`, 24 * H, async () => {
      const j = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t)}`);
      return { title: j.title, description: j.description || '', extract: j.extract || '', image: j.thumbnail?.source || j.originalimage?.source || null };
    }).catch(() => null);
    if (s) out[t] = s;
  }));
  return out;
}

/** Reported worldwide box office (Wikidata P2142) of the star's latest released film, if any. Cached 12h. */
export async function boxOffice(star) {
  if (!star?.qid) return null;
  return cached(`boxoffice:${star.qid}`, 12 * H, async () => {
    const rows = await sparql(`SELECT ?film ?filmLabel ?d ?amount ?unitLabel WHERE {
      ?film wdt:P161 wd:${star.qid}; wdt:P31 wd:Q11424; wdt:P577 ?d; p:P2142 ?st. ?st psv:P2142 [ wikibase:quantityAmount ?amount; wikibase:quantityUnit ?unit ].
      FILTER(?d <= NOW()) SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } ORDER BY DESC(?d) DESC(?amount) LIMIT 1`);
    const r = rows[0];
    if (!r) return null;
    const unit = r.unitLabel?.value || '';
    const cur = /rupee/i.test(unit) ? 'INR' : /dollar/i.test(unit) ? 'USD' : /euro/i.test(unit) ? 'EUR' : /pound/i.test(unit) ? 'GBP' : '';
    return { qid: r.film.value.split('/').pop(), title: r.filmLabel?.value, date: r.d.value.slice(0, 10), amount: Number(r.amount.value), currency: cur };
  });
}
