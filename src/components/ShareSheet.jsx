import { createPortal } from 'react-dom';
import { authHeaders, fanPost } from '../fan.js';
import { useEffect, useState } from 'react';
import { Download, Link2, Share2, X } from 'lucide-react';
import { downloadBlob, drawCard, shareOut, whatsappUrl } from '../share.js';
import { useT } from '../i18n.js';

/** Bottom sheet: preview of a story card + WhatsApp / Share / Save / Copy link. */
export default function ShareSheet({ card, text, url, filename = 'starloop.png', onClose, onShared }) {
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState('');
  const [copied, setCopied] = useState(false);
  const { t } = useT();
  useEffect(() => {
    let alive = true, href = '';
    drawCard(card).then((b) => { if (!alive || !b) return; href = URL.createObjectURL(b); setBlob(b); setPreview(href); });
    return () => { alive = false; if (href) URL.revokeObjectURL(href); };
  }, [JSON.stringify(card)]);
  const [starsMsg, setStarsMsg] = useState('');
  const done = (how) => {
    onShared?.(how);
    if (how && authHeaders().Authorization) fanPost('/api/fans/stars/shared', { what: filename.replace(/.png$/, '') }).then((r) => r.got && setStarsMsg(`+${r.got} Stars`)).catch(() => {});
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); done('link'); } catch {} };

  return createPortal(
    <div className="sheet sheet--top" onClick={onClose}>
      <div className="sheet__panel share-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Share">
        <header><b>{t('Share')}</b><button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        <div className="share-sheet__preview">{preview ? <img src={preview} alt="Share card preview" /> : <div className="share-sheet__loading">{t('Making your card…')}</div>}</div>
        <div className="share-sheet__actions">
          <a className="share-btn share-btn--wa" href={whatsappUrl(text, url)} target="_blank" rel="noopener noreferrer" onClick={() => done('whatsapp')}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>
            WhatsApp
          </a>
          <button type="button" className="share-btn" disabled={!blob} onClick={async () => done(await shareOut({ blob, text, url, filename }))}><Share2 size={18} /> {t('Share card')}</button>
          <button type="button" className="share-btn" disabled={!blob} onClick={() => { downloadBlob(blob, filename); done('download'); }}><Download size={18} /> {t('Save')}</button>
          <button type="button" className="share-btn" onClick={copy}><Link2 size={18} /> {copied ? t('Copied!') : t('Copy link')}</button>
        </div>
        {starsMsg && <p className="share-sheet__stars">⭐ {starsMsg}</p>}
      </div>
    </div>,
    document.body,
  );
}
