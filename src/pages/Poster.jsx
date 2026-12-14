import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, GraduationCap, Printer, Clapperboard, UserPlus } from 'lucide-react';
import { useApi } from '../api.js';
import { useFan } from '../fan.js';
import { qrPoster } from '../cards.js';
import { downloadBlob } from '../share.js';
import { BottomNavHome } from '../components/ui.jsx';
import { useT } from '../i18n.js';

/** Printable QR posters for colleges and theatres (#90). */
export default function Poster() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const fan = useFan();
  const { t } = useT();
  const starId = sp.get('star') || '';
  const { data: star } = useApi(starId ? `/api/stars/${encodeURIComponent(starId)}` : null);
  const [kind, setKind] = useState(starId ? 'theatre' : 'invite');
  const [place, setPlace] = useState('');
  const [blob, setBlob] = useState(null);
  const [src, setSrc] = useState(null);

  const spec = () => {
    const ref = fan.id ? `?ref=${fan.id}` : '';
    if (kind === 'college') return { heading: `${place || 'Our college'} fans, unite!`, sub: star ? `Rank our college in ${star.name}'s fan club` : 'Put our college on the StarLoop board', image: star?.image, link: star ? `${SITE_ORIGIN}/star/${encodeURIComponent(star.id)}${ref}` : `${SITE_ORIGIN}/${ref}`, note: 'Add your college in the Fan zone · Free' };
    if (kind === 'theatre') return { heading: star ? `${star.name} fans: check in here!` : 'Movie fans: check in here!', sub: `${place ? `${place} · ` : ''}Join the FDFS gang and rate the film`, image: star?.image, link: star ? `${SITE_ORIGIN}/star/${encodeURIComponent(star.id)}${ref}` : `${SITE_ORIGIN}/${ref}`, note: 'Theatre check-in · Watch party · Ratings' };
    return { heading: 'Join me on StarLoop', sub: 'Fan clubs, Star vs Star battles and Stars rewards', image: star?.image, link: `${SITE_ORIGIN}/${ref}`, note: fan.registered ? `Invited by ${fan.me.name}` : 'Free · Join in seconds' };
  };
  useEffect(() => {
    let alive = true, u;
    const id = setTimeout(() => qrPoster(spec()).then((b) => { if (!alive) return; setBlob(b); u = URL.createObjectURL(b); setSrc(u); }), 250);
    return () => { alive = false; clearTimeout(id); if (u) URL.revokeObjectURL(u); };
  }, [kind, place, star?.id, fan.id]);
  const print = () => { const w = window.open(''); if (!w) return; w.document.write(`<img src="${src}" style="width:100%;max-width:800px" onload="setTimeout(()=>print(),200)">`); w.document.close(); };

  return (
    <div className="page page--home poster">
      <header className="leaders__top">
        <button className="club-hero__btn" onClick={() => nav(-1)} aria-label="Back"><ArrowLeft size={20} /></button>
        <h1>{t('QR poster')}</h1><span />
      </header>
      <p className="page-sub">{t('Print it for your college notice board or theatre. Anyone who scans it lands on StarLoop{x}.', { x: fan.registered ? t(' and counts as your invite') : '' })}</p>
      <nav className="zone__tabs">
        {[['invite', UserPlus, 'Invite'], ['college', GraduationCap, 'College'], ['theatre', Clapperboard, 'Theatre']].map(([k, I, l]) => <button key={k} className={kind === k ? 'is-active' : ''} onClick={() => setKind(k)}><I size={14} /> {t(l)}</button>)}
      </nav>
      {kind !== 'invite' && <input className="sheet__input poster__place" value={place} onChange={(e) => setPlace(e.target.value)} placeholder={kind === 'college' ? t('College name') : t('Theatre name (optional)')} maxLength={40} />}
      <div className="poster__preview">{src ? <img src={src} alt="Poster preview" /> : <span className="card-sheet__spin" />}</div>
      <div className="poster__actions">
        {!globalThis.saveToPhone && <button type="button" className="club-btn" disabled={!blob} onClick={print}><Printer size={14} /> {t('Print')}</button>}
        <button type="button" className="club-btn club-btn--primary" disabled={!blob} onClick={() => downloadBlob(blob, `starloop-poster-${kind}.png`)}><Download size={14} /> {t('Download')}</button>
      </div>
      <BottomNavHome />
    </div>
  );
}
