// Search-engine friendly pages: /star/:id, /film/:qid, /fan/:id and /leaders get their own title,
// description, Open Graph preview and readable content inside the HTML (the app then takes over).
// Also /sitemap.xml and /robots.txt.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureFresh } from './fans.js';
import { seoClub, seoFan, seoFilm, seoLists } from './extras.js';
import { allStars, findStar, industryStars } from './wiki.js';
import { news } from './news.js';
import { within } from './util.js';
import { INDUSTRY_IDS } from './industries.js';

export const seoRouter = express.Router();
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.html');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const origin = (req) => (process.env.STARLOOP_SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

let tpl = { at: 0, html: null };
async function template(req) {
  if (tpl.html && Date.now() - tpl.at < 10 * 60_000) return tpl.html;
  let html = null;
  if (fs.existsSync(DIST)) html = fs.readFileSync(DIST, 'utf8');
  else html = await fetch(`${req.protocol}://${req.get('host')}/index.html`, { signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  if (html && html.includes('<div id="root">')) tpl = { at: Date.now(), html };
  return tpl.html;
}

async function page(req, res, d) {
  const html = await template(req);
  // Without the app shell we can't render; send the visitor through Home, which forwards them.
  if (!html) return res.redirect(302, `/?go=${encodeURIComponent(req.originalUrl)}`);
  const url = `${origin(req)}${req.originalUrl.split('?')[0]}`;
  const img = d.image ? (d.image.startsWith('http') ? d.image : `${origin(req)}${d.image}`) : `${origin(req)}/icon-512.png`;
  const head = `<title>${esc(d.title)}</title>
    <meta name="description" content="${esc(d.desc)}" />
    <link rel="canonical" href="${esc(url)}" />
    <meta property="og:type" content="${d.ogType || 'website'}" /><meta property="og:site_name" content="StarLoop" />
    <meta property="og:title" content="${esc(d.title)}" /><meta property="og:description" content="${esc(d.desc)}" />
    <meta property="og:url" content="${esc(url)}" /><meta property="og:image" content="${esc(img)}" />
    <meta name="twitter:card" content="summary_large_image" />
    ${d.noindex ? '<meta name="robots" content="noindex" />' : ''}
    ${d.ld ? `<script type="application/ld+json">${JSON.stringify(d.ld).replace(/</g, '\\u003c')}</script>` : ''}`;
  const out = html.replace(/<title>[\s\S]*?<\/title>/, head).replace('<div id="root"></div>', `<div id="root"><main class="seo-shell">${d.body}</main></div>`);
  res.status(d.status || 200).set('Cache-Control', `public, max-age=0, s-maxage=${d.cache || 300}, stale-while-revalidate=86400`).type('html').send(out);
}
// Unknown pages: still open the app (it shows its own message), but tell search engines to skip them.
const generic = (req, res, status = 200) => page(req, res, { noindex: true, status, title: 'StarLoop – Stars · Movies · Fan Clubs', desc: 'Live star rankings, fan clubs, Star vs Star battles and release countdowns.', body: '<h1>StarLoop</h1>', cache: 120 });
const list = (items) => (items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');

seoRouter.get('/star/:id', async (req, res, next) => {
  try {
    await ensureFresh().catch(() => {});
    const s = await within(findStar(req.params.id).catch(() => null), 5000, null);
    if (!s) return generic(req, res);
    const club = seoClub(s.id);
    const items = await within(news(s.newsQuery, 8, [s.fullName, s.name]).catch(() => []), 3000, []);
    const desc = `${s.name} fan club on StarLoop: live news, fan posts, Top Fans and release countdowns. ${s.description || ''}`.trim().slice(0, 300);
    await page(req, res, {
      title: `${s.name} – Fan Club, News & Top Fans | StarLoop`, desc, image: s.image, ogType: 'profile',
      ld: { '@context': 'https://schema.org', '@type': 'Person', name: s.fullName || s.name, description: s.description, image: s.image },
      body: `<h1>${esc(s.name)} fan club</h1><p>${esc(s.bio || s.description || '')}</p>
        <p>${club.members} fans in the club.</p>
        ${club.topFans.length ? `<h2>Top fans</h2>${list(club.topFans.map((f) => `${esc(f.name)} · ${f.points} points`))}` : ''}
        ${items.length ? `<h2>Latest ${esc(s.name)} news</h2>${list(items.map((n) => esc(n.title)))}` : ''}
        ${club.posts.length ? `<h2>From the fans</h2>${list(club.posts.map((p) => `${esc(p.by)}: ${esc(p.text)}`))}` : ''}`,
    });
  } catch (e) { next(e); }
});

seoRouter.get('/film/:qid', async (req, res, next) => {
  try {
    await ensureFresh().catch(() => {});
    const c = seoFilm(req.params.qid);
    if (!c) return generic(req, res);
    const fans = Object.values(c.fans);
    const ratings = fans.map((f) => f.rating).filter(Boolean);
    const avg = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null;
    const reviews = fans.filter((f) => f.review).slice(-10);
    await page(req, res, {
      title: `${c.title}${c.date ? ` (${c.date.slice(0, 4)})` : ''} – Release Date, Fan Reviews & Ratings | StarLoop`,
      desc: `${c.title}${c.starName ? ` starring ${c.starName}` : ''}${c.date ? `, releasing ${c.date}` : ''}. ${avg ? `Rated ${avg}/5 by ${ratings.length} fans.` : ''} ${fans.filter((f) => f.status === 'going').length} fans going on StarLoop.`.trim(),
      image: c.poster || c.starImage, ogType: 'video.movie', cache: 600,
      ld: { '@context': 'https://schema.org', '@type': 'Movie', name: c.title, datePublished: c.date || undefined, image: c.poster || undefined,
        actor: c.starName ? { '@type': 'Person', name: c.starName } : undefined,
        aggregateRating: avg ? { '@type': 'AggregateRating', ratingValue: avg, ratingCount: ratings.length, bestRating: 5, worstRating: 1 } : undefined },
      body: `<h1>${esc(c.title)}</h1><p>${esc(c.description || '')}</p>${c.date ? `<p>Release date: ${esc(c.date)}</p>` : ''}
        ${avg ? `<p>Fan rating: ${avg}/5 from ${ratings.length} fans</p>` : ''}
        ${reviews.length ? `<h2>Fan reviews</h2>${list(reviews.map((r) => `${r.rating}/5 – ${esc(r.review)}`))}` : ''}`,
    });
  } catch (e) { next(e); }
});

seoRouter.get('/fan/:id', async (req, res, next) => {
  try {
    await ensureFresh().catch(() => {});
    const f = seoFan(req.params.id);
    if (!f) return generic(req, res, 404);
    await page(req, res, {
      title: `${f.name} (@${f.handle}) – Level ${f.level} fan | StarLoop`,
      desc: `${f.name} is a level ${f.level} fan on StarLoop with ${f.points} fan points${f.clubs[0] ? `, #${f.clubs[0].rank} in ${f.clubs[0].starName}’s club` : ''}. ${f.bio || ''}`.trim().slice(0, 300),
      image: f.avatar || null, ogType: 'profile', cache: 120,
      ld: { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name: f.name, alternateName: `@${f.handle}`, description: f.bio || undefined } },
      body: `<h1>${esc(f.name)} <small>@${esc(f.handle)}</small></h1><p>${esc(f.bio || '')}</p><p>Level ${f.level} · ${f.points} fan points</p>
        ${f.clubs.length ? `<h2>Fan clubs</h2>${list(f.clubs.map((c) => `#${c.rank} fan of ${esc(c.starName)}`))}` : ''}`,
    });
  } catch (e) { next(e); }
});

seoRouter.get('/leaders', (req, res, next) => page(req, res, {
  title: 'Top Fans, Club Wars & City Rankings | StarLoop',
  desc: 'Who are the biggest film fans? Live leaderboards of top fans, club vs club wars, cities, colleges and squads on StarLoop.',
  body: '<h1>StarLoop leaderboards</h1><p>Top fans, weekly club wars, city and college rankings and squads.</p>', cache: 120,
}).catch(next));

seoRouter.get('/robots.txt', (req, res) => {
  res.type('text').set('Cache-Control', 'public, max-age=86400').send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /messages\nDisallow: /reset\nSitemap: ${origin(req)}/sitemap.xml\n`);
});

seoRouter.get('/sitemap.xml', async (req, res) => {
  await ensureFresh().catch(() => {});
  const o = origin(req);
  const lists = await within(Promise.all(INDUSTRY_IDS.map((id) => industryStars(id, 'global').catch(() => []))), 8000, null)
    || [await within(allStars('global').catch(() => []), 4000, [])];
  const stars = [...new Set(lists.flat().map((s) => s.id))];
  const { fans, films } = seoLists();
  const urls = ['/', '/leaders', '/clubs', ...stars.map((id) => `/star/${encodeURIComponent(id)}`), ...films.map((q) => `/film/${q}`), ...fans.map((id) => `/fan/${id}`)];
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600, s-maxage=21600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${esc(o + u)}</loc></url>`).join('\n')}\n</urlset>`);
});
