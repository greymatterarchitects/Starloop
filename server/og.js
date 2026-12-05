// Share links with rich previews (WhatsApp, Instagram DMs, X, iMessage).
//   /s/:kind/:id        → tiny HTML page with Open Graph tags, then redirects into the app
//   /api/og/:kind/:id.png → 1200×630 preview image rendered with sharp
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { findStar } from './wiki.js';

export const ogRouter = express.Router();
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGO = [path.join(ROOT, 'public', 'logo.png'), path.join(ROOT, 'dist', 'logo.png')].find((p) => fs.existsSync(p));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s, n = 80) => String(s ?? '').slice(0, n);

/** What a share link points at. Unknown kinds fall back to the home page. */
async function describe(kind, id, q) {
  const star = ['star', 'fan', 'battle', 'city', 'birthday', 'fdfs'].includes(kind) && id ? await findStar(id).catch(() => null) : null;
  const name = star?.name || 'StarLoop';
  const base = { image: star?.image || null, path: star ? `/star/${encodeURIComponent(star.id)}` : '/' };
  switch (kind) {
    case 'fan': return { ...base, title: `I'm ${name}'s #${clean(q.rank, 6) || '1'} fan on StarLoop`, desc: `Join ${name}'s fan club and climb the Top Fans board.` };
    case 'battle': return { ...base, path: '/', title: `Vote now: ${name} vs ${clean(q.vs) || 'rival'}`, desc: 'Star vs Star battle on StarLoop. One vote per fan, top fans count double.' };
    case 'city': return { ...base, title: `${clean(q.city) || 'My city'} is backing ${name}`, desc: `Which city loves ${name} most? Add your city's vote on StarLoop.` };
    case 'birthday': return { ...base, title: `Wish ${name} a happy birthday`, desc: `Join the fan wish wall for ${name} on StarLoop.` };
    case 'fdfs': return { ...base, title: `Going FDFS for ${clean(q.film) || name}`, desc: `Count down to release day with ${name}'s fans on StarLoop.` };
    case 'invite': return { title: `${clean(q.by) || 'A friend'} invited you to StarLoop`, desc: 'Live star rankings, fan clubs and Star vs Star battles.', image: null, path: `/?ref=${encodeURIComponent(clean(id, 20))}` };
    case 'trending': { const ind = /^[a-z]{3,12}$/.test(id) ? id : 'all'; const label = ind === 'all' ? 'film' : ind[0].toUpperCase() + ind.slice(1);
      return { image: null, path: `/trending?industry=${ind}`, title: `Top trending ${label} stars today`, desc: 'Live star rankings from real readership, updated every day on StarLoop.' }; }
    case 'star': return { ...base, title: `${name} fan club on StarLoop`, desc: star?.description || 'Live news, fan posts and Top Fans.' };
    default: return { title: 'StarLoop', desc: 'Live star rankings, fan clubs and Star vs Star battles.', image: null, path: '/' };
  }
}

ogRouter.get('/s/:kind/:id', async (req, res) => {
  const { kind } = req.params, id = req.params.id === '_' ? '' : req.params.id;
  const d = await describe(kind, id, req.query);
  // Keep the sharer's id (?sb=) so they earn Stars when this visitor lands in the app.
  if (/^[a-f0-9]{16}$/.test(String(req.query.sb || ''))) d.path += `${d.path.includes('?') ? '&' : '?'}sb=${req.query.sb}`;
  const origin = `${req.protocol}://${req.get('host')}`;
  const qs = new URLSearchParams(Object.entries(req.query).map(([k, v]) => [k, clean(v)])).toString();
  const img = `${origin}/api/og/${encodeURIComponent(kind)}/${encodeURIComponent(id || '_')}.png${qs ? `?${qs}` : ''}`;
  res.set('Cache-Control', 'public, max-age=300, s-maxage=3600').type('html').send(`<!doctype html><html><head><meta charset="utf-8">
<title>${esc(d.title)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="StarLoop">
<meta property="og:title" content="${esc(d.title)}"><meta property="og:description" content="${esc(d.desc)}">
<meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(d.path)}">
</head><body><script>location.replace(${JSON.stringify(d.path)})</script><a href="${esc(d.path)}">Open StarLoop</a></body></html>`);
});

const imgCache = new Map();
async function fetchImage(url) {
  if (!url) return null;
  if (imgCache.has(url)) return imgCache.get(url);
  const p = fetch(url, { headers: { 'User-Agent': 'StarLoop/1.0 (share previews)' }, signal: AbortSignal.timeout(6000) })
    .then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? Buffer.from(b) : null)).catch(() => null);
  imgCache.set(url, p);
  if (imgCache.size > 200) imgCache.delete(imgCache.keys().next().value);
  return p;
}

function wrap(text, max) {
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) { if ((line + ' ' + w).trim().length > max && line) { lines.push(line); line = w; } else line = (line + ' ' + w).trim(); }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

ogRouter.get('/api/og/:kind/:id.png', async (req, res) => {
  try {
    const d = await describe(req.params.kind, req.params.id === '_' ? '' : req.params.id, req.query);
    const W = 1200, H = 630;
    const lines = wrap(d.title, 22);
    const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef0ff"/><stop offset=".5" stop-color="#f8eefe"/><stop offset="1" stop-color="#ffeef3"/></linearGradient>
      <linearGradient id="r" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7c9dff"/><stop offset=".45" stop-color="#d08bff"/><stop offset=".72" stop-color="#ff8ec7"/><stop offset="1" stop-color="#ffb07f"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#g)"/>
      <circle cx="930" cy="315" r="236" fill="url(#r)"/>
      ${lines.map((l, i) => `<text x="70" y="${250 + i * 74}" font-family="Fredoka, Poppins, Arial, sans-serif" font-weight="700" font-size="64" fill="#111">${esc(l)}</text>`).join('')}
      <text x="70" y="${250 + lines.length * 74 + 16}" font-family="Arial, sans-serif" font-size="28" fill="#5b4d6b">${esc(wrap(d.desc, 46)[0])}</text>
    </svg>`);
    const layers = [];
    const photo = await fetchImage(d.image);
    if (photo) {
      const mask = Buffer.from('<svg width="440" height="440"><circle cx="220" cy="220" r="220"/></svg>');
      const round = await sharp(photo).resize(440, 440, { fit: 'cover', position: 'attention' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer().catch(() => null);
      if (round) layers.push({ input: round, left: 710, top: 95 });
    }
    if (LOGO) layers.push({ input: await sharp(LOGO).resize({ height: 64 }).toBuffer(), left: 70, top: 70 });
    const png = await sharp(bg).composite(layers).flatten({ background: '#f6eefb' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400').type('jpeg').send(png);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
