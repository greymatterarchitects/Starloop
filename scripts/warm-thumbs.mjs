// Asks Wikimedia once for every star photo at the sizes the app shows (120px circles, 250px headers/tiles),
// so the resized copies already exist when a fan opens a star for the first time. Gentle pace; safe to re-run.
//   node scripts/warm-thumbs.mjs
import fs from 'node:fs';
import { sized } from '../src/img.js';

const profiles = JSON.parse(fs.readFileSync(new URL('../server/profiles.json', import.meta.url), 'utf8'));
const images = [...new Set(Object.values(profiles).filter(Boolean).map((p) => p.image).filter(Boolean))];
const urls = images.flatMap((u) => [sized(u, 60), sized(u, 125)]).filter((u, i, a) => u && a.indexOf(u) === i);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'StarLoop/1.0 (thumbnail warm-up)';

console.log(`${images.length} photos, ${urls.length} sizes to warm`);
const codes = {};
let slow = 0;
for (let i = 0; i < urls.length; i++) {
  const t = Date.now();
  let status;
  for (let a = 0; a < 4; a++) {
    try {
      const r = await fetch(urls[i], { headers: { 'User-Agent': UA } });
      await r.arrayBuffer();
      status = r.status;
      if (r.status !== 429) break;
      await sleep(5000 * (a + 1)); // asked to slow down: back off and try again
    } catch (e) { status = e.name; await sleep(2000); }
  }
  codes[status] = (codes[status] || 0) + 1;
  if (Date.now() - t > 1500) slow++;
  if (i % 200 === 0) console.log(`${i}/${urls.length}`, JSON.stringify(codes), `newly created (slow): ${slow}`);
  await sleep(250);
}
console.log('done', JSON.stringify(codes), `newly created (slow): ${slow}`);
