import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronRight, Share2 } from 'lucide-react';
import { shareLink } from '../share.js';
import { useIndustry } from '../industry.js';
import { readCache, useApi, useLocal, writeCache } from '../api.js';
import { Avatar, StoryRing, BellButton, BottomNavHome, Chips, ErrorNote, Laurel, Logo, ProfileAvatar, Skel, Verified } from '../components/ui.jsx';
import LocationChip from '../components/LocationChip.jsx';
import { t, useT } from '../i18n.js';
import SearchBox from '../components/SearchBox.jsx';
import FeedCard from '../components/FeedCard.jsx';
import BattleCard from '../components/BattleCard.jsx';
import TrendTiles from '../components/TrendTiles.jsx';
import AuthSheet from '../components/AuthSheet.jsx';
import { fanGet, useFan } from '../fan.js';
import InstallPrompt from '../components/InstallPrompt.jsx';
const ShareSheet = lazy(() => import('../components/ShareSheet.jsx'));

export default function Home() {
  const { industry, setIndustry, chips } = useIndustry();
  useT();
  const [scope, setScope] = useState('india');
  const nav = useNavigate();
  const openClub = (s) => nav(`/star/${encodeURIComponent(s.id)}`);
  const stars = useApi(`/api/stars?industry=${industry}&scope=global&limit=40`);
  // Circle row: biggest fan bases (StarLoop followers, club members, then 12-month readership)
  const fanbase = useApi(`/api/fanbase?industry=${industry}&limit=16`);
  const fanList = fanbase.data?.stars?.length ? fanbase.data.stars : __HOME_HEADLINERS__[industry] || [];
  const ranked = useApi(`/api/stars?industry=${industry}&scope=${scope}&limit=5`);
  const [sharingTop, setSharingTop] = useState(false);
  const fan = useFan();
  const [feed, setFeed] = useState({ data: null, error: null });
  const feedHeading = useRef(null);
  const [feedVisible, setFeedVisible] = useState(false);
  const feedKey = `feed:${industry}:${fan.id || 'anon'}`;
  const loadFeed = useCallback(() => fanGet(`/api/fans/feed?industry=${industry}`)
    .then((data) => { writeCache(feedKey, data); setFeed({ key: feedKey, data, error: null }); })
    .catch((error) => setFeed((old) => old.key === feedKey && old.data ? old : { key: feedKey, data: readCache(feedKey), error: error.message })), [industry, feedKey]);
  useEffect(() => {
    if (feedVisible) return;
    if (!window.IntersectionObserver) { setFeedVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setFeedVisible(true);
    }, { rootMargin: '400px' });
    observer.observe(feedHeading.current);
    return () => observer.disconnect();
  }, [feedVisible]);
  useEffect(() => {
    if (!feedVisible) return;
    loadFeed();
    const timer = setInterval(loadFeed, 5 * 60_000);
    return () => clearInterval(timer);
  }, [feedVisible, loadFeed]);
  const feedData = feed.key === feedKey ? feed.data : readCache(feedKey);
  const [need, setNeed] = useState(null);
  const requireFan = async (fn) => { if (!fan.registered) return setNeed(() => fn); try { await fn(); } catch (e) { if (e.status === 401) setNeed(() => fn); } };
  const list = stars.data?.stars || [];

  return (
    <div className="page page--home">
      <header className="topbar">
        <Logo />
        <div className="topbar__mid"><LocationChip /></div>
        <div className="topbar__right">
          <BellButton />
          <ProfileAvatar />
        </div>
      </header>

      <SearchBox />

      <div className="stories">
        {fanList.length
          ? fanList.map((s) => (
              <StoryRing key={s.id} star={{ ...s, growthPct: undefined }} onClick={() => openClub(s)} />
            ))
          : Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="story-ring"><Skel w={66} h={66} r={99} /><Skel w={52} h={10} style={{ marginTop: 8 }} /></div>
            ))}
      </div>

      <Chips items={chips} value={industry} onChange={setIndustry} />

      <InstallPrompt />

      <TrendTiles stars={list.slice(0, 8)} />

      <section className="card trending">
        <div className="trending__head">
          <div>
            <h2>{t('Trending Stars')}</h2>
            <p title="Ranked from live Wikipedia page-view data for the last 7 days">{t('Real-time popularity across the film world')}</p>
          </div>
          <div className="trending__right">
            <div className="seg">
              <button className={scope === 'india' ? 'is-active' : ''} onClick={() => setScope('india')}>{t('India')}</button>
              <button className={scope === 'global' ? 'is-active' : ''} onClick={() => setScope('global')}>{t('Global')}</button>
            </div>
            <Link to={`/trending?industry=${industry}`} className="trending__see">{t('See All')} <ChevronRight size={16} /></Link>
          </div>
        </div>
        {ranked.data?.stars?.length >= 3 && <button type="button" className="share-chip trending__share" onClick={() => setSharingTop(true)}><Share2 size={13} /> {t("Share today's top 5")}</button>}
        {sharingTop && (
          <Suspense fallback={null}>
            <ShareSheet
              onClose={() => setSharingTop(false)}
              filename={`starloop-top5-${industry}-${new Date().toISOString().slice(0, 10)}.png`}
              card={{
                eyebrow: `${industry[0].toUpperCase()}${industry.slice(1)} · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
                title: 'Top 5 trending stars today',
                list: ranked.data.stars.slice(0, 5).map((x) => ({ name: x.name, image: x.image, sub: x.role || '', value: Number(x.score || 0).toFixed(1) })),
                sub: scope === 'india' ? 'Ranked by readers in Indian languages this week' : 'Ranked by live Wikipedia readership this week',
                footer: 'Live rankings on StarLoop',
              }}
              text={`🔥 Top 5 trending ${industry} stars today: ${ranked.data.stars.slice(0, 5).map((x, i) => `${i + 1}. ${x.name}`).join(', ')}. Full live ranking:`}
              url={shareLink('trending', industry)}
            />
          </Suspense>
        )}
        <ErrorNote error={ranked.error} />
        {(ranked.data?.stars?.slice(0, 3) || [null, null, null]).map((s, i) =>
          s ? (
            <button key={s.id} className="trow" onClick={() => openClub(s)}>
              <Laurel rank={s.rank} />
              <Avatar src={s.image} name={s.name} size={42} className="trow__av" />
              <span className="trow__who"><b>{s.name}</b><small>{s.role}</small></span>
              <span className="trow__bars">
                <Bar label={t('Trend Score')} value={s.trend} kind="trend" />
                <Bar label={t('Engagement')} value={s.engagement} kind="eng" />
              </span>
              <span className="trow__score"><small>{t('Score')}</small><b>{Number(s.score || 0).toFixed(1)}</b></span>
            </button>
          ) : (
            <div key={i} className="trow"><Skel w={30} h={30} r={99} /><Skel w={42} h={42} r={99} /><Skel w="40%" h={26} /><Skel w={38} h={34} /></div>
          ),
        )}
      </section>

      <BattleCard industry={industry} fan={fan} requireFan={requireFan} />

      <h2 className="feed-title" ref={feedHeading}>{feedData?.personal ? t('For you') : t('Latest from the stars')}</h2>
      {!fan.registered && <p className="feed-sub">{t('Sign in and follow stars to get a feed made for you.')}</p>}
      <ErrorNote error={feed.key === feedKey && !feedData ? feed.error : null} />
      {!feedData && <div className="card post"><Skel h={42} w="60%" /><Skel h={180} style={{ marginTop: 14 }} r={18} /></div>}
      {(feedData?.items || []).map((item) => (
        <FeedCard key={item.key} item={item} fan={fan} requireFan={requireFan} onChange={loadFeed} stars={list} />
      ))}
      {need && <AuthSheet fan={fan} onClose={() => setNeed(null)} onDone={async () => { const fn = need; setNeed(null); await fn(); }} />}

      <BottomNavHome />
    </div>
  );
}

function Bar({ label, value, kind }) {
  return (
    <span className="bar">
      <small>{label}</small>
      <span className={`bar__track bar__track--${kind}`}><i style={{ width: `${value}%` }} /></span>
      <em>{value}%</em>
    </span>
  );
}


