import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cake, Share2 } from 'lucide-react';
import { fanGet, fanPost } from '../fan.js';
import { baseCity, useCity } from '../location.js';
import { shareLink } from '../share.js';
import { t, useT } from '../i18n.js';
import { Avatar } from './ui.jsx';
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));

const when = (d) => (d === 0 ? t('Today!') : d === 1 ? t('Tomorrow') : t('In {n} days', { n: d }));

/** Birthday drive: a group wish wall that opens two weeks before a star's birthday, with a fan goal. */
export default function BirthdayWall({ star, fan, act }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [sharing, setSharing] = useState(false);
  const { city } = useCity();
  useT();
  const url = `/api/fans/club/${encodeURIComponent(star.id)}/birthday`;
  const load = useCallback(() => fanGet(url).then(setData).catch(() => {}), [url, fan.id]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  if (!data?.open || !data.campaign) return null;
  const c = data.campaign;
  const pct = Math.min(100, Math.round((c.count / c.goal) * 100));
  const send = (e) => {
    e.preventDefault();
    act(async () => {
      setErr('');
      try { const v = await fanPost(url, { text, city: city ? baseCity(city) : '' }); setData((d) => ({ ...d, campaign: v })); setText(''); }
      catch (e2) { if (e2.status === 401) throw e2; setErr(e2.message); }
    });
  };

  return (
    <section className="bday">
      <header>
        <b><Cake size={16} /> {t("{name}'s birthday", { name: star.name })}</b>
        <small>{when(data.days)}{data.age ? ` · ${t('turns {n}', { n: data.age })}` : ''}</small>
      </header>
      <div className="bday__goal">
        <span className="bday__bar"><i style={{ width: `${pct}%` }} /></span>
        <small>{c.reached ? t('Goal reached! {n} wishes · Birthday Squad unlocked', { n: c.count }) : t('{n} / {goal} wishes · reach the goal to unlock the Birthday Squad badge', { n: c.count, goal: c.goal })}</small>
      </div>
      {!c.joined ? (
        <form className="bday__form" onSubmit={send}>
          <input className="sheet__input" value={text} onChange={(e) => setText(e.target.value)} maxLength={140} placeholder={t('Your wish for {name}…', { name: star.name })} />
          <button className="club-btn club-btn--primary" disabled={text.trim().length < 2}>{t('Wish')}</button>
        </form>
      ) : <p className="bday__done">{t('Your wish is on the wall 🎉')}</p>}
      {err && <p className="error-note">{err}</p>}
      {c.wall.length > 0 && (
        <ul className="bday__wall">
          {c.wall.slice(0, 6).map((w) => (
            <li key={w.user.id}>
              <Link to={`/fan/${w.user.id}`}><Avatar src={w.user.avatar} name={w.user.name} size={28} /></Link>
              <span><b>{w.user.name}</b>{w.city ? <small> · {w.city}</small> : null}<br />{w.text}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="share-chip" onClick={() => setSharing(true)}><Share2 size={14} /> {t('Invite fans to wish')}</button>
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            onClose={() => setSharing(false)}
            filename={`starloop-${star.id}-birthday.png`}
            card={{ eyebrow: `Birthday · ${when(data.days)}`, image: star.image, big: `${c.count}/${c.goal}`, title: `Wish ${star.name} a happy birthday`, sub: c.joined ? 'I just signed the fan wish wall. Add yours!' : 'Sign the fan wish wall on StarLoop', footer: 'Sign the wall on StarLoop' }}
            text={`${star.name}'s birthday is ${when(data.days).toLowerCase()}! We're at ${c.count}/${c.goal} wishes. Add yours:`}
            url={shareLink('birthday', star.id)}
          />
        </Suspense>
      )}
    </section>
  );
}

/** Home strip: stars with birthdays in the next 30 days. */
export function BirthdayStrip({ industry }) {
  const [list, setList] = useState(null);
  useT();
  useEffect(() => { setList(null); fanGet(`/api/fans/birthdays?industry=${industry}`).then(setList).catch(() => setList([])); }, [industry]);
  if (!list?.length) return null;
  return (
    <section className="bday-strip">
      <h2 className="sec-title"><Cake size={15} /> {t('Birthdays coming up')}</h2>
      <div className="bday-strip__row">
        {list.map((s) => (
          <Link key={s.id} to={`/star/${encodeURIComponent(s.id)}`} className="bday-strip__item">
            <Avatar src={s.image} name={s.name} size={54} />
            <b>{s.name}</b>
            <small>{when(s.days)}{s.wishes ? ` · ${t('{n} wishes', { n: s.wishes })}` : ''}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}
