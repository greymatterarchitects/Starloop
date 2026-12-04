import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Camera, Crown, GraduationCap, Image as ImageIcon, Lock, MapPin, Newspaper, Plus, Share2, Swords, Trophy, UserPlus, Users } from 'lucide-react';
import { fanGet, fanPost, peekFan } from '../fan.js';
import { useCity } from '../location.js';
import { sized } from '../img.js';
import { Avatar } from './ui.jsx';
import CardSheet from './CardSheet.jsx';
import { drawCard, shareOut } from '../share.js';
import { useT } from '../i18n.js';

const enc = encodeURIComponent;
const TABS = [['war', Swords, 'Club war'], ['city', MapPin, 'My city'], ['college', GraduationCap, 'College'], ['squad', Users, 'Squad'], ['contests', Trophy, 'Contests'], ['album', ImageIcon, 'Album'], ['week', Newspaper, 'This week']];
const left = (iso) => { const h = Math.max(0, Math.round((new Date(iso) - Date.now()) / 3600_000)); return h >= 48 ? `${Math.round(h / 24)}d left` : `${h}h left`; };

/** Star page → Fan zone: club wars, city & college ranks, squads, weekly contests, photo album, weekly recap. */
export default function ClubZone({ starId, star, fan, act, photos = [], onCompose }) {
  const url = `/api/fans/club/${enc(starId)}/zone`;
  const [z, setZ] = useState(() => peekFan(url));
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some(([k]) => k === params.get('zone')) ? params.get('zone') : 'war'));
  const box = useRef();
  const { t } = useT();
  const load = useCallback(() => fanGet(url).then(setZ).catch(() => {}), [url, fan.id]);
  useEffect(() => { load(); const i = setInterval(load, 60_000); return () => clearInterval(i); }, [load]);
  useEffect(() => {
    if (params.get('zone') || params.get('squad')) {
      if (params.get('squad')) setTab('squad');
      setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
      params.delete('zone'); setParams(params, { replace: true });
    }
  }, []);
  const run = (fn) => act(async () => { await fn(); await load(); });
  if (!z) return <div className="zone zone--loading" />;

  return (
    <section className="zone" ref={box}>
      <header className="zone__head">
        <b>{t('Fan zone')}</b>
        {z.me && <span className="zone__me">#{z.me.rank} · {t('Top {n}%', { n: z.me.pct })}{z.me.week > 0 && ` · +${z.me.week} ${t('this week')}`}</span>}
      </header>
      <nav className="zone__tabs" role="tablist">
        {TABS.map(([k, I, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}><I size={14} /> {t(l)}</button>)}
      </nav>
      <div className="zone__panel">
        {tab === 'war' && <War z={z} t={t} star={star} />}
        {tab === 'city' && <Local kind="city" data={z.city} star={star} t={t} onSet={(v) => run(() => fanPost(`/api/fans/club/${enc(starId)}/cities`, { city: v }))} />}
        {tab === 'college' && <Local kind="college" data={z.college} star={star} t={t} onSet={(v) => run(() => fanPost(`/api/fans/club/${enc(starId)}/college`, { college: v }))} />}
        {tab === 'squad' && <Squad z={z} starId={starId} star={star} fan={fan} run={run} t={t} joinId={params.get('squad')} clearJoin={() => { params.delete('squad'); setParams(params, { replace: true }); }} />}
        {tab === 'contests' && <Contests z={z} onCompose={onCompose} t={t} />}
        {tab === 'album' && <Album z={z} star={star} photos={photos} run={run} starId={starId} t={t} />}
        {tab === 'week' && <Week z={z} star={star} t={t} />}
      </div>
    </section>
  );
}

function War({ z, t, star }) {
  const w = z.war;
  if (!w) return <p className="zone__empty">{t('No rival this week. Clubs are paired every Monday by size — join and invite fans so your club gets a war next week!')}</p>;
  const total = Math.max(1, w.me.score + w.vs.score), pct = Math.round((w.me.score / total) * 100);
  const lead = w.me.score === w.vs.score ? t('Neck and neck!') : w.me.score > w.vs.score ? t('Your club is leading!') : t('Your club is behind. Post, comment and vote to fight back!');
  return (
    <div className="war">
      <div className="war__sides">
        <div className="war__side"><Avatar src={w.me.image || star?.image} name={w.me.name} size={58} /><b>{w.me.name}</b><strong>{w.me.score}</strong></div>
        <span className="war__vs">VS</span>
        <Link to={`/star/${enc(w.vs.id)}`} className="war__side"><Avatar src={w.vs.image} name={w.vs.name} size={58} /><b>{w.vs.name}</b><strong>{w.vs.score}</strong></Link>
      </div>
      <div className="war__bar"><i style={{ width: `${w.me.score + w.vs.score ? pct : 50}%` }} /></div>
      <p className="war__lead">{lead} <small>· {left(w.endsAt)}</small></p>
      <small className="zone__hint">{t('Every fan point your club earns this week counts: posts, comments, likes, votes, check-ins.')}</small>
    </div>
  );
}

function Local({ kind, data, star, t, onSet }) {
  const { city } = useCity();
  const [v, setV] = useState('');
  const [edit, setEdit] = useState(false);
  const isCity = kind === 'city';
  const label = isCity ? t('city') : t('college');
  const sug = isCity && city ? String(city).replace(/^Near\s+/i, '') : '';
  return (
    <div className="local">
      {data.mine && !edit ? (
        <div className="local__mine">
          {data.myRank ? <strong>#{data.myRank}</strong> : <strong>–</strong>}
          <span>{t('{name} fan in {place}', { name: star?.name || '', place: data.mine })}<small>{t('{n} fans here', { n: data.total })} · <button type="button" onClick={() => setEdit(true)}>{t('Change')}</button></small></span>
        </div>
      ) : (
        <form className="local__form" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onSet(v.trim()); setEdit(false); } }}>
          <input className="sheet__input" value={v} onChange={(e) => setV(e.target.value)} placeholder={isCity ? t('Your city') : t('Your college name')} maxLength={60} />
          <button className="club-btn club-btn--primary">{t('Join')}</button>
          {sug && !v && <button type="button" className="share-chip" onClick={() => setV(sug)}><MapPin size={12} /> {sug}</button>}
        </form>
      )}
      {data.fans.length > 0 && (
        <ol className="local__fans">
          {data.fans.map((f, i) => <li key={f.user.id}><span className={`local__rank r${i + 1}`}>{i + 1}</span><Link to={`/fan/${f.user.id}`}><span className={`frame frame--${f.user.frame || 'none'}`}><Avatar src={f.user.avatar} name={f.user.name} size={32} /></span>{f.user.name}</Link><em>{f.points} pts</em></li>)}
        </ol>
      )}
      <h5>{isCity ? t('Top cities') : t('Top colleges')}</h5>
      {data.groups.length ? (
        <div className="local__groups">
          {data.groups.map((g, i) => <div key={g.name} className={g.name === data.mine ? 'is-mine' : ''}><span>{i + 1}</span><b>{g.name}</b><i style={{ width: `${(g.fans / data.groups[0].fans) * 100}%` }} /><em>{g.fans}</em></div>)}
        </div>
      ) : <p className="zone__empty">{t('Be the first to put your {what} on the map!', { what: label })}</p>}
    </div>
  );
}

function Squad({ z, starId, star, fan, run, t, joinId, clearJoin }) {
  const [name, setName] = useState('');
  const [invite, setInvite] = useState(null);
  useEffect(() => { if (joinId) fanGet(`/api/fans/squads/${enc(joinId)}`).then(setInvite).catch(() => clearJoin()); }, [joinId]);
  const mine = z.squads.mine;
  const shareSquad = () => shareOut({ text: `Join my squad "${mine.name}" in ${star?.name}'s fan club on StarLoop!`, url: `${location.origin}/star/${enc(starId)}?squad=${mine.id}` });
  return (
    <div className="squad">
      {invite && !invite.mine && (
        <div className="squad__invite">
          <span><b>{invite.name}</b> {t('invited you to their squad')} · {invite.size}/{invite.max}</span>
          <button type="button" className="club-btn club-btn--primary" onClick={() => run(async () => { await fanPost(`/api/fans/squads/${enc(invite.id)}/join`); setInvite(null); clearJoin(); })}><UserPlus size={14} /> {t('Join squad')}</button>
        </div>
      )}
      {mine ? (
        <>
          <div className="squad__head"><b>{mine.name}</b><small>{mine.size}/{mine.max} · {mine.points} pts{mine.week ? ` · +${mine.week} ${t('this week')}` : ''}</small></div>
          <ol className="local__fans">
            {mine.members.map((m, i) => <li key={m.user.id}><span className={`local__rank r${i + 1}`}>{i + 1}</span><Link to={`/fan/${m.user.id}`}><Avatar src={m.user.avatar} name={m.user.name} size={32} />{m.user.name}{m.user.id === mine.owner && <Crown size={12} className="squad__crown" />}</Link><em>{m.points} pts</em></li>)}
          </ol>
          <div className="squad__actions">
            {mine.size < mine.max && <button type="button" className="club-btn club-btn--primary" onClick={shareSquad}><Share2 size={14} /> {t('Invite friends')}</button>}
            <button type="button" className="club-btn" onClick={() => confirm(t('Leave this squad?')) && run(() => fanPost(`/api/fans/squads/${enc(mine.id)}/leave`))}>{t('Leave')}</button>
          </div>
        </>
      ) : (
        <form className="local__form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(() => fanPost(`/api/fans/club/${enc(starId)}/squads`, { name: name.trim() })); }}>
          <input className="sheet__input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name your squad (up to 10 friends)')} maxLength={24} />
          <button className="club-btn club-btn--primary"><Plus size={14} /> {t('Create')}</button>
        </form>
      )}
      <h5>{t('Top squads')}</h5>
      {z.squads.top.length ? (
        <div className="local__groups">
          {z.squads.top.map((s, i) => <div key={s.id} className={s.mine ? 'is-mine' : ''}><span>{i + 1}</span><b>{s.name} <small>({s.size})</small></b><i style={{ width: `${(s.points / Math.max(1, z.squads.top[0].points)) * 100}%` }} /><em>{s.points}</em></div>)}
        </div>
      ) : <p className="zone__empty">{t('No squads yet. Start one and climb together!')}</p>}
    </div>
  );
}

function Contests({ z, onCompose, t }) {
  const rows = [['meme', t('Meme of the week'), t('Post a meme')], ['edit', t('Fan edit of the week'), t('Post your edit')], ['art', t('Fan art of the week'), t('Post fan art')]];
  return (
    <div className="contests">
      {rows.map(([k, title, cta]) => (
        <div key={k} className="contest">
          <header><b>{title}</b><button type="button" className="share-chip" onClick={() => onCompose(k)}><Camera size={12} /> {cta}</button></header>
          {z.contests[k].length ? (
            <div className="contest__row">
              {z.contests[k].map((p, i) => (
                <Link key={p.id} to={`/post/${p.id}`} className="contest__entry">
                  <img src={p.image} alt="" loading="lazy" /><span className={`contest__place p${i + 1}`}>{i + 1}</span>
                  <small>{p.user?.name} · {p.artVotes} {t('votes')}</small>
                </Link>
              ))}
            </div>
          ) : <p className="zone__empty">{t('No entries yet this week. Top 3 win a badge and the Artist frame!')}</p>}
        </div>
      ))}
    </div>
  );
}

function Album({ z, star, photos, run, starId, t }) {
  const pics = [star?.imageOriginal || star?.image, ...photos].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
  const slots = Array.from({ length: z.album.size }, (_, i) => pics[i % Math.max(1, pics.length)] || null);
  return (
    <div className="album">
      <p className="album__intro">{t('Unlock one {name} photo a day. Complete all {n} for the Album Complete badge.', { name: star?.name || '', n: z.album.size })}</p>
      <div className="album__grid">
        {slots.map((src, i) => (
          <span key={i} className={`album__slot ${i < z.album.unlocked ? 'is-open' : ''}`}>
            {src && <img src={sized(src, 165)} alt="" loading="lazy" referrerPolicy="no-referrer" />}
            {i >= z.album.unlocked && <Lock size={16} />}
            <em>{i + 1}</em>
          </span>
        ))}
      </div>
      <button type="button" className="club-btn club-btn--primary album__btn" disabled={!z.album.canUnlock && z.album.unlocked > 0} onClick={() => run(() => fanPost(`/api/fans/club/${enc(starId)}/album`))}>
        {z.album.unlocked >= z.album.size ? t('Album complete!') : z.album.canUnlock || z.album.unlocked === 0 ? t('Unlock today’s photo') : t('Next photo unlocks tomorrow')}
      </button>
    </div>
  );
}

function Week({ z, star, t }) {
  const w = z.weekly;
  const [card, setCard] = useState(false);
  const won = w.war && (w.war.me.score > w.war.vs.score ? 'won' : w.war.me.score < w.war.vs.score ? 'lost' : 'tied');
  const winners = Object.entries(w.winners).filter(([, p]) => p);
  return (
    <div className="week">
      <p className="week__intro">{t('Week of {d}', { d: new Date(w.week).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) })} · {w.points} {t('club points')} · {w.posts} {t('posts')}</p>
      {w.war && <div className={`week__war week__war--${won}`}><Swords size={15} /> {won === 'won' ? t('Won the club war vs {x}', { x: w.war.vs.name }) : won === 'lost' ? t('Lost the club war to {x}', { x: w.war.vs.name }) : t('Tied the club war with {x}', { x: w.war.vs.name })} <b>{w.war.me.score}–{w.war.vs.score}</b></div>}
      <h5>{t('Fans of the week')}</h5>
      {w.topFans.length ? (
        <div className="podium">
          {[1, 0, 2].map((i) => w.topFans[i] && (
            <Link key={w.topFans[i].user.id} to={`/fan/${w.topFans[i].user.id}`} className={`podium__spot p${i + 1}`}>
              <span className={`frame frame--${w.topFans[i].user.frame || 'sunset'}`}><Avatar src={w.topFans[i].user.avatar} name={w.topFans[i].user.name} size={i === 0 ? 62 : 48} /></span>
              <b>{w.topFans[i].user.name}</b><small>+{w.topFans[i].points}</small><i>{i + 1}</i>
            </Link>
          ))}
        </div>
      ) : <p className="zone__empty">{t('The weekly recap fills up as fans post, vote and comment.')}</p>}
      {winners.length > 0 && <>
        <h5>{t('Contest winners')}</h5>
        <div className="contest__row">{winners.map(([k, p]) => <Link key={k} to={`/post/${p.id}`} className="contest__entry"><img src={p.image} alt="" loading="lazy" /><small>{k === 'art' ? 'Art' : k === 'meme' ? 'Meme' : 'Edit'} · {p.user?.name}</small></Link>)}</div>
      </>}
      {w.topFans.length > 0 && <button type="button" className="share-chip" onClick={() => setCard(true)}><Share2 size={12} /> {t('Share the recap')}</button>}
      {card && <CardSheet title={t('Weekly recap')} onClose={() => setCard(false)} text={`This week in ${star?.name}'s fan club on StarLoop`} url={`${location.origin}/star/${enc(star?.id || '')}`}
        make={() => drawCard({ title: `${star?.name} · fans of the week`, list: w.topFans.map((f) => ({ name: f.user.name, image: f.user.avatar || star?.image, sub: `${f.points} points this week`, value: `+${f.points}` })), sub: w.war ? `Club war: ${w.war.me.score}–${w.war.vs.score} vs ${w.war.vs.name}` : 'Join the club on StarLoop', footer: 'Join the club on StarLoop' })} />}
    </div>
  );
}
