import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Share2, Sparkles } from 'lucide-react';
import { fanGet, useFan } from '../fan.js';
import CardSheet from './CardSheet.jsx';
import { levelCard } from '../cards.js';
import { useT } from '../i18n.js';

/** Checks the fan's level now and then; when it goes up, celebrates with a shareable level card (#7).
    Also forwards /?go=/path links (search-engine pages hand visitors over this way). */
export default function LevelWatcher() {
  const fan = useFan();
  const { pathname, search } = useLocation();
  const nav = useNavigate();
  const last = useRef(0);
  const [up, setUp] = useState(null);
  const [sharing, setSharing] = useState(false);
  const { t } = useT();

  useEffect(() => {
    const go = new URLSearchParams(search).get('go');
    if (go && go.startsWith('/') && !go.startsWith('//')) nav(go, { replace: true });
  }, [search]);

  useEffect(() => {
    if (!fan.registered || Date.now() - last.current < 45_000) return;
    last.current = Date.now();
    const key = `starloop:lv:${fan.id}`;
    fanGet('/api/fans/me/status').then((s) => {
      const prev = Number(localStorage.getItem(key) || 0);
      localStorage.setItem(key, String(s.level));
      if (prev && s.level > prev) setUp(s);
    }).catch(() => {});
  }, [pathname, fan.id]);

  if (!up) return null;
  if (sharing) return <CardSheet title={t('Level {n} card', { n: up.level })} make={() => levelCard(up)} text={`I just hit fan level ${up.level} on StarLoop`} url={`${location.origin}/fan/${up.id}`} filename="starloop-level.png" onClose={() => { setSharing(false); setUp(null); }} />;
  return createPortal(
    <div className="sheet sheet--center" onClick={() => setUp(null)}>
      <div className="levelup" onClick={(e) => e.stopPropagation()}>
        <i className="levelup__burst" aria-hidden="true" />
        <Sparkles size={22} className="levelup__spark" />
        <small>{t('Level up!')}</small>
        <strong>LV {up.level}</strong>
        <p>{t('You’re now a level {n} fan. New titles and frames may be unlocked.', { n: up.level })}</p>
        <div className="levelup__row">
          <button type="button" className="club-btn" onClick={() => setUp(null)}>{t('Later')}</button>
          <button type="button" className="club-btn club-btn--primary" onClick={() => setSharing(true)}><Share2 size={14} /> {t('Share card')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
