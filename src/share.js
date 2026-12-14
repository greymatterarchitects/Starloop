/* Shared building blocks for everything fans post outside the app:
   - drawCard(): 1080×1920 story card drawn on the fan's own device (canvas, no server cost)
   - shareLink(): /s/... URL whose WhatsApp/Instagram preview shows a rich image
   - shareOut(): native share sheet with the card attached, or WhatsApp as a fallback */

const GRAD = ['#7c9dff', '#d08bff', '#ff8ec7', '#ffb07f'];

export function shareLink(kind, id = '', params = {}) {
  const me = (() => { try { return JSON.parse(localStorage.getItem('starloop:session'))?.user?.id; } catch { return null; } })();
  if (me && params.sb === undefined) params = { ...params, sb: me };
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  return `${SITE_ORIGIN}/s/${kind}/${encodeURIComponent(id || '_')}${qs ? `?${qs}` : ''}`;
}

export const whatsappUrl = (text, url) => `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;

const loadImg = (src) => new Promise((resolve) => {
  if (!src) return resolve(null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
});

function wrapText(ctx, text, maxW, maxLines) {
  const words = String(text || '').split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function circleImage(ctx, img, cx, cy, r, ring = true) {
  if (ring) {
    const g = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    GRAD.forEach((c, i) => g.addColorStop(i / 3, c));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r + 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  if (img) {
    const k = Math.max((2 * r) / img.width, (2 * r) / img.height);
    const w = img.width * k, h = img.height * k;
    ctx.drawImage(img, cx - w / 2, cy - r - Math.max(0, (h - 2 * r) * 0.15), w, h);
  } else {
    ctx.fillStyle = '#efe6ff'; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }
  ctx.restore();
}

/**
 * Draw a story-sized share card.
 * spec: { eyebrow, big, title, sub, image, image2, vs, footer }
 *  - image only → one big circle portrait; image + image2 → two portraits with "VS"
 */
export async function drawCard(spec) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  await Promise.all(['700 80px Fredoka', '600 40px Fredoka'].map((f) => document.fonts?.load?.(f).catch(() => {})));
  const [img, img2, logo] = await Promise.all([loadImg(spec.image), loadImg(spec.image2), loadImg('/logo.png')]);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#eef0ff'); bg.addColorStop(0.5, '#f8eefe'); bg.addColorStop(1, '#ffeef3');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // soft glow blobs, same feel as the app background
  [[180, 300, '#c9d4ff'], [920, 620, '#f6c9ff'], [300, 1600, '#ffd3e4'], [900, 1700, '#ffe0cc']].forEach(([x, y, col]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, 420);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });

  if (logo) { const h = 92, w = (logo.width / logo.height) * h; ctx.drawImage(logo, (W - w) / 2, 120, w, h); }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6a5b7a';
  ctx.font = '600 40px Fredoka, sans-serif';
  if (spec.eyebrow) ctx.fillText(spec.eyebrow.toUpperCase(), W / 2, 330);

  let y = 1140;
  if (spec.list?.length) {
    // Ranked list (daily scorecard): rank, photo, name and a figure per row
    const rows = spec.list.slice(0, 5);
    const pics = await Promise.all(rows.map((r) => loadImg(r.image)));
    ctx.fillStyle = '#111'; ctx.font = '700 72px Fredoka, sans-serif';
    ctx.fillText(wrapText(ctx, spec.title, 940, 1)[0] || '', W / 2, 470);
    let ry = 560;
    rows.forEach((r, i) => {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.roundRect(80, ry, W - 160, 200, 44); ctx.fill();
      const g = ctx.createLinearGradient(110, 0, 230, 0); GRAD.forEach((col, k) => g.addColorStop(k / 3, col));
      ctx.fillStyle = g; ctx.font = '700 84px Fredoka, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(String(i + 1), 120, ry + 130);
      if (pics[i]) circleImage(ctx, pics[i], 310, ry + 100, 72);
      ctx.fillStyle = '#111'; ctx.font = '700 54px Fredoka, sans-serif';
      ctx.fillText(wrapText(ctx, r.name, 440, 1)[0] || '', 410, ry + 92);
      ctx.fillStyle = '#6a5b7a'; ctx.font = '500 36px Fredoka, sans-serif';
      ctx.fillText(r.sub || '', 410, ry + 145);
      if (r.value) { ctx.textAlign = 'right'; ctx.fillStyle = '#7b4fd0'; ctx.font = '700 60px Fredoka, sans-serif'; ctx.fillText(r.value, W - 120, ry + 120); }
      ctx.textAlign = 'center';
      ry += 222;
    });
    ctx.fillStyle = '#5b4d6b'; ctx.font = '500 40px Fredoka, sans-serif';
    for (const l of wrapText(ctx, spec.sub, 880, 2)) { ctx.fillText(l, W / 2, ry + 70); ry += 54; }
    y = -1;
  } else if (spec.photo) {
    // FDFS selfie frame: the fan's own photo, large, inside a gradient frame
    const photo = await loadImg(spec.photo);
    const fx = 90, fy = 380, fw = W - 180, fh = 1060;
    const fg = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
    GRAD.forEach((col, i) => fg.addColorStop(i / 3, col));
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.roundRect(fx - 16, fy - 16, fw + 32, fh + 32, 64); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(fx, fy, fw, fh, 50); ctx.clip();
    if (photo) {
      const k = Math.max(fw / photo.width, fh / photo.height);
      ctx.drawImage(photo, fx + (fw - photo.width * k) / 2, fy + (fh - photo.height * k) / 2, photo.width * k, photo.height * k);
    }
    ctx.restore();
    if (img) circleImage(ctx, img, fx + fw - 90, fy + fh - 90, 80);
    y = 1470;
  } else if (spec.image2) {
    circleImage(ctx, img, 300, 680, 190);
    circleImage(ctx, img2, 780, 680, 190);
    ctx.fillStyle = '#111'; ctx.font = '700 84px Fredoka, sans-serif';
    ctx.fillText(spec.vs || 'VS', W / 2, 710);
  } else {
    circleImage(ctx, img, W / 2, 700, 280);
  }

  if (y !== -1 && spec.big) {
    const g = ctx.createLinearGradient(200, 0, 880, 0);
    GRAD.forEach((col, i) => g.addColorStop(i / 3, col));
    ctx.fillStyle = g; ctx.font = '700 190px Fredoka, sans-serif';
    ctx.fillText(spec.big, W / 2, y + 60); y += 160;
  }
  if (y !== -1) {
  ctx.fillStyle = '#111'; ctx.font = '700 76px Fredoka, sans-serif';
  for (const l of wrapText(ctx, spec.title, 900, 3)) { ctx.fillText(l, W / 2, y + 60); y += 92; }
  ctx.fillStyle = '#5b4d6b'; ctx.font = '500 42px Fredoka, sans-serif';
  for (const l of wrapText(ctx, spec.sub, 880, 3)) { ctx.fillText(l, W / 2, y + 60); y += 58; }
  }

  // footer pill
  ctx.font = '600 40px Fredoka, sans-serif';
  const foot = spec.footer || 'Join me on StarLoop';
  const fw = ctx.measureText(foot).width + 120;
  const fx = (W - fw) / 2, fy = H - 230;
  const pg = ctx.createLinearGradient(fx, 0, fx + fw, 0);
  GRAD.forEach((col, i) => pg.addColorStop(i / 3, col));
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.roundRect(fx, fy, fw, 100, 50); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(foot, W / 2, fy + 64);

  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
}

/** Native share with the card image when the device supports it; otherwise WhatsApp link. */
export async function shareOut({ blob, text, url, filename = 'starloop.png' }) {
  const file = blob ? new File([blob], filename, { type: 'image/png' }) : null;
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `${text}\n${url}` }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  } else if (navigator.share) {
    try { await navigator.share({ text, url }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  window.open(whatsappUrl(text, url), '_blank', 'noopener');
  return 'whatsapp';
}

export function downloadBlob(blob, filename = 'starloop.png') {
  if (globalThis.saveToPhone) return globalThis.saveToPhone(blob, filename).catch((e) => alert(e.message || 'Could not save. Please try again')); // Android app
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
