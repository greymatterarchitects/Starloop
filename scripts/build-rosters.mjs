// Builds server/rosters.json: up to 500 actors/actresses per industry from Wikidata.
// Ranked by films acted in (for that film language) and how widely known they are (Wikipedia language editions).
// Run: node scripts/build-rosters.mjs   (re-run any time to refresh the lists)
import fs from 'node:fs';
import { INDUSTRIES } from '../server/industries.js';

const UA = 'StarLoop/1.0 (roster builder)';
const MAX = 500;

async function sparql(q) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ query: q }),
    });
    if (r.ok) return (await r.json()).results.bindings;
    console.warn(`  SPARQL ${r.status}, retrying…`);
    await new Promise((res) => setTimeout(res, 5000 * (attempt + 1)));
  }
  throw new Error('Wikidata query failed');
}

function query(ind) {
  // Hollywood has too many films to scan; use well-known American film actors born after 1940 instead.
  if (ind.wdCountry) return `SELECT ?p ?article (0 AS ?films) (SAMPLE(?links) AS ?sl) WHERE {
    ?p wdt:P106 wd:Q10800557; wdt:P27 wd:${ind.wdCountry}; wdt:P569 ?born; wikibase:sitelinks ?links.
    FILTER(?links >= 35 && ?born >= "1940-01-01"^^xsd:dateTime)
    ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>.
  } GROUP BY ?p ?article ORDER BY DESC(SAMPLE(?links)) LIMIT 1500`;
  const filmFilter = ind.wdCountry
    ? `?film wdt:P31 wd:Q11424; wdt:P495 wd:${ind.wdCountry}; wdt:P577 ?date. FILTER(?date >= '2005-01-01'^^xsd:dateTime)`
    : `?film wdt:P364 wd:${ind.wdLang}.`;
  return `SELECT ?p ?article (COUNT(DISTINCT ?film) AS ?films) (SAMPLE(?links) AS ?sl) WHERE {
    ${ind.wdCountry ? "" : "?film wdt:P31/wdt:P279* wd:Q11424."}
    ${filmFilter}
    ?film wdt:P161 ?p.
    ?p wdt:P31 wd:Q5; wikibase:sitelinks ?links.
    ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>.
  } GROUP BY ?p ?article HAVING (COUNT(DISTINCT ?film) >= 3) ORDER BY DESC(?films) LIMIT 2500`;
}

const out = fs.existsSync(new URL("../server/rosters.json", import.meta.url)) ? JSON.parse(fs.readFileSync(new URL("../server/rosters.json", import.meta.url))) : {};
for (const [id, ind] of Object.entries(INDUSTRIES)) {
  process.stdout.write(`${ind.label}… `);
  if (out[id]?.length && !process.argv.includes("--all")) { console.log("kept existing"); continue; }
  let rows;
  try { rows = await sparql(query(ind)); } catch (e) { console.log("FAILED", e.message); continue; }
  const ranked = rows.map((r) => ({
    title: decodeURIComponent(r.article.value.split('/wiki/')[1]),
    films: Number(r.films.value), links: Number(r.sl.value),
  })).map((x) => ({ ...x, score: Math.log2(1 + x.films) * 2 + Math.log2(1 + x.links) * 3 }))
    .sort((a, b) => b.score - a.score);
  out[id] = ranked.slice(0, MAX * 2).map((x) => x.title);
  console.log(`${rows.length} found, kept ${out[id].length}`);
  fs.writeFileSync(new URL("../server/rosters.json", import.meta.url), JSON.stringify(out));
}
fs.writeFileSync(new URL('../server/rosters.json', import.meta.url), JSON.stringify(out));
console.log('wrote server/rosters.json');
