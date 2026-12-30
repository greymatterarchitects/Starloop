import AuthSheet from '../components/AuthSheet.jsx';
import VideoField from '../components/VideoField.jsx';
import { createPortal } from 'react-dom';
import { sized } from '../img.js';
import { useCity } from '../location.js';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, CalendarClock, Flame, IndianRupee, Camera, Check, Clapperboard, MapPin, Megaphone, MessageCircle, Palette, PartyPopper, Plus, Share2, Star, Ticket, Trophy, Users, X } from 'lucide-react';
import { timeAgo, useApi } from '../api.js';
import { fanGet, peekFan, fanPost, readImage, useFan } from '../fan.js';
import { Avatar, BottomNavHome, ErrorNote, Skel, Verified } from '../components/ui.jsx';
import { useStory } from '../components/StoryViewer.jsx';
import FeedCard from '../components/FeedCard.jsx';
import { shareLink } from '../share.js';
import { t, useT } from '../i18n.js';
import BirthdayWall from '../components/BirthdayWall.jsx';
import ClubZone from '../components/ClubZone.jsx';
const ShareSheet = lazy(() => import('../components/ShareSheet.jsx'));
const ReelMaker = lazy(() => import('../components/ReelMaker.jsx'));

const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n));
const enc = encodeURIComponent;

function useFanData(url, deps = []) {
  const [data, setData] = useState(() => peekFan(url));
  const [error, setError] = useState('');
  const load = useCallback(() => (url ? fanGet(url).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)) : Promise.resolve()), [url, ...deps]);
  useEffect(() => { setData(peekFan(url)); load(); }, [load]);
  return [data, load, error];
}

export default function StarClub() {
  const [zoneOpen, setZoneOpen] = useState(() => /[?&](zone|squad)=/.test(location.search) || localStorage.getItem('starloop:zoneOpen') === '1');
  const ZoneToggle = () => <button type="button" className="zone-toggle" aria-expanded={zoneOpen} onClick={() => { localStorage.setItem('starloop:zoneOpen', zoneOpen ? '0' : '1'); setZoneOpen(!zoneOpen); }}><span>🔥 Fan zone · wars, squads, contests</span><span>{zoneOpen ? '▲' : '▼'}</span></button>;
  const { id } = useParams();
  const nav = useNavigate();
  useT();
  const { openStory } = useStory();
  const fan = useFan();
  const star = useApi(`/api/stars/${enc(id)}`, 30 * 60_000);
  const s = star.data;
  const [club, reload] = useFanData(`/api/fans/club/${enc(id)}`, [fan.id]);
  useEffect(() => { const t = setInterval(reload, 20000); return () => clearInterval(t); }, [reload]);
  const news = useApi(s ? `/api/news?q=${enc(s.newsQuery)}&name=${enc(s.fullName)}&alias=${enc(s.name)}&limit=24&star=${enc(s.id)}` : null);
  const [tab, setTab] = useState('all');
  const [composer, setComposer] = useState(false);
  const [composerKind, setComposerKind] = useState('post');
  const [need, setNeed] = useState(null);
  const [err, setErr] = useState('');
  const [sharing, setSharing] = useState(false);
  const [reel, setReel] = useState(false);
  const [viewPhoto, setViewPhoto] = useState(null);
  // Rank alerts link here with ?share=rank: open the fan card ready to share.
  const [params, setParams] = useSearchParams();
  useEffect(() => { if (params.get('share') === 'rank' && club?.myRank) { setSharing(true); params.delete('share'); setParams(params, { replace: true }); } }, [club?.myRank]);

  const meta = s ? { starName: s.name, starImage: s.image } : {};
  // "Fight back" from an overtaken alert: open the composer straight away.
  useEffect(() => { if (params.get('fight')) { params.delete('fight'); setParams(params, { replace: true }); setTimeout(() => { setComposerKind('post'); if (fan.registered) setComposer(true); }, 300); } }, []);
  const act = async (fn) => {
    setErr('');
    if (!fan.registered) return setNeed(() => fn);
    try { await fn(); await reload(); } catch (e) { if (e.status === 401) setNeed(() => fn); else setErr(e.message); }
  };
  const toggleFollow = () => act(() => fanPost(`/api/fans/club/${enc(id)}/follow`, meta));
  const toggleJoin = () => act(() => fanPost(`/api/fans/club/${enc(id)}/join`, meta));
  const openComposer = () => act(async () => { setComposerKind('post'); setComposer(true); });

  const rating = s ? Math.max(1, Math.min(5, Math.round(s.score / 2))) : 0;
  const handle = s ? `${s.name} Fan Club` : '';
  const fanPosts = club?.posts || [];
  const starCard = s ? { id: s.id, name: s.name, fullName: s.fullName, image: s.image, credit: s.credit, industry: s.industry, role: s.role } : null;
  // Backup to the server's de-duplication: one card per link and per headline.
  const seenNews = new Set();
  const newsPosts = (news.data || []).filter((n) => { const h = String(n.title || '').toLowerCase().replace(/\W+/g, ' ').trim(); if (seenNews.has(n.url) || seenNews.has(h)) return false; seenNews.add(n.url); seenNews.add(h); return true; })
    .map((n) => ({ type: 'news', key: n.url, ...n, star: starCard, following: !!club?.following, at: n.publishedAt }));
  const fanItems = fanPosts.map((p) => ({ type: 'fan', key: p.id, post: p, at: p.at }));
  const allItems = [...fanItems, ...newsPosts].sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const photos = [...fanPosts.filter((p) => p.image).map((p) => ({ key: p.id, src: p.image, href: null, by: p.user?.name }))]; // fans' own photos only (publishers' news photos are not republished)

  return (
    <div className="page page--club">
      <header className="club-hero">
        <button className="club-hero__btn" onClick={() => nav(-1)} aria-label="Back"><ArrowLeft size={20} /></button>
        <Link className="club-hero__btn" to={`/chat/${s?.industry || 'all'}`} aria-label="Fan chat"><MessageCircle size={19} /></Link>
      </header>

      <section className="club-sheet">
        <button className="club-avatar" onClick={() => s && openStory(s)} aria-label="View stories">
          <span className="ring ring--sunset">{s ? <Avatar src={s.image} name={s.name} size={88} priority /> : <Skel w={92} h={92} r={99} />}</span>
        </button>
        <div className="club-stats">
          {/* A new club shows an invitation instead of a bare 0. */}
          <div>{!club ? <><b>–</b><small>{t('Followers')}</small></> : club.followers ? <><b>{compact(club.followers)}</b><small>{t('Followers')}</small></> : <><b>✨</b><small>{t('Be the first follower')}</small></>}</div>
          <div>{!club ? <><b>–</b><small>{t('Club members')}</small></> : club.members ? <><b>{compact(club.members)}</b><small>{t('Club members')}</small></> : <><b>🎟️</b><small>{t('Be the first member')}</small></>}</div>
        </div>
        <RatingTicket star={s} club={club} />
        <h1 className="club-handle">{s ? <>{handle}</> : <Skel w={120} h={16} />}</h1>
        {s && <p className="club-role">{s.role} · {s.industryLabel}</p>}
        {club?.champion && <p className="champion"><Trophy size={13} /> Battle champion · beat {club.champion.against} last week</p>}
        <p className="club-bio">{s ? s.bio || s.description : <Skel h={30} />}</p>
        {s?.bio && s.wikiUrl && <a className="photo-credit club-bio__src" href={s.wikiUrl} target="_blank" rel="noopener noreferrer">Bio: Wikipedia · CC BY-SA 4.0</a>}
        {s && <p className="club-disclaimer">Unofficial Fan Club · Community-run and not affiliated with or endorsed by {s.fullName || s.name}.</p>}
        <div className="club-actions">
          <button className={`club-btn club-btn--primary ${club?.following ? 'is-on' : ''}`} onClick={toggleFollow}>{club?.following ? t('Following') : t('Follow')}</button>
          <button className={`club-btn ${club?.joined ? 'is-on' : ''}`} onClick={toggleJoin}>{club?.joined ? t('Joined ✓') : t('Join Club')}</button>
        </div>
        {s && (
          <div className="club-share-row">
            <button type="button" className="share-chip club-share" onClick={() => setSharing(true)}>
              <Share2 size={14} /> {club?.myRank ? t('Share my #{n} fan card', { n: club.myRank }) : t('Share fan card')}
            </button>
            <button type="button" className="share-chip club-share" onClick={() => setReel(true)}><Clapperboard size={14} /> {t('Make a fan reel')}</button>
          </div>
        )}
        {reel && s && <Suspense fallback={null}><ReelMaker star={s} onClose={() => setReel(false)} /></Suspense>}
        {err && <p className="error-note">{err}</p>}
        <ErrorNote error={star.error} />
        {sharing && s && (
          <Suspense fallback={null}>
            <ShareSheet
              onClose={() => setSharing(false)}
              filename={`starloop-${s.id}.png`}
              card={club?.myRank
                ? { eyebrow: `${s.name} Top Fans`, image: s.image, big: `#${club.myRank}`, title: `I'm ${s.name}'s #${club.myRank} fan`, sub: `${club.myPoints} fan points · ${compact(club.members)} club members`, footer: 'Beat my rank on StarLoop' }
                : { eyebrow: 'Fan club', image: s.image, title: `I'm a proud ${s.name} fan`, sub: club?.members ? `Join ${compact(club.members)} fans in the club` : 'Be one of the first fans in the club', footer: 'Join me on StarLoop' }}
              text={club?.myRank ? `I'm ${s.name}'s #${club.myRank} fan on StarLoop! Can you beat me?` : `Join ${s.name}'s fan club on StarLoop!`}
              url={shareLink(club?.myRank ? 'fan' : 'star', s.id, club?.myRank ? { rank: club.myRank } : {})}
            />
          </Suspense>
        )}

        <div className="club-tools">
          <ReleaseCard starId={id} star={s} fan={fan} act={act} onParty={() => nav(`/party/${enc(id)}`)} />
        </div>
        {s && <BirthdayWall star={s} fan={fan} act={act} />}
        {s && <ZoneToggle />}
        {s && zoneOpen && <ClubZone starId={id} star={s} fan={fan} act={act} photos={photos.filter((p) => !p.href).map((p) => p.src).concat(photos.filter((p) => p.href).map((p) => p.src))} onCompose={(k) => act(async () => { setComposerKind(k); setComposer(true); })} />}

        {club?.artTop?.length > 0 && (
          <>
            <h2 className="club-sec"><Palette size={15} /> {t('Fan Art of the Week')}</h2>
            <div className="art-top">
              {club.artTop.map((p, i) => (
                <Link key={p.id} to={`/fan/${p.user?.id}`} className="art-top__item">
                  <img src={p.image} alt="" loading="lazy" />
                  <em className="art-top__rank">#{i + 1}</em>
                  <span className="glass-chip art-top__by">{p.user?.name} · {p.artVotes} {p.artVotes === 1 ? "vote" : "votes"}</span>
                </Link>
              ))}
            </div>
          </>
        )}

        <h2 className="club-sec">{t('Top Fans')}</h2>
        <div className="topfans">
          <button className="topfan" onClick={openComposer}>
            <span className="topfan__ring topfan__ring--you"><Avatar src={fan.me.avatar} name={fan.me.name || 'You'} size={50} /><i><Plus size={12} strokeWidth={3} /></i></span>
            <span>{t('You')}</span>
          </button>
          {(club?.topFans || []).map((f, i) => (
            <Link key={f.user.id} to={`/fan/${f.user.id}`} className="topfan" title={`${f.points} pts · ${f.posts} posts · ${f.campaigns} campaigns · ${f.comments} comments · ${f.shares} shares`}>
              <span className={`topfan__ring ${i < 3 ? `topfan__ring--${i + 1}` : ''}`}><Avatar src={f.user.avatar} name={f.user.name} size={50} /><em>{f.points}</em></span>
              <span>{f.user.name.split(' ')[0]}</span>
            </Link>
          ))}
          {club && [1, 2, 3].slice(club.topFans.length).map((n) => (
            <button key={`open-${n}`} type="button" className="topfan topfan--open" onClick={openComposer} title={t('Post, comment or check in to claim this spot')}>
              <span className={`topfan__ring topfan__ring--${n}`}><span className="topfan__slot"><Plus size={16} strokeWidth={2.6} /></span></span>
              <span>{t('#{n} spot', { n })}</span>
            </button>
          ))}
        </div>

        <nav className="club-tabs">
          {[['all', t('All')], ['photos', t('Photos')], ['fans', t('By Fans')]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
      </section>

      {need && <AuthSheet fan={fan} onClose={() => setNeed(null)} onDone={async () => { const fn = need; setNeed(null); try { await fn(); await reload(); } catch (e) { setErr(e.message); } }} />}
      {composer && <Composer starId={id} meta={meta} initialKind={composerKind} onClose={() => setComposer(false)} onPosted={() => { setComposer(false); setTab('fans'); reload(); }} />}

      <div className="club-feed">
        {viewPhoto && createPortal(
          <div className="photo-view" onClick={() => setViewPhoto(null)} role="dialog" aria-label="Photo">
            <img src={sized(viewPhoto.src, 500)} onError={(e) => { if (e.currentTarget.dataset.fb !== '1') { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = viewPhoto.src; } }} alt="" referrerPolicy="no-referrer" />
            {viewPhoto.by && <small>Photo: {viewPhoto.by}</small>}
          </div>, document.body)}
        {tab === 'photos' && (
          <div className="photo-grid">
            {photos.length === 0 && <p className="empty">No photos yet.</p>}
            {photos.map((p, i) => (
              <button type="button" key={p.key} className={`photo-grid__cell ${i % 5 === 0 ? 'is-big' : ''}`} onClick={() => setViewPhoto(p)}>
                <img src={sized(p.src, 165)} onError={(e) => { if (e.currentTarget.dataset.fb !== '1') { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = p.src; } }} alt="" loading="lazy" referrerPolicy="no-referrer" />
                {p.by && <em className="glass-chip photo-grid__by">{p.by}</em>}
              </button>
            ))}
          </div>
        )}
        {tab === 'fans' && (
          <>
            <button className="compose-cta" onClick={openComposer}>
              <Avatar src={fan.me.avatar} name={fan.me.name || 'You'} size={34} /><span>Post or start a campaign for {s?.name || 'this star'}…</span><Camera size={18} />
            </button>
            {fanPosts.length === 0 && <p className="empty">No fan posts yet. Be the first!</p>}
            {fanItems.map((it) => <FeedCard key={it.key} item={it} fan={fan} onChange={reload} requireFan={act} />)}
          </>
        )}
        {tab === 'all' && (
          <>
            {news.loading && !news.data && <Skel h={240} r={26} />}
            {allItems.map((it) => <FeedCard key={it.key} item={it} fan={fan} onChange={reload} requireFan={act} />)}
          </>
        )}
      </div>
      <BottomNavHome />
    </div>
  );
}

/* ---------- Release countdown + check-ins ---------- */
function useCountdown(date) {
  const [t, setT] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setT(Date.now()), 1000); return () => clearInterval(i); }, []);
  if (!date) return null;
  const ms = new Date(`${date}T00:00:00+05:30`).getTime() - t;
  if (ms <= 0) return null;
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4), sec = Math.floor((ms % 6e4) / 1e3);
  return { d, h, m, s: sec };
}

function ReleaseCard({ starId, star, fan, act, onParty }) {
  const [rel, load] = useFanData(`/api/fans/club/${enc(starId)}/release`, [fan.id]);
  const film = rel?.film;
  const cd = useCountdown(film?.date);
  const [pickRating, setPickRating] = useState(false);
  const [fdfsShare, setFdfsShare] = useState(null); // null | { photo? }
  const selfie = useRef(null);
  const released = film && film.date && !cd;
  const mine = rel?.mine;
  const { city } = useCity();
  const [cdShare, setCdShare] = useState(false);
  const [review, setReview] = useState('');
  const [stars, setStars] = useState(0);
  const [box, setBox] = useState(null);
  const theatre = useRef(null);
  const [checkinMsg, setCheckinMsg] = useState('');
  useEffect(() => { fetch(`/api/fans/club/${enc(starId)}/boxoffice`).then((r) => r.json()).then((j) => setBox(j.boxOffice || null)).catch(() => {}); }, [starId]);
  const nearRelease = film?.date && (() => { const d = (new Date(`${film.date}T00:00:00+05:30`) - Date.now()) / 864e5; return d <= 1 && d >= -3; })();
  const theatreCheckin = async (file) => act(async () => {
    const image = await readImage(file, 1280);
    await fanPost(`/api/fans/club/${enc(starId)}/release/${film.qid}/photo`, { image });
    setCheckinMsg(t('Checked in from the theatre! Your photo is in the club feed.'));
    await load();
  });
  const check = (status, rating) => act(async () => { await fanPost(`/api/fans/club/${enc(starId)}/release/${film.qid}`, { status, rating, city: city || '' }); await load(); setPickRating(false); });

  if (!rel) return <div className="release release--loading"><Skel h={88} r={20} /></div>;
  if (!film) return <div className="release release--none"><CalendarClock size={18} /><span>{t('No upcoming release announced yet')}</span></div>;
  return (
    <div className="release">
      <div className="release__poster">{film.poster ? <img src={sized(film.poster, 90)} onError={(e) => { if (e.currentTarget.dataset.fb !== '1') { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = film.poster; } }} alt={film.title} referrerPolicy="no-referrer" /> : <Clapperboard size={26} />}</div>
      <div className="release__body">
        <small className="release__kicker">{released ? t('Now in cinemas') : film.date ? t('Next release') : t('Announced')}</small>
        <Link to={`/film/${film.qid}`} className="release__title"><b>{film.title}</b></Link>
        {cd ? (
          <span className="release__cd">{[['d', cd.d], ['h', cd.h], ['m', cd.m], ['s', cd.s]].map(([k, v]) => <span key={k}><b>{String(v).padStart(2, '0')}</b><i>{k}</i></span>)}</span>
        ) : (
          <small className="release__date">{film.date ? new Date(film.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date to be announced'}</small>
        )}
        <span className="release__stats">
          <span><Users size={12} /> {t('{n} going', { n: rel.going })}</span>
          <span><Ticket size={12} /> {t('{n} watched', { n: rel.watched })}</span>
          {rel.rating && <span><Star size={12} fill="#f4b400" color="#e0a100" /> {rel.rating} ({rel.ratings})</span>}
        </span>
        {rel.hype && (
          <div className={`hype hype--${rel.hype.score >= 60 ? 'hot' : 'warm'}`} title={t('Hype from fans going, FDFS, club posts and club size')}>
            <span className="hype__label"><Flame size={12} /> {t('Hype')} · {t(rel.hype.label)}</span>
            <span className="hype__bar"><i style={{ width: `${Math.max(4, rel.hype.score)}%` }} /></span>
            <b>{rel.hype.score}</b>
          </div>
        )}
        {box && <small className="release__box"><BarChart3 size={12} /> {t('Box office')} · {box.title}: {box.currency === 'INR' ? <><IndianRupee size={11} />{(box.amount / 1e7).toFixed(box.amount >= 1e9 ? 0 : 1)} cr</> : `${box.currency === 'USD' ? '$' : box.currency + ' '}${(box.amount / 1e6).toFixed(1)}M`} <i>({t('reported')})</i></small>}
        <div className="release__actions">
          <button className={mine?.status === 'going' ? 'is-on' : ''} onClick={() => check(mine?.status === 'going' ? 'none' : 'going')}>{mine?.status === 'going' ? <><Check size={13} /> {t('Going')}</> : t('I’m going')}</button>
          {(released || !film.date) && <button className={mine?.status === 'watched' ? 'is-on' : ''} onClick={() => setPickRating((v) => !v)}>{mine?.status === 'watched' ? <><Check size={13} /> {t('Watched it')} {mine.rating ? `· ${mine.rating}★` : ''}</> : t('Watched it')}</button>}
        </div>
        {film.date && (
          <div className="fdfs">
            <span className="fdfs__count"><Ticket size={12} /> {t('{n} in the FDFS gang', { n: rel.fdfs || 0 })}</span>
            {rel.cities?.length > 0 && <span className="fdfs__cities">{rel.cities.map((x) => <span key={x.city}><MapPin size={11} /> {x.city} <b>{x.n}</b></span>)}</span>}
            <div className="fdfs__actions">
              {mine?.status === 'going' && !released && <button type="button" className="share-chip" onClick={() => setFdfsShare({})}><Share2 size={13} /> {t("I'm going FDFS")}</button>}
              {cd && <button type="button" className="share-chip" onClick={() => setCdShare(true)}><Share2 size={13} /> {t('Share countdown')}</button>}
              <button type="button" className="share-chip" onClick={() => selfie.current.click()}><Camera size={13} /> {t('Theatre selfie frame')}</button>
              {mine && nearRelease && !mine.photo && <button type="button" className="share-chip share-chip--hot" onClick={() => theatre.current.click()}><Ticket size={13} /> {t('Check in from the theatre')}</button>}
            </div>
            <input ref={theatre} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) theatreCheckin(f); }} />
            {checkinMsg && <small className="release__ok">{checkinMsg}</small>}
            <input ref={selfie} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setFdfsShare({ photo: await readImage(f, 1600) }); }} />
          </div>
        )}
        {cdShare && star && cd && (
          <Suspense fallback={null}>
            <ShareSheet
              onClose={() => setCdShare(false)}
              filename={`starloop-countdown-${film.qid}.png`}
              card={{ eyebrow: fan.me?.name ? `${fan.me.name}'s countdown` : 'Countdown', image: film.poster || star.image, big: `${cd.d}`, title: `${cd.d === 1 ? 'day' : 'days'} to ${film.title}`, sub: `${star.name} · ${rel.going} fans going${rel.cities?.[0] ? ` · ${rel.cities[0].city} leads` : ''}`, footer: 'Join the FDFS gang on StarLoop' }}
              text={`${cd.d} days to ${film.title}! 🎬 ${rel.going} fans are going. Join the FDFS gang:`}
              url={shareLink('fdfs', star.id, { film: film.title })}
            />
          </Suspense>
        )}
        {fdfsShare && star && (
          <Suspense fallback={null}>
            <ShareSheet
              onClose={() => setFdfsShare(null)}
              filename={`starloop-fdfs-${film.qid}.png`}
              card={fdfsShare.photo
                ? { eyebrow: released ? 'First day first show' : 'FDFS loading', photo: fdfsShare.photo, image: star.image, title: film.title, sub: `${star.name} · ${new Date(film.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`, footer: 'FDFS gang on StarLoop' }
                : { eyebrow: 'Going FDFS', image: film.poster || star.image, big: cd ? `${cd.d}d` : undefined, title: `I'm going first day first show for ${film.title}`, sub: `${rel.going} fans are going. Join the FDFS gang!`, footer: 'Count down on StarLoop' }}
              text={fdfsShare.photo ? `FDFS for ${film.title}! 🎬` : `Going FDFS for ${film.title}${cd ? ` in ${cd.d} days` : ''}! Who's coming?`}
              url={shareLink('fdfs', star.id, { film: film.title })}
            />
          </Suspense>
        )}
        {released && <button className="release__party" onClick={onParty}><PartyPopper size={14} /> {t('Join the watch party')}</button>}
        {!released && film.date && (nearRelease ? <button className="release__party" onClick={onParty}><PartyPopper size={14} /> {t('Join the FDFS live room')}</button>
          : <small className="release__partynote"><PartyPopper size={11} /> {t('FDFS live room opens the day before release')}</small>)}
        {pickRating && (
          <div className="release__rate">
            <div>{[1, 2, 3, 4, 5].map((r) => <button key={r} onClick={() => setStars(r)} aria-label={`${r} stars`}><Star size={22} fill={(stars || mine?.rating || 0) >= r ? '#f4b400' : 'none'} color="#e0a100" /></button>)}</div>
            <textarea className="sheet__input" rows={2} maxLength={280} value={review} onChange={(e) => setReview(e.target.value)} placeholder={t('Your review in a line (optional)')} />
            <button type="button" className="club-btn club-btn--primary" disabled={!(stars || mine?.rating)} onClick={() => act(async () => { await fanPost(`/api/fans/club/${enc(starId)}/release/${film.qid}`, { status: 'watched', rating: stars || mine?.rating, review, city: city || '' }); await load(); setPickRating(false); })}>{t('Post rating')}</button>
          </div>
        )}
      </div>
    </div>
  );
}

const CONTEST_KINDS = ['art', 'meme', 'edit'];
function Composer({ starId, meta, onClose, onPosted, initialKind = 'post' }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState(initialKind);
  const [goal, setGoal] = useState(100);
  const [title, setTitle] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [image, setImage] = useState(null);
  const [video, setVideo] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef();
  const submit = async (e) => {
    e.preventDefault();
    if (uploading) return setErr('Wait for the video to finish uploading');
    if (kind === 'campaign' && !title.trim()) return setErr('Give your campaign a title');
    if (kind === 'campaign' && !(Number(goal) >= 2)) return setErr('Set a goal of at least 2 fans');
    if (CONTEST_KINDS.includes(kind) && !image) return setErr(kind === 'meme' ? 'Add your meme image first' : kind === 'edit' ? 'Add your edit (image or poster) first' : 'Add your poster, edit or artwork first');
    setBusy(true); setErr('');
    try {
      await fanPost(`/api/fans/club/${enc(starId)}/posts`, { text, kind, image, video, title, goal: Number(goal), endsAt: endsAt || null, ...meta });
      onPosted();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="sheet" onClick={onClose}>
      <form className="sheet__panel" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <header><b>New in {meta.starName}’s club</b><button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        <div className="seg seg--wide">
          <button type="button" className={kind === 'post' ? 'is-active' : ''} onClick={() => setKind('post')}>Post</button>
          <button type="button" className={kind === 'campaign' ? 'is-active' : ''} onClick={() => setKind('campaign')}><Megaphone size={13} /> Campaign</button>
          <button type="button" className={kind === 'art' ? 'is-active' : ''} onClick={() => setKind('art')}><Palette size={13} /> Fan art</button>
          <button type="button" className={kind === 'meme' ? 'is-active' : ''} onClick={() => setKind('meme')}>😂 Meme</button>
          <button type="button" className={kind === 'edit' ? 'is-active' : ''} onClick={() => setKind('edit')}><Clapperboard size={13} /> Edit</button>
        </div>
        {kind === 'campaign' && <input className="campaign-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Campaign title, e.g. 500 fans for the FDFS" />}
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={4} autoFocus
          placeholder={kind === 'campaign' ? 'Describe the campaign: what it’s for, why it matters, and how fans can help…' : `Say something about ${meta.starName}…`} />
        {kind === 'campaign' && (
          <div className="sheet__row">
            <label>Goal (fans)<input type="number" min="2" max="1000000" value={goal} onChange={(e) => setGoal(e.target.value)} /></label>
            <label>Ends (optional)<input type="date" value={endsAt} min={new Date(Date.now() + 864e5).toISOString().slice(0, 10)} onChange={(e) => setEndsAt(e.target.value)} /></label>
          </div>
        )}
        {image && <span className="sheet__preview"><img src={image} alt="" /><button type="button" onClick={() => setImage(null)} aria-label="Remove photo"><X size={14} /></button></span>}
        {video && <VideoField value={video} onChange={setVideo} />}
        {err && <p className="error-note">{err}</p>}
        <footer>
          <button type="button" className="sheet__icon" onClick={() => file.current.click()}><Camera size={18} /> Photo</button>
          {!video && !CONTEST_KINDS.includes(kind) && <VideoField value={null} onChange={setVideo} onBusy={setUploading} onError={setErr} />}
          <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { try { setImage(await readImage(e.target.files[0])); } catch (x) { setErr(x.message); } }} />
          <button className="club-btn club-btn--primary" disabled={busy || uploading || (!text.trim() && !image && !video)}>{busy ? 'Posting…' : kind === 'campaign' ? 'Launch' : CONTEST_KINDS.includes(kind) ? 'Enter contest' : 'Post'}</button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}

/* ---------- Sign up / log in ---------- */
// The sign-up / log-in sheet lives in its own component; exported here too so existing imports keep working.
export { AuthSheet };export const JoinSheet = AuthSheet;

/* Star rating as a holographic admission ticket (popularity from this week's Wikipedia readers). */
function RatingTicket({ star, club }) {
  const serial = star ? String(Math.abs([...star.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))).slice(0, 6).padStart(6, '0') : '000000';
  const rank = club?.clubRank;
  return (
    <div className="ticket" title="Club rank by number of members">
      <div className="ticket__stub">
        <small>Club rank</small>
        <b>{!club ? '–' : rank ? `#${rank}` : 'New'}</b>
        <i>{rank && club.clubCount ? `of ${club.clubCount}` : 'by members'}</i>
      </div>
      <div className="ticket__main">
        <span className="ticket__top"><em>Worldwide</em><em>Week pass</em></span>
        <span className="ticket__count">
          <b>{!club ? '–' : compact(club.members || 0)}</b>
          <small>{club?.members === 1 ? 'member' : 'members'}</small>
        </span>
        <span className="ticket__bottom"><em>{star ? star.industryLabel : ''} · Trending</em><span className="ticket__barcode" aria-hidden />{serial}</span>
      </div>
      <span className="ticket__admit">Admit one</span>
    </div>
  );
}
