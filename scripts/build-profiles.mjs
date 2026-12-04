// Builds server/profiles.json: Wikipedia photo, description, short bio, Wikidata id and regional-language
// title for every star in every roster. The live site reads this file instead of asking Wikipedia while a
// visitor waits (Wikipedia rate-limits cloud servers like Vercel). Re-run after changing the rosters:
//   node scripts/build-profiles.mjs
import fs from 'node:fs';
import { INDUSTRIES } from '../server/industries.js';

const OUT = new URL('../server/profiles.json', import.meta.url);
const UA = 'StarLoop/1.0 (profile builder)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanImg = (u) => (u ? u.replace(/^http:/, 'https:') : null);

async function getJson(url) {
  for (let a = 0; a < 6; a++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (r.ok) return r.json();
    const wait = (Number(r.headers.get('retry-after')) || 0) * 1000 || 3000 * (a + 1);
    process.stdout.write(`[${r.status}, waiting ${Math.round(wait / 1000)}s]`);
    await sleep(wait);
  }
  throw new Error('Wikipedia kept refusing');
}

const out = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
let fetched = 0;
for (const [id, ind] of Object.entries(INDUSTRIES)) {
  const titles = [...new Set(ind.roster.map((r) => r[1]))].filter((t) => !out[`${ind.lang}|${t}`]);
  process.stdout.write(`\n${ind.label}: ${titles.length} to fetch `);
  for (let i = 0; i < titles.length; i += 20) {
    const group = titles.slice(i, i + 20);
    const params = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', redirects: '1',
      prop: 'pageimages|description|extracts|langlinks|pageprops', ppprop: 'wikibase_item',
      piprop: 'thumbnail|original', pithumbsize: '720', pilicense: 'any',
      exintro: '1', explaintext: '1', exsentences: '2', exlimit: 'max', lllimit: 'max', lllang: ind.lang,
      titles: group.join('|'),
    });
    const j = await getJson(`https://en.wikipedia.org/w/api.php?${params}`);
    const q = j.query || {};
    const norm = Object.fromEntries((q.normalized || []).map((n) => [n.from, n.to]));
    const redir = Object.fromEntries((q.redirects || []).map((n) => [n.from, n.to]));
    const pages = Object.fromEntries((q.pages || []).map((p) => [p.title, p]));
    for (const t of group) {
      let k = norm[t] || t.replace(/_/g, ' ');
      k = redir[k] || k;
      const p = pages[k];
      // Missing pages are recorded as null so they are not fetched again.
      out[`${ind.lang}|${t}`] = !p || p.missing ? null : {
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
    fetched += group.length;
    process.stdout.write('.');
    if (fetched % 200 === 0) fs.writeFileSync(OUT, JSON.stringify(out)); // save progress
    await sleep(1200); // be gentle with Wikipedia
  }
}
fs.writeFileSync(OUT, JSON.stringify(out));
const n = Object.values(out).filter(Boolean).length;
console.log(`\nwrote server/profiles.json: ${n} profiles (${Object.keys(out).length - n} titles have no page)`);
