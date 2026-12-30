import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowUpRight, ChevronLeft, Forward, Heart } from 'lucide-react';
import { timeAgo, useApi, useLocal } from '../api.js';
import { sized } from '../img.js';
import { openNews, readNews } from '../newsItem.js';
import YouTubePlayer from '../components/YouTubePlayer.jsx';
import { PhotoCredit } from '../components/Credits.jsx';
import { Avatar, BottomNavHome, Skel, Verified } from '../components/ui.jsx';

const enc = encodeURIComponent;

/** A news story shown inside StarLoop: photo, headline, summary, who reported it, and more about the star. */
export default function NewsPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const item = readNews(id);
  const star = item?.star || null;
  const [likes, setLikes] = useLocal('starloop:likes', {});
  const [copied, setCopied] = useState(false);
  const key = `news:${id}`;
  const liked = !!likes[key];
  const more = useApi(star ? `/api/news?q=${enc(star.newsQuery || star.name)}&name=${enc(star.fullName || star.name)}&alias=${enc(star.name)}&limit=12&star=${enc(star.id)}` : null);

  const share = async () => {
    // Shares the star's StarLoop page with the headline, not the publisher's article.
    const url = star ? `${SITE_ORIGIN}/star/${enc(star.id)}` : SITE_ORIGIN;
    try {
      if (navigator.share) await navigator.share({ title: item.title, text: item.title, url });
      else { await navigator.clipboard.writeText(`${item.title}\n${url}`); setCopied(true); setTimeout(() => setCopied(false), 1600); }
    } catch {}
  };

  const photo = item?.photo?.url || star?.image || item?.image;
  if (!item) {
    return (
      <div className="page news-page">
        <button className="back" onClick={() => nav(-1)}><ChevronLeft size={22} /> Back</button>
        <p className="empty">This story is no longer available. <Link to="/">Back to Home</Link></p>
        <BottomNavHome />
      </div>
    );
  }
  const others = (more.data || []).filter((n) => n.title !== item.title).slice(0, 8);
  return (
    <div className="page news-page">
      <button className="back" onClick={() => nav(-1)}><ChevronLeft size={22} /> Back</button>
      {item.video ? <YouTubePlayer id={item.video.id} title={item.title} /> : photo && (
        <div className="news-page__photo">
          <img src={sized(photo, 420)} alt={star ? star.name : ''} referrerPolicy="no-referrer" onError={(e) => { const full = photo; if (e.currentTarget.dataset.fb !== '1') { e.currentTarget.dataset.fb = '1'; e.currentTarget.src = full; } }} />
        </div>
      )}
      {!item.video && <PhotoCredit credit={item.photo?.credit || star?.credit} />}
      <div className="news-page__head">
        <h1 className="news-page__title">{item.title}</h1>
        {item.image && item.image !== star?.image && <img className="news-page__thumb" src={sized(item.image, 160)} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
      </div>
      <p className="news-page__meta">{item.source ? `${item.source} · ` : ''}{timeAgo(item.publishedAt)}</p>
      {star && (
        <Link to={`/star/${enc(star.id)}`} className="news-page__star">
          <Avatar src={star.image} name={star.name} size={34} />
          <span><b>{star.fullName || star.name}</b><small>Open fan club</small></span>
        </Link>
      )}
      {item.video ? null : item.summary ? <><p className="news-page__summary">{item.summary}</p>{item.brief && <p className="news-page__by">{item.brief === 'ai' ? 'Short version written with AI' : 'Short version by StarLoop'} from {item.source || 'the publisher'}’s report.</p>}</> : <p className="news-page__summary news-page__summary--none">Only the headline is available for this story.</p>}
      <div className="news-page__actions">
        <button type="button" className={`club-btn ${liked ? 'is-on' : ''}`} onClick={() => setLikes((l) => { const n = { ...l }; liked ? delete n[key] : (n[key] = 1); return n; })}>
          <Heart size={15} fill={liked ? 'currentColor' : 'none'} /> {liked ? 'Liked' : 'Like'}
        </button>
        <button type="button" className="club-btn" onClick={share}><Forward size={15} /> {copied ? 'Copied' : 'Share'}</button>
      </div>
      {/^https?:\/\//.test(item.url || '') && (
        <a className="news-page__source" href={item.url} target="_blank" rel="noopener noreferrer nofollow">
          {item.video ? 'Watch on YouTube' : `Read on ${item.source || 'source'}`} <ArrowUpRight size={15} />
        </a>
      )}

      {star && (
        <section className="news-page__more">
          <h2 className="sec-title">More about {star.name}</h2>
          {more.loading && !more.data && <Skel h={80} r={16} />}
          {others.map((n) => (
            <button key={n.url} type="button" className="news" onClick={() => openNews(nav, n, star)}>
              {(n.photo?.url || n.video) && <img src={n.video ? `https://i.ytimg.com/vi/${n.video.id}/default.jpg` : sized(n.photo.url, 120)} alt="" loading="lazy" referrerPolicy="no-referrer" />}
              <span><b>{n.title}</b><small>{n.source} · {timeAgo(n.publishedAt)}</small></span>
            </button>
          ))}
        </section>
      )}
      <BottomNavHome />
    </div>
  );
}
