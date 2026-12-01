// Cleans server/rosters.json: keeps only people Wikipedia describes as an actor/actress,
// puts anyone listed in two industries only where they rank higher, and caps each list at 500.
// Run after build-rosters.mjs: node scripts/clean-rosters.mjs
import fs from 'node:fs';
import { INDUSTRIES } from '../server/industries.js';

const FILE = new URL('../server/rosters.json', import.meta.url);
const UA = 'StarLoop/1.0 (roster builder)';
const MAX = 500;
const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));

async function describe(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 50) {
    const group = titles.slice(i, i + 50);
    const u = `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'description', titles: group.join('|') })}`;
    let j;
    for (let a = 0; a < 6; a++) {
      const r = await fetch(u, { headers: { 'User-Agent': UA } });
      const txt = await r.text();
      try { j = JSON.parse(txt); break; } catch { await new Promise((res) => setTimeout(res, 4000 * (a + 1))); }
    }
    if (!j) throw new Error('Wikipedia kept refusing');
    await new Promise((res) => setTimeout(res, 400));
    const q = j.query || {};
    const norm = Object.fromEntries((q.normalized || []).map((n) => [n.from, n.to]));
    const red = Object.fromEntries((q.redirects || []).map((n) => [n.from, n.to]));
    const pages = Object.fromEntries((q.pages || []).map((p) => [p.title, p]));
    for (const t of group) { let k = norm[t] || t.replace(/_/g, ' '); k = red[k] || k; const p = pages[k]; if (p && !p.missing) out[t] = { title: p.title, d: p.description || '' }; }
  }
  return out;
}

const all = [...new Set(Object.values(raw).flat())];
console.log(`checking ${all.length} people…`);
const info = await describe(all);
const actor = (t) => /\bact(or|ress)\b/i.test(info[t]?.d || '');

// Curated headliners keep their industry.
const curated = new Map();
for (const [id, ind] of Object.entries(INDUSTRIES)) for (const s of ind.stars) curated.set(s[1].replace(/ /g, '_'), id);

const best = new Map(); // canonical title -> { id, rank }
for (const [id, list] of Object.entries(raw)) {
  list.filter(actor).forEach((t, rank) => {
    const c = info[t].title.replace(/ /g, '_');
    const cur = best.get(c);
    if (!cur || rank < cur.rank) best.set(c, { id, rank });
  });
}
const out = {};
for (const [id, list] of Object.entries(raw)) {
  const seen = new Set();
  out[id] = list.filter(actor).map((t) => info[t].title.replace(/ /g, '_'))
    .filter((c) => !seen.has(c) && seen.add(c))
    .filter((c) => (curated.get(c) || best.get(c).id) === id)
    .slice(0, MAX)
    .map((c) => [c.replace(/_\(.*\)$/, '').replace(/_/g, ' '), c]);
  console.log(id, out[id].length, out[id].slice(0, 5).map((x) => x[0]).join(', '));
}
fs.writeFileSync(FILE, JSON.stringify(out));
