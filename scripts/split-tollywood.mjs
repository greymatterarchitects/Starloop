// Keeps Tollywood for Telugu stars: anyone in the Tollywood roster with more Hindi films than Telugu films
// (per Wikidata cast lists) is removed from it. Run: node scripts/split-tollywood.mjs
import fs from 'node:fs';
import { INDUSTRIES } from '../server/industries.js';

const FILE = new URL('../server/rosters.json', import.meta.url);
const rosters = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const UA = 'StarLoop/1.0 (roster builder)';
const TELUGU = 'Q8097', HINDI = 'Q1568';

async function sparql(q) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query: q }) });
    if (r.ok) return (await r.json()).results.bindings;
    await new Promise((res) => setTimeout(res, 4000 * (a + 1)));
  }
  throw new Error('Wikidata failed');
}

const curated = new Set(INDUSTRIES.tollywood.stars.map((s) => s[1]));
const titles = (rosters.tollywood || []).map((r) => r[1]).filter((t) => !curated.has(t));
const counts = {};
for (let i = 0; i < titles.length; i += 60) {
  const group = titles.slice(i, i + 60);
  const values = group.map((t) => `<https://en.wikipedia.org/wiki/${encodeURI(t).replace(/'/g, '%27')}>`).join(' ');
  const rows = await sparql(`SELECT ?article ?lang (COUNT(DISTINCT ?film) AS ?n) WHERE {
    VALUES ?article { ${values} } ?article schema:about ?p.
    ?film wdt:P161 ?p; wdt:P364 ?lang. VALUES ?lang { wd:${TELUGU} wd:${HINDI} }
  } GROUP BY ?article ?lang`);
  for (const r of rows) {
    const t = decodeURIComponent(r.article.value.split('/wiki/')[1]);
    (counts[t] ||= { te: 0, hi: 0 })[r.lang.value.endsWith(TELUGU) ? 'te' : 'hi'] = Number(r.n.value);
  }
  process.stdout.write('.');
}
const removed = titles.filter((t) => (counts[t]?.hi || 0) > (counts[t]?.te || 0));
rosters.tollywood = rosters.tollywood.filter((r) => !removed.includes(r[1]));
fs.writeFileSync(FILE, JSON.stringify(rosters));
console.log(`\nremoved ${removed.length}:`, removed.map((t) => `${t.replace(/_/g, ' ')} (te ${counts[t]?.te || 0}, hi ${counts[t]?.hi || 0})`).join(', '));
console.log('tollywood now', rosters.tollywood.length);
