import { openNews } from '../newsItem.js';
import { sized } from '../img.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Bell, House, UsersRound, MessageSquareMore, Plus, Star, User } from 'lucide-react';
import { timeAgo, useLocal, useSeen } from '../api.js';
import { fanGet, peekFan, fanPost, useFan } from '../fan.js';
import { useT } from '../i18n.js';
import { useIndustry } from '../industry.js';

/* ---------- Logo: "starloop" wordmark, the "oo" drawn as an iridescent infinity loop with a sparkle ---------- */
export function Logo() {
  return (
    <span className="logo">
      <img className="logo-img" src="/logo.png" alt="starloop" width="1000" height="263" />
      {/* Drawn at the wordmark's exact width: letter spacing stretches to fit, so both edges line up. */}
      <svg className="logo-tag" viewBox="0 0 1000 80" aria-label="Your celebrity fan clubs" role="img">
        <text x="14" y="64" textLength="972" lengthAdjust="spacing">YOUR CELEBRITY FAN CLUBS</text>
      </svg>
    </span>
  );
}

/* ---------- Avatar with graceful fallback (initials) ---------- */
// priority: the page's main photo (star page header) loads at once, at high priority, over a small blurred
// preview the phone usually already has (the same photo at circle size), so there is never an empty circle.
export function Avatar({ src, name = '', size = 48, className = '', style, priority = false }) {
  const [broken, setBroken] = useState(false);
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  const preview = priority && src && size > 60 ? sized(src, 60) : null; // 120px: the copy the star circles already loaded
  return (
    <span className={`avatar ${className}`} style={{ width: size, height: size, ...(preview ? { backgroundImage: `url("${preview}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : null), ...style }}>
      {src && !broken ? (
        <img src={sized(src, size)} alt={name} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} referrerPolicy="no-referrer" onError={(e) => { if (e.currentTarget.dataset.fb !== '1' && sized(src, size) !== src) { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = src; } else setBroken(true); }} />
      ) : (
        <span className="avatar__initials" style={{ fontSize: size * 0.36 }}>{initials || <User size={size * 0.5} />}</span>
      )}
    </span>
  );
}

export function ProfileAvatar({ ring = 'pink' }) {
  const [me] = useLocal('starloop:me', { name: '', favorite: null });
  const fan = useFan();
  const nav = useNavigate();
  return (
    <button className={`me-avatar me-avatar--${ring}`} onClick={() => nav('/profile')} aria-label="Your profile">
      <Avatar src={(fan.registered && fan.me.avatar) || me.favorite?.image} name={fan.registered ? fan.me.name : 'You'} size={ring === 'orange' ? 54 : 44} />
    </button>
  );
}

/* Alerts bell: news about stars you follow + likes, comments, shares, follows, campaign and rank updates. */
export function BellButton({ dot = 'red', plain }) {
  const fan = useFan();
  const nav = useNavigate();
  const [data, setData] = useState(() => peekFan('/api/fans/notifications'));
  const [open, setOpen] = useState(false);
  const box = useRef();
  const load = useCallback(() => { if (fan.registered) fanGet('/api/fans/notifications').then(setData).catch(() => {}); }, [fan.registered]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    const h = (e) => open && !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, [open]);
  const toggle = () => {
    setOpen((o) => !o);
    if (!open && otd.length) setOtdSeen(day);
    if (!open && data?.unread) fanPost('/api/fans/notifications/read').then(() => setTimeout(load, 800)).catch(() => {});
  };
  // "On this day" (star birthdays, film anniversaries) shows here for everyone, signed in or not.
  const { industry } = useIndustry();
  const [otd, setOtd] = useState([]);
  const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const [otdSeen, setOtdSeen] = useLocal('starloop:otd-seen', '');
  useEffect(() => { fetch(`/api/fans/digest?industry=${industry}`).then((r) => r.json()).then((d) => setOtd((d.onThisDay || []).map((x, i) => ({ ...x, id: `otd:${day}:${i}` })))).catch(() => {}); }, [day, industry]);
  const otdNew = otd.length && otdSeen !== day ? otd.length : 0;
  const unread = (data?.unread || 0) + otdNew;
  return (
    <div className="bell-wrap" ref={box}>
      <button className={`bell ${plain ? 'bell--plain' : ''}`} aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`} onClick={toggle}>
        <Bell size={plain ? 28 : 21} strokeWidth={1.8} />
        {unread > 0 ? <i className={`bell__count bell__count--${dot}`}>{unread > 9 ? '9+' : unread}</i> : null}
      </button>
      {open && (
        <div className="alerts" role="dialog" aria-label="Notifications">
          <header><b>Alerts</b>{fan.registered && <small>{data?.items?.length || 0} recent</small>}</header>
          {otd.map((x) => (
            <button key={x.id} className="alerts__item" onClick={() => { setOpen(false); nav(`/star/${encodeURIComponent(x.star.id)}`); }}>
              <Avatar src={x.star.image} name={x.star.name} size={34} />
              <span><b className="alerts__type alerts__type--otd">{x.kind === 'birthday' ? 'Birthday today' : 'On this day'}</b><span className="alerts__text">{x.text}</span></span>
              {otdNew > 0 && <i className="alerts__dot" />}
            </button>
          ))}
          {!fan.registered && <p className="alerts__empty">Sign in on your <button onClick={() => { setOpen(false); nav('/profile'); }}>Profile</button> to get alerts about stars you follow and fans who engage with your posts.</p>}
          {fan.registered && !data?.items?.length && <p className="alerts__empty">No alerts yet. Follow a star to get their breaking news here.</p>}
          {fan.registered && (data?.items || []).map((n) => {
            const content = (
              <>
                <Avatar src={n.actor?.avatar || n.image} name={n.actor?.name || n.text} size={34} />
                <span><b className={`alerts__type alerts__type--${n.type}`}>{ALERT_LABEL[n.type] || n.type}</b><span className="alerts__text">{n.text}</span><small>{timeAgo(n.at)}</small></span>
                {!n.read && <i className="alerts__dot" />}
              </>
            );
            // News alerts open the story inside StarLoop, like everywhere else.
            return n.external
              ? <button key={n.id} className="alerts__item" onClick={() => { setOpen(false); openNews(nav, n.story || { url: n.link, title: n.text, publishedAt: n.at, image: n.image }, n.star || null); }}>{content}</button>
              : (n.type === 'overtaken' || (n.type === 'rank' && /passed you/.test(n.text)))
                ? <div key={n.id} className="alerts__item alerts__item--fight"><button type="button" className="alerts__main" onClick={() => { setOpen(false); nav(n.link); }}>{content}</button><button type="button" className="alerts__fight" onClick={() => { setOpen(false); nav(`${n.link}${n.link.includes('?') ? '&' : '?'}fight=1`); }}>Fight back</button></div>
                : <button key={n.id} className="alerts__item" onClick={() => { setOpen(false); nav(n.link); }}>{content}</button>;
          })}
        </div>
      )}
    </div>
  );
}
const ALERT_LABEL = { message: 'Message', news: 'Breaking', social: 'Social', like: 'Like', comment: 'Comment', share: 'Share', follow: 'New follower', campaign: 'Campaign', rank: 'Top Fans', overtaken: 'Overtaken', digest: 'Daily digest', weekly: 'Club weekly', film: 'New film', squad: 'Squad', creator: 'Creator', security: 'Security' };

/* ---------- Laurel rank badge ---------- */
const LAUREL = { 1: '#d6a243', 2: '#a3a3ad', 3: '#c27a4e' };
export function Laurel({ rank }) {
  const c = LAUREL[rank] || '#c9a6b4';
  const leaves = [];
  for (let i = 0; i < 6; i++) {
    const deg = 128 + i * 22; // left side of the wreath, top → bottom
    const a = (deg * Math.PI) / 180;
    const x = 20 + 13.5 * Math.cos(a);
    const y = 21 - 13.5 * Math.sin(a);
    const rot = -deg + 25;
    leaves.push(<ellipse key={`l${i}`} cx={x} cy={y} rx="1.7" ry="3.6" fill={c} transform={`rotate(${rot} ${x} ${y})`} />);
    const x2 = 40 - x;
    leaves.push(<ellipse key={`r${i}`} cx={x2} cy={y} rx="1.7" ry="3.6" fill={c} transform={`rotate(${-rot} ${x2} ${y})`} />);
  }
  leaves.push(<path key="stem" d="M9 32 Q20 39 31 32" fill="none" stroke={c} strokeWidth="1.2" />);
  return (
    <svg className="laurel" viewBox="0 0 40 40" width="38" height="38" aria-label={`Rank ${rank}`}>
      {leaves}
      <text x="20" y="25.5" textAnchor="middle" fontSize="15" fontWeight="700" fill={c} fontFamily="Outfit, sans-serif">{rank}</text>
    </svg>
  );
}

export function Verified({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="verified" aria-label="Verified">
      <path fill="#7c4dbe" d="M12 1.5l2.6 1.9 3.2-.2 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.2L12 22.5l-2.6-1.9-3.2.2-1-3.1L2.6 15.8l1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.2z" />
      <path fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" d="M8 12.3l2.7 2.7L16.3 9.4" />
    </svg>
  );
}

export const Skel = ({ w = '100%', h = 16, r = 8, style }) => <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} />;

export function ErrorNote({ error }) {
  if (!error) return null;
  if (/not found|don’t have|doesn’t exist|no longer/i.test(String(error))) return <p className="error-note">{error}</p>;
  const offline = navigator.onLine === false || /no internet|failed to fetch|networkerror|load failed/i.test(String(error));
  return <p className="error-note">{offline ? 'No internet connection.' : 'Couldn’t load this right now.'} Retrying automatically…</p>;
}

/* ---------- Bottom navigation (two variants from the designs) ---------- */
export function BottomNavHome() {
  const nav = useNavigate();
  const { t } = useT();
  return (
    <nav className="bnav bnav--home">
      <NavLink to="/" end className="bnav__item"><House size={24} fill="currentColor" strokeWidth={1.6} /><span>{t('Home')}</span></NavLink>
      <NavLink to="/clubs" className="bnav__item"><UsersRound size={24} strokeWidth={1.6} /><span>{t('Clubs')}</span></NavLink>
      <button className="bnav__fab bnav__fab--plum" aria-label="Create a post" onClick={() => nav('/new')}><Plus size={30} strokeWidth={2.2} /></button>
      <NavLink to="/chat" className="bnav__item"><MessageSquareMore size={24} strokeWidth={1.6} /><span>{t('Messages')}</span></NavLink>
      <NavLink to="/profile" className="bnav__item"><User size={24} strokeWidth={1.6} /><span>{t('Profile')}</span></NavLink>
    </nav>
  );
}

/** Every page uses the same bar: Home · Clubs · (+ Create post) · Messages · Profile. */
export function BottomNavDiscover() {
  return <BottomNavHome />;
}

export function Chips({ items, value, onChange, variant = 'home' }) {
  return (
    <div className={`chips chips--${variant}`}>
      {items.map(([id, label]) => (
        <button key={id} className={`chip ${value === id ? 'is-active' : ''}`} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}

/* Story ring: gradient when unseen, soft grey once viewed; ▲ badge when the star's page views are rising this week. */
export function StoryRing({ star, size = 60, ring = 'ring--sunset', onClick, label = star.name }) {
  const isSeen = useSeen()(star.id || star.name);
  return (
    <button className="story-ring" onClick={onClick} title={star.growthPct != null ? `${star.growthPct >= 0 ? '+' : ''}${star.growthPct}% page views this week` : undefined}>
      <span className={`ring ${isSeen ? 'ring--seen' : ring}`}>
        <Avatar src={star.image} name={star.name} size={size} />
        {star.growthPct > 0 && <i className="ring__badge" aria-label="Rising this week">▲</i>}
      </span>
      <span className="story-ring__name">{label}</span>
    </button>
  );
}

/* Overlapping avatar stack with a "+N" bubble. */
export function AvatarStack({ people = [], max = 3, size = 30, total }) {
  const shown = people.slice(0, max);
  const rest = (total ?? people.length) - shown.length;
  return (
    <span className="astack" style={{ '--s': `${size}px` }}>
      {shown.map((p) => <Avatar key={p.id || p.name} src={p.image} name={p.name} size={size} />)}
      {rest > 0 && <span className="astack__more">+{rest}</span>}
    </span>
  );
}

/** Invite tier badge (Bronze / Silver / Gold / Platinum Fan), shown next to a fan's name. */
export function TierBadge({ tier, big = false }) {
  if (!tier || tier === 'Fan') return null;
  const k = tier.split(' ')[0].toLowerCase();
  return <em className={`tier tier--${k} ${big ? 'tier--big' : ''}`} title={`${tier}: earned by inviting friends`}>★ {big ? tier : tier.split(' ')[0]}</em>;
}
