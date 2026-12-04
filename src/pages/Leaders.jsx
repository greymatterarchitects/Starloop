import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Crown, GraduationCap, MapPin, Share2, Swords, Trophy, Users } from 'lucide-react';
import { useApi } from '../api.js';
import { Avatar, BottomNavHome, Skel } from '../components/ui.jsx';
import CardSheet from '../components/CardSheet.jsx';
import { drawCard } from '../share.js';
import { useT } from '../i18n.js';

const TABS = [['fans', Crown, 'Top fans'], ['week', Trophy, 'This week'], ['wars', Swords, 'Club wars'], ['cities', MapPin, 'Cities'], ['colleges', GraduationCap, 'Colleges'], ['squads', Users, 'Squads']];

/** Leaderboards with faces (#80): all-time & weekly top fans, club wars, cities, colleges, squads. */
export default function Leaders() {
  const nav = useNavigate();
  const { t } = useT();
  const { data, loading } = useApi('/api/fans/leaders', 60_000);
  const [tab, setTab] = useState('fans');
  const [card, setCard] = useState(false);
  const d = data || {};
  const people = tab === 'fans' ? d.fans || [] : d.week || [];
  const daysLeft = d.endsAt ? Math.max(0, Math.ceil((new Date(d.endsAt) - Date.now()) / 864e5)) : null;

  return (
    <div className="page page--home leaders">
      <header className="leaders__top">
        <button className="club-hero__btn" onClick={() => nav(-1)} aria-label="Back"><ArrowLeft size={20} /></button>
        <h1>{t('Leaderboards')}</h1>
        <button className="club-hero__btn" onClick={() => setCard(true)} aria-label="Share" disabled={!d.fans?.length}><Share2 size={18} /></button>
      </header>
      <nav className="zone__tabs leaders__tabs">
        {TABS.map(([k, I, l]) => <button key={k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}><I size={14} /> {t(l)}</button>)}
      </nav>
      {loading && !data && <Skel h={260} r={24} />}

      {(tab === 'fans' || tab === 'week') && data && (
        people.length ? <>
          <div className="podium podium--big">
            {[1, 0, 2].map((i) => people[i] && (
              <Link key={people[i].user.id} to={`/fan/${people[i].user.id}`} className={`podium__spot p${i + 1}`}>
                {i === 0 && <Crown size={22} className="podium__crown" />}
                <span className={`frame frame--${people[i].user.frame || 'sunset'}`}><Avatar src={people[i].user.avatar} name={people[i].user.name} size={i === 0 ? 86 : 64} /></span>
                <b>{people[i].user.name}</b><small>{tab === 'week' ? `+${people[i].points}` : `${people[i].points} pts`}</small><i>{i + 1}</i>
              </Link>
            ))}
          </div>
          <ol className="lboard">
            {people.slice(3).map((p, i) => (
              <li key={p.user.id}><span className="lboard__n">{i + 4}</span>
                <Link to={`/fan/${p.user.id}`}><span className={`frame frame--${p.user.frame || 'none'}`}><Avatar src={p.user.avatar} name={p.user.name} size={40} /></span>
                  <span><b>{p.user.name}{p.user.superfan && ' ✓'}</b><small>{p.level ? `LV ${p.level}` : ''}{p.top ? ` · ${p.top.starName}` : ''}{p.user.title ? ` · ${p.user.title}` : ''}</small></span></Link>
                <em>{tab === 'week' ? `+${p.points}` : p.points}</em></li>
            ))}
          </ol>
          {tab === 'week' && daysLeft !== null && <p className="leaders__note">{t('Weekly board resets in {n} days', { n: daysLeft })}</p>}
        </> : <p className="zone__empty">{t('No fan points yet. Join a club, post and vote to get on the board!')}</p>
      )}

      {tab === 'wars' && data && (d.wars?.length ? (
        <div className="wars">{d.wars.map((w) => {
          const tot = Math.max(1, w.a.score + w.b.score);
          return (
            <div key={w.a.id} className="wars__row">
              <Link to={`/star/${encodeURIComponent(w.a.id)}`}><Avatar src={w.a.image} name={w.a.name} size={44} /><b>{w.a.name}</b><strong>{w.a.score}</strong></Link>
              <span className="war__vs">VS</span>
              <Link to={`/star/${encodeURIComponent(w.b.id)}`}><Avatar src={w.b.image} name={w.b.name} size={44} /><b>{w.b.name}</b><strong>{w.b.score}</strong></Link>
              <div className="war__bar"><i style={{ width: `${w.a.score + w.b.score ? (w.a.score / tot) * 100 : 50}%` }} /></div>
            </div>
          );
        })}{daysLeft !== null && <p className="leaders__note">{t('Wars end in {n} days', { n: daysLeft })}</p>}</div>
      ) : <p className="zone__empty">{t('Club wars start every Monday once clubs have members.')}</p>)}

      {['cities', 'colleges'].includes(tab) && data && ((d[tab] || []).length ? (
        <div className="local__groups local__groups--big">{d[tab].map((g, i) => <div key={g.name}><span>{i + 1}</span><b>{g.name}</b><i style={{ width: `${(g.fans / d[tab][0].fans) * 100}%` }} /><em>{g.fans}</em></div>)}</div>
      ) : <p className="zone__empty">{tab === 'cities' ? t('Pick your city in any star’s Fan zone to put it on the board.') : t('Add your college in any star’s Fan zone to put it on the board.')}</p>)}

      {tab === 'squads' && data && ((d.squads || []).length ? (
        <ol className="lboard">{d.squads.map((s, i) => (
          <li key={s.id}><span className="lboard__n">{i + 1}</span>
            <Link to={`/star/${encodeURIComponent(s.starId)}?zone=squad`}><span className="squad-faces">{s.faces.map((u) => <Avatar key={u.id} src={u.avatar} name={u.name} size={28} />)}</span>
              <span><b>{s.name}</b><small>{s.starName} · {s.size} fans</small></span></Link>
            <em>{s.points}</em></li>
        ))}</ol>
      ) : <p className="zone__empty">{t('No squads yet. Create one from any star’s Fan zone.')}</p>)}

      {card && <CardSheet title={t('Top fans')} onClose={() => setCard(false)} text="Top fans on StarLoop this week" url={`${location.origin}/leaders`}
        make={() => drawCard({ title: 'StarLoop top fans', list: (d.fans || []).slice(0, 5).map((p) => ({ name: p.user.name, image: p.user.avatar, sub: p.top ? `${p.top.starName} fan · LV ${p.level}` : `LV ${p.level}`, value: String(p.points) })), sub: 'Can you make the board?', footer: 'Join StarLoop' })} />}
      <BottomNavHome />
    </div>
  );
}
