import { useState } from 'react';
import { Play } from 'lucide-react';

/** An official video: a picture first, then YouTube's own player once tapped (nothing from YouTube's player loads before that). */
export default function YouTubePlayer({ id, title }) {
  const [on, setOn] = useState(false);
  return (
    <div className="yt">
      {on
        ? <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        : (
          <button type="button" className="yt__poster" aria-label={`Play video: ${title}`} onClick={(e) => { e.stopPropagation(); setOn(true); }}>
            <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
            <span className="yt__play" aria-hidden><Play size={26} fill="currentColor" /></span>
          </button>
        )}
    </div>
  );
}
