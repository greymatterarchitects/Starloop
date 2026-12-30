import { openNews } from '../newsItem.js';
import ReportButton from './ReportButton.jsx';
import { sized } from '../img.js';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Forward, Heart, Megaphone, MessageCircle, MoreHorizontal, Newspaper, Palette, Pencil, Send, Sparkles, ThumbsUp, Trash2, X } from 'lucide-react';
import { timeAgo, useLocal } from '../api.js';
import { fanPost, withBy } from '../fan.js';
import { PhotoCredit } from './Credits.jsx';
import YouTubePlayer from './YouTubePlayer.jsx';
import { Avatar, Verified, TierBadge } from './ui.jsx';

const enc = encodeURIComponent;

/**
 * The one post card used everywhere (Home feed, club tabs, fan profiles).
 * item = { type: 'news', title, url, image, source, publishedAt, star, following, reason }
 *      | { type: 'fan', post, reason }
 */
export default function FeedCard({ item, fan, requireFan, onChange, stars = [] }) {
  // A news item without its star (or a post that was removed) is skipped instead of breaking the page.
  if (!item || (item.type === 'news' ? !item.star || !item.title : !item.post)) return null;
  if (item.video) return <VideoCard item={item} />;
  return item.type === 'news'
    ? <NewsCard item={item} fan={fan} requireFan={requireFan} onChange={onChange} stars={stars} />
    : <FanCard post={item.post} reason={item.reason} fan={fan} requireFan={requireFan} onChange={onChange} />;
}

function Reason({ text }) {
  if (!text) return null;
  return <p className="apost__reason"><Sparkles size={12} /> {text}</p>;
}

async function shareLink(title, url, setCopied) {
  try {
    if (navigator.share) await navigator.share({ title, url });
    else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1600); }
    return true;
  } catch { return false; }
}

/* ---------- official video, played in YouTube's own player ---------- */
function VideoCard({ item }) {
  const s = item.star;
  return (
    <article className="apost apost--yt">
      <Reason text={item.reason} />
      <YouTubePlayer id={item.video.id} title={item.title} />
      <div className="apost__body">
        <Link to={`/star/${enc(s.id)}`} aria-label={`Open ${s.name}'s fan club`}><Avatar src={s.image} name={s.name} size={26} /></Link>
        <div>
          <b>{item.source} <small>· {timeAgo(item.publishedAt)} · about {s.name}</small></b>
          <p>{item.title}</p>
          <a className="photo-credit" href={item.url} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
        </div>
      </div>
    </article>
  );
}

/* ---------- live news item ---------- */
function NewsCard({ item, fan, requireFan, onChange, stars }) {
  const nav = useNavigate();
  const [likes, setLikes] = useLocal('starloop:likes', {});
  const liked = !!likes[item.url];
  const [copied, setCopied] = useState(false);
  const [following, setFollowing] = useState(!!item.following);
  const s = item.star;
  // Big picture: the star's own photo (openly licensed via Wikimedia). The publisher's photo only appears
  // as a small thumbnail next to the headline, like a news search result.
  // Each story gets a different photo of the star (item.photo, chosen by the server).
  const img = item.photo?.url || s.image || item.image;
  const thumb = item.image && item.image !== s.image ? item.image : null;
  const text = item.title.toLowerCase();
  const coStars = stars.filter((x) => x.id !== s.id && [x.name, x.fullName].some((n) => n && n.length > 3 && text.includes(n.toLowerCase()))).slice(0, 3);
  const tags = [s.industry && `#${s.industry[0].toUpperCase()}${s.industry.slice(1)}`, item.source && `#${item.source.replace(/[^A-Za-z0-9]/g, '')}`].filter(Boolean);
  const follow = (e) => {
    e.preventDefault(); e.stopPropagation();
    requireFan(async () => { const r = await fanPost(`/api/fans/club/${enc(s.id)}/follow`, { starName: s.name, starImage: s.image }); setFollowing(r.following); onChange?.(); });
  };
  return (
    <article className="apost">
      <Reason text={item.reason} />
      <div className="apost__media" role="link" tabIndex={0} onClick={() => openNews(nav, item, s)} onKeyDown={(e) => e.key === 'Enter' && openNews(nav, item, s)}>
        <img src={sized(img, 420)} onError={(e) => { if (e.currentTarget.dataset.fb !== '1') { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = img; } }} alt="" loading="lazy" referrerPolicy="no-referrer" />
        <span className="apost__shade" />
        <button className="apost__author" onClick={(e) => { e.preventDefault(); e.stopPropagation(); nav(`/star/${enc(s.id)}`); }}>
          <Avatar src={s.image} name={s.name} size={26} />
          <span>{s.fullName || s.name}</span>
          <span role="button" tabIndex={0} className={`follow-btn ${following ? 'is-on' : ''}`} onClick={follow}>{following ? 'Following' : 'Follow'}</span>
        </button>
        <span className="apost__pill">
          <button className={liked ? 'is-liked' : ''} aria-pressed={liked} aria-label="Like" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setLikes((l) => { const n = { ...l }; liked ? delete n[item.url] : (n[item.url] = 1); return n; }); }}>
            <Heart size={15} fill={liked ? 'currentColor' : 'none'} strokeWidth={2} />
          </button>
          <i />
          <button aria-label="Share" onClick={(e) => { e.preventDefault(); e.stopPropagation(); shareLink(item.title, `${SITE_ORIGIN}/star/${enc(s.id)}`, setCopied); }}><Forward size={15} strokeWidth={2} /></button>
          {copied && <em>Copied</em>}
        </span>
        {coStars.length > 0 && (
          <span className="apost__costars" title={`Also in this story: ${coStars.map((x) => x.name).join(', ')}`}>
            {coStars.map((x) => <span key={x.id} className="apost__co"><Avatar src={x.image} name={x.name} size={30} /><Heart size={10} fill="#ef3b62" strokeWidth={0} /></span>)}
          </span>
        )}
      </div>
      <div className="apost__body apost__body--link" role="link" tabIndex={0} onClick={() => openNews(nav, item, s)}>
        {/* News is credited to the publisher, never shown as if the star posted it. */}
        <span className="apost__news-ico" aria-hidden><Newspaper size={14} /></span>
        <div>
          <b>{item.source || 'News'} <small>· {timeAgo(item.publishedAt)} · about {s.name}</small></b>
          <div className="apost__headline">
            <p>{item.title}</p>
            {thumb && <img className="apost__thumb" src={sized(thumb, 120)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          </div>
          {item.brief && item.summary && <p className="apost__brief">{item.summary}</p>}
          <span className="apost__tags">{tags.join(' ')}</span>
          <PhotoCredit credit={item.photo?.credit || (s.image ? s.credit : null)} />
        </div>
      </div>
    </article>
  );
}

/* ---------- fan post / campaign / fan art ---------- */
export function FanCard({ post, reason, fan, requireFan, onChange, onDeleted, showStar = true, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [gone, setGone] = useState(false);
  const [msg, setMsg] = useState('');
  const startEdit = () => { setDraft(post.text || ''); setDraftTitle(post.title || ''); setEditing(true); setMenu(false); setMsg(''); };
  const saveEdit = async () => {
    try { await fanPost(`/api/fans/posts/${post.id}/edit`, { text: draft, ...(post.kind === 'campaign' ? { title: draftTitle } : {}) }); setEditing(false); onChange?.(); }
    catch (x) { setMsg(x.message); }
  };
  const remove = async () => {
    setMenu(false);
    if (!window.confirm('Delete this post? This can’t be undone.')) return;
    try { await fanPost(`/api/fans/posts/${post.id}/delete`); setGone(true); onDeleted ? onDeleted() : onChange?.(); }
    catch (x) { setMsg(x.message); }
  };
  const removeComment = async (cid) => {
    if (!window.confirm('Delete this comment?')) return;
    try { await fanPost(`/api/fans/posts/${post.id}/comments/${cid}/delete`); onChange?.(); } catch (x) { setMsg(x.message); }
  };
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const call = (p, body = {}) => requireFan(() => fanPost(`/api/fans/posts/${post.id}/${p}`, body).then(() => onChange?.()));
  const share = (e) => {
    e?.preventDefault();
    requireFan(async () => {
      if (await shareLink(`${post.user?.name} on ${post.starName}`, withBy(`${SITE_ORIGIN}/post/${post.id}`), setCopied)) {
        await fanPost(`/api/fans/posts/${post.id}/share`);
        onChange?.();
      }
    });
  };
  const isCampaign = post.kind === 'campaign', isArt = post.kind === 'art';
  const pct = isCampaign && post.goal ? Math.min(100, Math.round((post.backers / post.goal) * 100)) : 0;
  const ended = post.endsAt && new Date(post.endsAt) < new Date();
  const mine = post.user?.id === fan.id;
  const tags = [post.starName && `#${post.starName.replace(/[^A-Za-z0-9]/g, '')}`, isCampaign && '#FanCampaign', isArt && '#FanArt'].filter(Boolean);

  const pill = (
    <span className="apost__pill">
      <button className={post.liked ? 'is-liked' : ''} aria-label="Like" onClick={(e) => { e.preventDefault(); call('like'); }}>
        <Heart size={15} fill={post.liked ? 'currentColor' : 'none'} strokeWidth={2} />{post.likes > 0 && <small>{post.likes}</small>}
      </button>
      <i />
      <button aria-label="Comments" onClick={(e) => { e.preventDefault(); setOpen((o) => !o); }}><MessageCircle size={15} strokeWidth={2} />{post.comments.length > 0 && <small>{post.comments.length}</small>}</button>
      <i />
      <button aria-label="Share" onClick={share}><Forward size={15} strokeWidth={2} />{post.shares > 0 && <small>{post.shares}</small>}</button>
      {copied && <em>Copied</em>}
      {!mine && fan.id && <><i /><ReportButton kind="post" target={post.id} text={post.text} blockId={post.user?.id} label="" className="apost__report" /></>}
      {(post.canEdit || post.canDelete) && <><i /><button aria-label="Post options" aria-expanded={menu} onClick={(e) => { e.preventDefault(); setMenu((m) => !m); }}><MoreHorizontal size={16} /></button></>}
      {menu && createPortal(
        <div className="post-sheet" onClick={() => setMenu(false)}>
          <div className="post-sheet__panel" role="menu" onClick={(e) => e.stopPropagation()}>
            {post.canEdit && <button role="menuitem" onClick={startEdit}><Pencil size={17} /> Edit post</button>}
            {post.canDelete && <button role="menuitem" className="is-danger" onClick={remove}><Trash2 size={17} /> Delete post</button>}
            <button role="menuitem" onClick={() => setMenu(false)}><X size={17} /> Cancel</button>
          </div>
        </div>, document.body)}
    </span>
  );
  const author = (
    <Link className="apost__author" to={`/fan/${post.user?.id}`}>
      <Avatar src={post.user?.avatar} name={post.user?.name} size={26} />
      <span>{post.user?.name}</span>
      <TierBadge tier={post.user?.tier} />
      {isCampaign && <em className="apost__kind apost__kind--campaign"><Megaphone size={11} /> Campaign</em>}
      {isArt && <em className="apost__kind apost__kind--art"><Palette size={11} /> Fan art</em>}
    </Link>
  );

  if (gone) return null;
  return (
    <article className={`apost ${post.image || post.video ? '' : 'apost--text'} ${isCampaign ? 'apost--campaign' : ''}`}>
      <Reason text={reason} />
      {post.image || post.video ? (
        <div className={`apost__media ${post.video ? 'apost__media--video' : ''}`}>
          {post.video
            ? <video className="apost__video" src={post.video} poster={post.image || undefined} controls playsInline preload="metadata" />
            : <Link to={`/post/${post.id}`} className="apost__imglink" aria-label="Open post"><img src={post.image} alt="" loading="lazy" /></Link>}
          <span className="apost__shade" />
          {author}
          {pill}
          {isArt && (
            <button className={`apost__vote ${post.voted ? 'is-on' : ''}`} disabled={mine} onClick={() => call('vote')} title={mine ? 'Your art' : 'Vote for this fan art'}>
              <ThumbsUp size={14} fill={post.voted ? 'currentColor' : 'none'} /> {post.artVotes}
            </button>
          )}
        </div>
      ) : (
        <div className="apost__textcard">{author}<Link to={`/post/${post.id}`} className="apost__textlink"><p>{post.text}</p></Link>{pill}</div>
      )}
      <div className="apost__body">
        <Avatar src={post.user?.avatar} name={post.user?.name} size={26} />
        <div>
          <b>{post.user?.name} <small>· <Link to={`/post/${post.id}`} className="apost__time">{timeAgo(post.at)}</Link>{showStar && post.starName ? <> · in <Link to={`/star/${enc(post.starId)}`}>{post.starName}</Link></> : null}</small></b>
          {editing ? (
            <div className="apost__edit">
              {isCampaign && <input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} maxLength={80} placeholder="Campaign title" />}
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} rows={3} autoFocus />
              <div><button className="club-btn" onClick={() => setEditing(false)}>Cancel</button><button className="club-btn club-btn--primary" onClick={saveEdit}>Save</button></div>
            </div>
          ) : (post.image || post.video) && post.text && <p>{post.text}</p>}
          {post.edited && !editing && <small className="apost__edited">Edited</small>}
          {msg && <em className="apost__msg">{msg}</em>}
          {isCampaign && post.goal && (
            <div className="campaign">
              {post.title && <b className="campaign__title">📣 {post.title}</b>}
              <div className="campaign__bar"><i style={{ width: `${pct}%` }} /></div>
              <div className="campaign__row">
                <span><b>{post.backers}</b> / {post.goal} fans{pct >= 100 ? ' · goal reached!' : ''}{post.endsAt ? ` · ${ended ? 'ended' : `ends ${new Date(post.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}` : ''}</span>
                {!ended && !mine && <button className={`campaign__join ${post.backed ? 'is-on' : ''}`} onClick={() => call('back')}>{post.backed ? <><Check size={13} /> Joined</> : 'Join campaign'}</button>}
              </div>
            </div>
          )}
          <span className="apost__tags">{tags.join(' ')}</span>
          {open && (
            <div className="fpost__comments">
              {post.comments.map((c) => (
                <div key={c.id} className="fcomment">
                  <Link to={`/fan/${c.user?.id}`}><Avatar src={c.user?.avatar} name={c.user?.name} size={24} /></Link>
                  <p><b>{c.user?.name}</b> {c.text}<small> · {timeAgo(c.at)}</small></p>
                  {c.canDelete && <button className="fcomment__del" aria-label="Delete comment" onClick={() => removeComment(c.id)}><Trash2 size={13} /></button>}
                </div>
              ))}
              <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) call('comments', { text }).then(() => setText('')); }}>
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment…" maxLength={500} />
                <button aria-label="Send comment"><Send size={16} /></button>
              </form>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
