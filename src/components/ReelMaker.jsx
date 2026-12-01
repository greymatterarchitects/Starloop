import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, Download, ImagePlus, Share2, X } from 'lucide-react';
import { authHeaders, fanPost } from '../fan.js';
import { useT } from '../i18n.js';

/* Fan reel maker: up to 6 photos + a caption → a 10-second vertical video (1080×1920) with slow zooms,
   crossfades, the star's name and the StarLoop logo. Recorded on the fan's own phone (no upload). */
const W = 1080, H = 1920, SECONDS = 10, FPS = 30;
const GRAD = ['#7c9dff', '#d08bff', '#ff8ec7', '#ffb07f'];
const loadImg = (src) => new Promise((resolve) => {
  if (!src) return resolve(null);
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => resolve(i);
  i.onerror = () => resolve(null);
  i.src = src;
});
const pickType = () => ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
  .find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';

function drawFrame(ctx, imgs, logo, star, caption, t) {
  const per = SECONDS / imgs.length;
  const idx = Math.min(imgs.length - 1, Math.floor(t / per));
  const local = (t - idx * per) / per; // 0..1 within this photo
  const paint = (img, k, alpha) => {
    if (!img) return;
    const zoom = 1.08 + 0.12 * k; // slow Ken Burns zoom
    const s = Math.max(W / img.width, H / img.height) * zoom;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, (W - img.width * s) / 2 - 40 * k, (H - img.height * s) / 2 - 30 * k, img.width * s, img.height * s);
    ctx.globalAlpha = 1;
  };
  ctx.fillStyle = '#120a1f'; ctx.fillRect(0, 0, W, H);
  paint(imgs[idx], local, 1);
  if (local > 0.82 && imgs[idx + 1]) paint(imgs[idx + 1], 0, (local - 0.82) / 0.18); // crossfade
  // readability shade + gradient frame
  const sh = ctx.createLinearGradient(0, H * 0.55, 0, H); sh.addColorStop(0, 'rgba(18,10,31,0)'); sh.addColorStop(1, 'rgba(18,10,31,0.85)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
  const fg = ctx.createLinearGradient(0, 0, W, H); GRAD.forEach((c, i) => fg.addColorStop(i / 3, c));
  ctx.strokeStyle = fg; ctx.lineWidth = 18; ctx.strokeRect(9, 9, W - 18, H - 18);
  // text: star name pops in, caption fades in
  ctx.textAlign = 'center';
  const pop = Math.min(1, t / 0.6);
  ctx.globalAlpha = pop;
  ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(96 * (0.8 + 0.2 * pop))}px Fredoka, sans-serif`;
  ctx.fillText(star.name, W / 2, H - 420);
  ctx.globalAlpha = Math.min(1, Math.max(0, (t - 0.8) / 0.8));
  ctx.font = '500 52px Fredoka, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const words = caption.split(/\s+/); let line = '', y = H - 320;
  for (const w of words) { const test = line ? `${line} ${w}` : w; if (ctx.measureText(test).width > 900 && line) { ctx.fillText(line, W / 2, y); y += 66; line = w; } else line = test; }
  if (line) ctx.fillText(line, W / 2, y);
  ctx.globalAlpha = 1;
  if (logo) { const h = 70, w = (logo.width / logo.height) * h; ctx.globalAlpha = 0.95; ctx.drawImage(logo, (W - w) / 2, H - 160, w, h); ctx.globalAlpha = 1; }
}

export default function ReelMaker({ star, onClose }) {
  const [files, setFiles] = useState([]); // object URLs
  const [caption, setCaption] = useState(`My favourite ${star.name} moments`);
  const [state, setState] = useState('pick'); // pick | rendering | done
  const [progress, setProgress] = useState(0);
  const [video, setVideo] = useState(null); // { blob, url, ext }
  const [err, setErr] = useState('');
  const canvas = useRef(null);
  const input = useRef(null);
  const { t } = useT();
  useEffect(() => () => { files.forEach((u) => URL.revokeObjectURL(u)); if (video) URL.revokeObjectURL(video.url); }, []);
  const supported = typeof window !== 'undefined' && !!window.MediaRecorder && !!HTMLCanvasElement.prototype.captureStream;

  const add = (list) => setFiles((f) => [...f, ...[...list].slice(0, 6 - f.length).map((x) => URL.createObjectURL(x))]);

  const render = async () => {
    setErr(''); setState('rendering'); setProgress(0);
    try {
      await document.fonts?.load?.('700 96px Fredoka').catch(() => {});
      const srcs = files.length ? files : [star.image];
      const [imgs, logo] = await Promise.all([Promise.all(srcs.map(loadImg)), loadImg('/logo.png')]);
      const usable = imgs.filter(Boolean);
      if (!usable.length) throw new Error('Could not load those photos');
      const c = canvas.current; c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      const type = pickType();
      const rec = new MediaRecorder(c.captureStream(FPS), { mimeType: type || undefined, videoBitsPerSecond: 6_000_000 });
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const stopped = new Promise((r) => { rec.onstop = r; });
      rec.start(250);
      const t0 = performance.now();
      await new Promise((resolve) => {
        const tick = () => {
          const tt = (performance.now() - t0) / 1000;
          drawFrame(ctx, usable, logo, star, caption, Math.min(tt, SECONDS - 0.001));
          setProgress(Math.min(100, Math.round((tt / SECONDS) * 100)));
          if (tt < SECONDS) requestAnimationFrame(tick); else resolve();
        };
        tick();
      });
      rec.stop();
      await stopped;
      const mime = rec.mimeType || type || 'video/webm';
      const blob = new Blob(chunks, { type: mime });
      setVideo({ blob, url: URL.createObjectURL(blob), ext: mime.includes('mp4') ? 'mp4' : 'webm' });
      setState('done');
    } catch (e) { setErr(e.message || 'Could not make the reel on this device'); setState('pick'); }
  };

  const filename = () => `starloop-${star.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-reel.${video.ext}`;
  const shared = () => { if (authHeaders().Authorization) fanPost('/api/fans/stars/shared', { what: `reel:${star.id}` }).catch(() => {}); };
  const share = async () => {
    const file = new File([video.blob], filename(), { type: video.blob.type });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text: `${caption} #${star.name.replace(/\s+/g, '')} via StarLoop` }); shared(); return; } catch { return; } }
    save();
  };
  const save = () => { const a = document.createElement('a'); a.href = video.url; a.download = filename(); a.click(); shared(); };

  // Rendered on <body> so it sits above the bottom nav bar (inside the page it would be covered).
  return createPortal(
    <div className="sheet sheet--top sheet--reel" onClick={onClose}>
      <div className="sheet__panel reel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Make a fan reel">
        <header><b><Clapperboard size={16} /> {t('Make a fan reel')}</b><button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        {!supported && <p className="error-note">{t('This browser can’t record video. Try Chrome or the latest Safari.')}</p>}
        {state !== 'done' && (
          <>
            <div className="reel__thumbs">
              {files.map((u, i) => <img key={u} src={u} alt={`Photo ${i + 1}`} />)}
              {files.length < 6 && <button type="button" className="reel__add" onClick={() => input.current.click()}><ImagePlus size={22} /><small>{files.length ? t('Add more') : t('Add photos')}</small></button>}
            </div>
            <small className="reel__hint">{files.length ? t('{n}/6 photos', { n: files.length }) : t("Add up to 6 photos, or we'll use {name}'s photo", { name: star.name })}</small>
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
            <input className="sheet__input" value={caption} onChange={(e) => setCaption(e.target.value.slice(0, 80))} placeholder={t('Caption')} />
            <button type="button" className="club-btn club-btn--primary" disabled={!supported || state === 'rendering'} onClick={render}>
              {state === 'rendering' ? t('Making your reel… {p}%', { p: progress }) : t('Make 10-second reel')}
            </button>
          </>
        )}
        <canvas ref={canvas} className={`reel__canvas ${state === 'pick' ? 'is-hidden' : ''}`} style={{ display: state === 'done' ? 'none' : undefined }} />
        {state === 'done' && video && (
          <>
            <video className="reel__video" src={video.url} controls autoPlay loop playsInline muted />
            <div className="reel__actions">
              <button type="button" className="club-btn club-btn--primary" onClick={share}><Share2 size={14} /> {t('Share')}</button>
              <button type="button" className="club-btn" onClick={save}><Download size={14} /> {t('Save video')}</button>
              <button type="button" className="club-btn" onClick={() => { setState('pick'); setVideo(null); }}>{t('Make another')}</button>
            </div>
            {video.ext === 'webm' && <small className="reel__hint">{t('Saved as WebM. Instagram may need it converted to MP4; YouTube Shorts accepts it.')}</small>}
          </>
        )}
        {err && <p className="error-note">{err}</p>}
      </div>
    </div>,
    document.body,
  );
}
