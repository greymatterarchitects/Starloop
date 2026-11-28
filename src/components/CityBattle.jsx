import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Flag, MapPin, Share2 } from 'lucide-react';
import { fanGet, fanPost } from '../fan.js';
import { baseCity, useCity } from '../location.js';
import { shareLink } from '../share.js';
import { useT } from '../i18n.js';
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));

/** "Which city loves <star> most?" Fans add their city once; the board ranks cities by fans. */
export default function CityBattle({ star, fan, act }) {
  const [board, setBoard] = useState(null);
  const [err, setErr] = useState('');
  const [sharing, setSharing] = useState(false);
  const { city, state, ask } = useCity();
  const { t } = useT();
  const url = `/api/fans/club/${encodeURIComponent(star.id)}/cities`;
  const load = useCallback(() => fanGet(url).then(setBoard).catch(() => {}), [url, fan.id]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const vote = () => act(async () => {
    setErr('');
    const c = city || (await ask());
    if (!c) return setErr(t('Allow location to add your city'));
    try { setBoard(await fanPost(url, { city: baseCity(c) })); } catch (e) { if (e.status === 401) throw e; setErr(e.message); }
  });

  if (!board) return null;
  const max = board.cities[0]?.fans || 1;
  const mine = board.myCity;
  return (
    <section className="city-battle">
      <header>
        <b><Flag size={15} /> {t('Which city loves {name} most?', { name: star.name })}</b>
        <small>{t('{n} fans', { n: board.totalFans })}</small>
      </header>
      {board.cities.length ? (
        <ol className="city-battle__list">
          {board.cities.map((c, i) => (
            <li key={c.city} className={c.city === mine ? 'is-mine' : ''}>
              <span className="city-battle__rank">{i + 1}</span>
              <span className="city-battle__name">{c.city}</span>
              <span className="city-battle__bar"><i style={{ width: `${Math.max(6, (c.fans / max) * 100)}%` }} /></span>
              <em>{c.fans}</em>
            </li>
          ))}
        </ol>
      ) : <p className="city-battle__empty">{t('No cities yet. Put yours on the board first.')}</p>}
      <div className="city-battle__actions">
        {mine
          ? <span className="city-battle__mine"><MapPin size={13} /> {t("You're backing from {city} (#{n})", { city: mine, n: board.myCityRank })}</span>
          : <button type="button" className="club-btn club-btn--primary" onClick={vote} disabled={state === 'busy'}>{state === 'busy' ? t('Locating…') : city ? t('Add {city}', { city: baseCity(city) }) : t('Add my city')}</button>}
        <button type="button" className="share-chip" onClick={() => setSharing(true)}><Share2 size={14} /> {t('Rally your city')}</button>
      </div>
      {err && <p className="error-note">{err}</p>}
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            onClose={() => setSharing(false)}
            filename={`starloop-${star.id}-city.png`}
            card={{
              eyebrow: 'City battle', image: star.image,
              big: mine ? `#${board.myCityRank}` : undefined,
              title: mine ? `${mine} is backing ${star.name}` : `Which city loves ${star.name} most?`,
              sub: mine ? `${board.cities.find((c) => c.city === mine)?.fans || 1} fans from ${mine} so far. Push us to #1!` : 'Add your city on StarLoop',
              footer: 'Add your city on StarLoop',
            }}
            text={mine ? `${mine} is #${board.myCityRank} for ${star.name}! Add your vote and push our city to the top:` : `Which city loves ${star.name} most? Add yours:`}
            url={shareLink('city', star.id, { city: mine || '' })}
          />
        </Suspense>
      )}
    </section>
  );
}
