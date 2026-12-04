/* Shareable fan cards drawn on the fan's own device (no server cost):
   certificate, fan ID with QR, top-% card, level-up card, countdown poster and printable QR posters. */
import { drawCard, shareLink } from './share.js';

const GRAD = ['#7c9dff', '#c58bff', '#ff8ec7', '#ffb07f'];
const loadImg = (src) => new Promise((resolve) => {
  if (!src) return resolve(null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});
const grad = (ctx, x0, y0, x1, y1) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); GRAD.forEach((c, i) => g.addColorStop(i / 3, c)); return g; };
const fonts = () => Promise.all(['700 80px Fredoka', '600 40px Fredoka', 'italic 800 60px "Playfair Display"'].map((f) => document.fonts?.load?.(f).catch(() => {})));
const toBlob = (c) => new Promise((r) => c.toBlob(r, 'image/png'));
function circle(ctx, img, cx, cy, r, ring = 10) {
  ctx.fillStyle = grad(ctx, cx - r, cy, cx + r, cy);
  ctx.beginPath(); ctx.arc(cx, cy, r + ring, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  if (img) { const k = Math.max((2 * r) / img.width, (2 * r) / img.height); ctx.drawImage(img, cx - (img.width * k) / 2, cy - r - Math.max(0, (img.height * k - 2 * r) * 0.15), img.width * k, img.height * k); }
  else { ctx.fillStyle = '#efe6ff'; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r); }
  ctx.restore();
}
function initials(ctx, name, cx, cy, r) {
  const t = String(name || '?').split(/s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = grad(ctx, cx - r, cy - r, cx + r, cy + r); ctx.font = `700 ${Math.round(r * 0.8)}px Fredoka, sans-serif`; ctx.fillText(t, cx, cy + r * 0.04); ctx.restore();
}
function softBg(ctx, W, H) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#eef0ff'); bg.addColorStop(0.5, '#f8eefe'); bg.addColorStop(1, '#ffeef3');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  [[0.15, 0.15, '#c9d4ff'], [0.9, 0.3, '#f6c9ff'], [0.2, 0.9, '#ffd3e4'], [0.85, 0.85, '#ffe0cc']].forEach(([x, y, col]) => {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, W * 0.45);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });
}
export async function qrDataUrl(text, size = 360) {
  const QR = await import('qrcode');
  return QR.toDataURL(text, { margin: 1, width: size, color: { dark: '#1c1233', light: '#ffffff' }, errorCorrectionLevel: 'M' });
}
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** #3 "Fan since" certificate with member number. */
export async function certificateCard(s) {
  const W = 1350, H = 1080, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = c.getContext('2d');
  await fonts();
  const [logo, av, star] = await Promise.all([loadImg('/logo.png'), loadImg(s.avatar), loadImg(s.clubs?.[0]?.starImage)]);
  softBg(ctx, W, H);
  ctx.lineWidth = 14; ctx.strokeStyle = grad(ctx, 0, 0, W, H); ctx.beginPath(); ctx.roundRect(40, 40, W - 80, H - 80, 40); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(124,90,200,.35)'; ctx.beginPath(); ctx.roundRect(70, 70, W - 140, H - 140, 28); ctx.stroke();
  if (logo) { const h = 70, w = (logo.width / logo.height) * h; ctx.drawImage(logo, (W - w) / 2, 110, w, h); }
  ctx.textAlign = 'center'; ctx.fillStyle = '#6a5b7a'; ctx.font = '600 30px Fredoka, sans-serif';
  ctx.fillText('CERTIFICATE OF FANDOM', W / 2, 240);
  ctx.fillStyle = '#1c1233'; ctx.font = 'italic 800 84px "Playfair Display", serif';
  ctx.fillText(s.name, W / 2, 360);
  ctx.fillStyle = '#4c3f66'; ctx.font = '500 34px Fredoka, sans-serif';
  ctx.fillText(`has been a proud StarLoop fan since ${fmtDate(s.createdAt)}`, W / 2, 430);
  if (s.clubs?.[0]) ctx.fillText(`#${s.clubs[0].rank} fan of ${s.clubs[0].starName} · Level ${s.level}`, W / 2, 480);
  circle(ctx, av, W / 2 - 150, 680, 110); if (!av) initials(ctx, s.name, W / 2 - 150, 680, 110); circle(ctx, star, W / 2 + 150, 680, 110);
  ctx.fillStyle = grad(ctx, W / 2 - 40, 0, W / 2 + 40, 0); ctx.font = '700 70px Fredoka, sans-serif'; ctx.fillText('♥', W / 2, 705);
  ctx.fillStyle = grad(ctx, 300, 0, W - 300, 0); ctx.font = '700 48px Fredoka, sans-serif';
  ctx.fillText(`Fan No. ${String(s.memberNo).padStart(6, '0')}`, W / 2, 900);
  ctx.fillStyle = '#6a5b7a'; ctx.font = '500 26px Fredoka, sans-serif'; ctx.fillText('starloop · verified fan record', W / 2, 950);
  return toBlob(c);
}

/** #4 Fan ID card: photo, club, rank, level and a QR code to the fan's profile. */
export async function idCard(s) {
  const W = 1080, H = 1350, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = c.getContext('2d');
  await fonts();
  const url = `${location.origin}/fan/${s.id}`;
  const [logo, av, qr] = await Promise.all([loadImg('/logo.png'), loadImg(s.avatar || s.clubs?.[0]?.starImage), qrDataUrl(url).then(loadImg)]);
  softBg(ctx, W, H);
  ctx.save(); ctx.shadowColor = 'rgba(80,40,140,.25)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(90, 150, W - 180, H - 300, 60); ctx.fill(); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.roundRect(90, 150, W - 180, 300, [60, 60, 0, 0]); ctx.clip(); ctx.fillStyle = grad(ctx, 90, 150, W - 90, 450); ctx.fillRect(90, 150, W - 180, 300); ctx.restore();
  if (logo) { const h = 56, w = (logo.width / logo.height) * h; ctx.save(); ctx.filter = 'brightness(0) invert(1)'; ctx.drawImage(logo, 140, 190, w, h); ctx.restore(); }
  ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.font = '700 32px Fredoka, sans-serif'; ctx.fillText('FAN ID', W - 140, 232);
  circle(ctx, av, W / 2, 450, 150, 12);
  if (!av) initials(ctx, s.name, W / 2, 450, 150);
  ctx.textAlign = 'center'; ctx.fillStyle = '#1c1233'; ctx.font = '700 64px Fredoka, sans-serif'; ctx.fillText(s.name, W / 2, 690);
  ctx.fillStyle = '#7b4fd0'; ctx.font = '600 34px Fredoka, sans-serif'; ctx.fillText(s.style?.title || `@${s.handle}`, W / 2, 740);
  const rows = [['Level', String(s.level)], ['Club', s.clubs?.[0]?.starName || '—'], ['Rank', s.clubs?.[0] ? `#${s.clubs[0].rank}` : '—'], ['Fan No.', String(s.memberNo).padStart(6, '0')]];
  rows.forEach(([k, v], i) => {
    const x = 150 + (i % 2) * 300, y = 820 + Math.floor(i / 2) * 120;
    ctx.textAlign = 'left'; ctx.fillStyle = '#8a7c9c'; ctx.font = '500 26px Fredoka, sans-serif'; ctx.fillText(k.toUpperCase(), x, y);
    ctx.fillStyle = '#1c1233'; ctx.font = '700 38px Fredoka, sans-serif'; ctx.fillText(v.length > 14 ? `${v.slice(0, 13)}…` : v, x, y + 46);
  });
  if (qr) ctx.drawImage(qr, W - 150 - 220, 800, 220, 220);
  ctx.textAlign = 'center'; ctx.fillStyle = '#8a7c9c'; ctx.font = '500 24px Fredoka, sans-serif'; ctx.fillText('Scan to see my fan profile', W - 260, 1048);
  if (s.superfan) { ctx.fillStyle = grad(ctx, 0, 0, W, 0); ctx.font = '700 30px Fredoka, sans-serif'; ctx.fillText('✓ VERIFIED SUPERFAN', W / 2, 1150); }
  return toBlob(c);
}

/** #12 Top x% fan card. */
export const topPctCard = (s, club) => drawCard({
  eyebrow: `${club.starName} fan club`, image: club.starImage, big: `TOP ${club.pct}%`,
  title: `${s.name} is in the top ${club.pct}% of ${club.starName} fans`, sub: `#${club.rank} of ${club.of} fans on StarLoop`, footer: 'Beat me on StarLoop',
});
/** #7 Level-up card. */
export const levelCard = (s) => drawCard({
  eyebrow: 'Level up!', image: s.avatar || s.clubs?.[0]?.starImage, big: `LV ${s.level}`,
  title: `${s.name} just reached fan level ${s.level}`, sub: s.style?.title ? `Title: ${s.style.title}` : `${s.points} fan points`, footer: 'Level up with me on StarLoop',
});
/** #10 Countdown poster with the fan's name. */
export const countdownCard = (name, film, star, days) => drawCard({
  eyebrow: `${star.name} · ${film.title}`, image: film.poster || star.image, big: days <= 0 ? 'TODAY' : `${days} ${days === 1 ? 'DAY' : 'DAYS'}`,
  title: `${name || 'I'} ${days <= 0 ? 'is watching' : 'is counting down to'} ${film.title}`, sub: film.date ? `Release: ${fmtDate(film.date)}` : 'Release date coming soon', footer: 'Count down with me on StarLoop',
});

/** #90 Printable A4 QR poster for theatres and colleges. */
export async function qrPoster({ heading, sub, image, link, note }) {
  const W = 1240, H = 1754, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = c.getContext('2d');
  await fonts();
  const [logo, img, qr] = await Promise.all([loadImg('/logo.png'), loadImg(image), qrDataUrl(link, 700).then(loadImg)]);
  softBg(ctx, W, H);
  if (logo) { const h = 110, w = (logo.width / logo.height) * h; ctx.drawImage(logo, (W - w) / 2, 90, w, h); }
  if (img) circle(ctx, img, W / 2, 420, 150, 12);
  ctx.textAlign = 'center'; ctx.fillStyle = '#1c1233'; ctx.font = '700 76px Fredoka, sans-serif';
  const words = heading.split(' '); let line = '', y = img ? 680 : 380; const lines = [];
  words.forEach((w) => { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > W - 160 && line) { lines.push(line); line = w; } else line = t; });
  lines.push(line); lines.slice(0, 2).forEach((l) => { ctx.fillText(l, W / 2, y); y += 88; });
  ctx.fillStyle = '#4c3f66'; ctx.font = '500 38px Fredoka, sans-serif'; ctx.fillText(sub, W / 2, y + 10);
  const q = 640, qx = (W - q) / 2, qy = y + 70;
  ctx.fillStyle = grad(ctx, qx, qy, qx + q, qy + q); ctx.beginPath(); ctx.roundRect(qx - 24, qy - 24, q + 48, q + 48, 44); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(qx - 8, qy - 8, q + 16, q + 16, 32); ctx.fill();
  if (qr) ctx.drawImage(qr, qx, qy, q, q);
  ctx.fillStyle = '#1c1233'; ctx.font = '700 44px Fredoka, sans-serif'; ctx.fillText('Scan with your phone camera', W / 2, qy + q + 110);
  ctx.fillStyle = '#6a5b7a'; ctx.font = '500 30px Fredoka, sans-serif'; ctx.fillText(note || 'Free · Join the fan club in seconds', W / 2, qy + q + 165);
  return toBlob(c);
}
export { shareLink };
