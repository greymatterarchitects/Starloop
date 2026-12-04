import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Cake, ChevronRight, Clapperboard, Flame, Share2, Sun, Trophy } from 'lucide-react';
import { fanGet, peekFan, useFan } from '../fan.js';
import { sized } from '../img.js';
import { openNews } from '../newsItem.js';
import { Avatar } from './ui.jsx';
import CardSheet from './CardSheet.jsx';
import { drawCard } from '../share.js';
import { useT } from '../i18n.js';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/** Home → "Today": star of the day photo, on this day, top news for you, streak and leaderboards (#61–63). */
export default function DailyCard({ industry }) {
  const fan = useFan();
  const nav = useNavigate();
  const url = `/api/fans/digest?industry=${industry}`;
  const [d, setD] = useState(() => peekFan(url));
  const [card, setCard] = useState(false);
  const [sp, setSp] = useSearchParams();
  const box = useRef();
  const { t } = useT();
  useEffect(() => { setD(peekFan(url)); fanGet(url).then(setD).catch(() => {}); }, [url, fan.id]);
  useEffect(() => { if (sp.get('digest') && d) { box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); sp.delete('digest'); setSp(sp, { replace: true }); } }, [!!d]);
  if (!d) return null;
  const s = d.starOfDay;
  const first = fan.me?.name ? `, ${fan.me.name.split(' ')[0]}` : '';
  return (
    <section className="daily" ref={box}>
      <header className="daily__head">
        <span><Sun size={16} /> <b>{t(greet())}{first}</b></span>
        {d.streak > 0 && <span className="daily__streak"><Flame size={13} /> {t('{n}-day streak', { n: d.streak })}</span>}
      </header>
      {s && (
        <div className="daily__photo">
          <Link to={`/star/${encodeURIComponent(s.id)}`}><img src={sized(s.imageOriginal || s.image, 420)} alt={s.name} referrerPolicy="no-referrer" onError={(e) => { if (e.currentTarget.dataset.fb !== '1') { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = s.image; } }} /></Link>
          <div className="daily__cap"><small>{t('Star of the day')}</small><b>{s.name}</b></div>
          <button type="button" className="daily__share" onClick={() => setCard(true)} aria-label={t('Share')}><Share2 size={16} /></button>
        </div>
      )}
      {d.onThisDay?.length > 0 && (
        <div className="daily__otd">
          <small>{t('On this day')}</small>
          {d.onThisDay.slice(0, 3).map((x, i) => (
            <Link key={i} to={x.film ? `/star/${encodeURIComponent(x.star.id)}` : `/star/${encodeURIComponent(x.star.id)}`} className="daily__row">
              <Avatar src={x.star.image} name={x.star.name} size={30} />
              <span>{x.kind === 'birthday' ? <Cake size={13} /> : <Clapperboard size={13} />} {x.text}</span>
            </Link>
          ))}
        </div>
      )}
      {d.news?.length > 0 && (
        <div className="daily__news">
          <small>{fan.registered ? t('Your top stories') : t('Top stories')}</small>
          {d.news.slice(0, 3).map((n) => (
            <button key={n.url} type="button" className="daily__row" onClick={() => openNews(nav, n, n.star)}>
              {n.image ? <img src={n.image} alt="" loading="lazy" /> : <Avatar src={n.star?.image} name={n.star?.name || ''} size={30} />}
              <span>{n.title}</span><ChevronRight size={14} />
            </button>
          ))}
        </div>
      )}
      <Link to="/leaders" className="daily__leaders"><Trophy size={15} /> {t('Leaderboards: top fans, club wars, cities')} <ChevronRight size={14} /></Link>
      {card && s && <CardSheet title={t('Star of the day')} onClose={() => setCard(false)} text={`Today's StarLoop star of the day: ${s.name} ⭐`} url={`${location.origin}/star/${encodeURIComponent(s.id)}`}
        make={() => drawCard({ eyebrow: 'Star of the day', image: s.imageOriginal || s.image, title: s.name, sub: s.description || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }), footer: 'Follow on StarLoop' })} />}
    </section>
  );
}
