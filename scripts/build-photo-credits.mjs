// Photographer and licence for every star photo in server/profiles.json -> server/photo-credits.json
// { "<wiki>/<file>": [photographer, licence] } or false when the photo is not free to reuse.
// Run again after scripts/build-profiles.mjs:  node scripts/build-photo-credits.mjs
import fs from 'node:fs';
const OUT = 'server/photo-credits.json';
const profiles = JSON.parse(fs.readFileSync('server/profiles.json', 'utf8'));
const out = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const want = { commons: new Set(), en: new Set() };
for (const p of Object.values(profiles)) for (const u of [p?.image, p?.imageOriginal]) {
  const m = String(u || '').match(/wikipedia\/(commons|en)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/);
  if (m) { const f = decodeURIComponent(m[2]); if (!(`${m[1]}/${f}` in out)) want[m[1]].add(f); }
}
const text = (s = '') => String(s).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&quot;/g, "'").replace(/\s+/g, ' ').trim();
for (const wiki of ['en', 'commons']) {
  const files = [...want[wiki]], host = wiki === 'en' ? 'en.wikipedia.org' : 'commons.wikimedia.org';
  for (let i = 0; i < files.length; i += 50) {
    const body = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName|NonFree', titles: files.slice(i, i + 50).map((f) => `File:${f}`).join('|') });
    let r;
    for (let n = 0; n < 6; n++) {
      r = await fetch(`https://${host}/w/api.php`, { method: 'POST', body, headers: { 'User-Agent': 'StarLoop/1.0 (photo credits)' } });
      if (r.ok) break;
      await new Promise((ok) => setTimeout(ok, Math.min(60, Number(r.headers.get('retry-after')) || 10) * 1000));
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const q = (await r.json()).query;
    const back = Object.fromEntries((q.normalized || []).map((n) => [n.to, n.from]));
    for (const p of q.pages) {
      const m = p.imageinfo?.[0]?.extmetadata, key = `${wiki}/${(back[p.title] || p.title).replace(/^File:/, '')}`;
      if (!m) continue; // deleted or moved: no credit known
      out[key] = m.NonFree || /fair use|non-free/i.test(m.LicenseShortName?.value || '') ? false : [text(m.Artist?.value).slice(0, 80) || 'Unknown author', text(m.LicenseShortName?.value)];
    }
    fs.writeFileSync(OUT, JSON.stringify(out));
    await new Promise((ok) => setTimeout(ok, 400));
  }
}
const v = Object.values(out);
console.log(`${v.length} photos, ${v.filter((x) => x === false).length} not free to reuse, licences:`, Object.entries(v.filter(Boolean).reduce((a, [, l]) => ({ ...a, [l]: (a[l] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} ${n}`).join(', '));
const none = [...want.en, ...want.commons].filter((f) => !(`en/${f}` in out) && !(`commons/${f}` in out));
console.log('without a result:', none.length, none.slice(0, 10));
