import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share2, X } from 'lucide-react';
import { downloadBlob, shareOut } from '../share.js';
import { fanPost, withBy } from '../fan.js';

/** Preview a generated card, then share it (native sheet / WhatsApp) or save it. */
export default function CardSheet({ title, make, text, url, filename = 'starloop.png', onClose }) {
  const [blob, setBlob] = useState(null);
  const [src, setSrc] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true, u = null;
    make().then((b) => { if (!alive) return; setBlob(b); u = URL.createObjectURL(b); setSrc(u); }).catch((e) => setErr(e.message || 'Could not make the card'));
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, []);
  const share = async () => {
    const r = await shareOut({ blob, text, url: url && withBy(url), filename });
    if (r !== 'cancelled') fanPost('/api/fans/stars/shared', { what: title }).catch(() => {});
  };
  return createPortal(
    <div className="sheet" onClick={onClose}>
      <div className="sheet__panel card-sheet" onClick={(e) => e.stopPropagation()}>
        <header><b>{title}</b><button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        <div className="card-sheet__preview">{src ? <img src={src} alt={title} /> : err ? <p className="error-note">{err}</p> : <span className="card-sheet__spin" aria-label="Making your card" />}</div>
        <footer>
          <button type="button" className="club-btn" disabled={!blob} onClick={() => downloadBlob(blob, filename)}><Download size={14} /> Save</button>
          <button type="button" className="club-btn club-btn--primary" disabled={!blob} onClick={share}><Share2 size={14} /> Share</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
