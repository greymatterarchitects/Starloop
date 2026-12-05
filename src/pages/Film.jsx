import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Clapperboard, Flame, Star, Ticket, Users } from 'lucide-react';
import { timeAgo, useApi } from '../api.js';
import { sized } from '../img.js';
import { Avatar, BottomNavHome, ErrorNote, Skel } from '../components/ui.jsx';
import { useT } from '../i18n.js';

/** Film page (#82): release date, fan rating, reviews, theatre check-ins and hype. */
export default function Film() {
  const { qid } = useParams();
  const nav = useNavigate();
  const { t } = useT();
  const { data: f, error, loading } = useApi(`/api/fans/film/${encodeURIComponent(qid)}`, 120_000);
  const released = f?.date && f.date <= new Date().toISOString().slice(0, 10);
  const days = f?.date && !released ? Math.ceil((new Date(`${f.date}T00:00:00+05:30`) - Date.now()) / 864e5) : null;
  const maxDist = f ? Math.max(1, ...f.dist) : 1;
  return (
    <div className="page page--home film">
      <header className="leaders__top">
        <button className="club-hero__btn" onClick={() => nav(-1)} aria-label="Back"><ArrowLeft size={20} /></button>
        <h1>{t('Film')}</h1><span />
      </header>
      {loading && !f && <Skel h={220} r={24} />}
      {error && !f && <ErrorNote error={error} />}
      {f && <>
        <section className="film__hero">
          <div className="film__poster">{f.poster ? <img src={sized(f.poster, 220)} alt={f.title} referrerPolicy="no-referrer" /> : <Clapperboard size={40} />}</div>
          <div>
            <h2>{f.title}</h2>
            {f.star && <Link to={`/star/${encodeURIComponent(f.star.id)}`} className="film__star"><Avatar src={f.star.image} name={f.star.name} size={26} /> {f.star.name}</Link>}
            <p className="film__date"><CalendarClock size={14} /> {f.date ? new Date(f.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : t('Date to be announced')}{days > 0 && <b> · {t('{n} days to go', { n: days })}</b>}</p>
            {f.description && <p className="film__desc">{f.description}</p>}
          </div>
        </section>
        {f.fresh && <p className="empty">{t('No fan check-ins yet. Open the star’s club and be the first to say you’re going!')}</p>}
        {!f.fresh && <div className="film__stats">
          <div><Users size={16} /><b>{f.going}</b><small>{t('going')}</small></div>
          <div><Ticket size={16} /><b>{f.fdfs}</b><small>FDFS</small></div>
          <div><Star size={16} /><b>{f.rating ?? '–'}</b><small>{t('{n} ratings', { n: f.ratings })}</small></div>
          <div><Flame size={16} /><b>{f.hype.score}</b><small>{t(f.hype.label)}</small></div>
        </div>}
        {f.ratings > 0 && (
          <div className="film__dist">{f.dist.map((n, i) => <div key={i}><span>{5 - i}★</span><i><i style={{ width: `${(n / maxDist) * 100}%` }} /></i><em>{n}</em></div>)}</div>
        )}
        {f.star && <Link to={`/star/${encodeURIComponent(f.star.id)}`} className="club-btn club-btn--primary film__cta">{released ? t('Rate it in {name}’s club', { name: f.star.name }) : t('Mark yourself going in {name}’s club', { name: f.star.name })}</Link>}
        {f.photos.length > 0 && <><h3 className="sec-title">{t('From the theatres')}</h3><div className="film__photos">{f.photos.map((p) => <img key={p} src={p} alt="" loading="lazy" />)}</div></>}
        <h3 className="sec-title">{t('Fan reviews')}</h3>
        {f.reviews.length ? f.reviews.map((r, i) => (
          <div key={i} className="review">
            <Link to={`/fan/${r.user.id}`}><Avatar src={r.user.avatar} name={r.user.name} size={34} /></Link>
            <div><b>{r.user.name} <span className="review__stars">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span></b>{r.review && <p>{r.review}</p>}<small>{timeAgo(r.at)}</small></div>
          </div>
        )) : <p className="zone__empty">{released ? t('No reviews yet. Watched it? Be the first!') : t('Reviews open on release day.')}</p>}
      </>}
      <BottomNavHome />
    </div>
  );
}
