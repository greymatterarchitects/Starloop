import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

/** Pull down at the top of a page to reload it. Only in the installed app – browsers already have their own. */
export default function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const start = useRef(null);
  useEffect(() => {
    const app = matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://');
    if (!app) return;
    const down = (e) => { start.current = window.scrollY <= 0 && !e.target.closest?.('.sheet, .post-sheet, input, textarea, [data-no-ptr]') ? e.touches[0].clientY : null; };
    const move = (e) => { if (start.current === null) return; const d = e.touches[0].clientY - start.current; setPull(d > 0 && window.scrollY <= 0 ? Math.min(d * 0.5, 90) : 0); };
    const up = () => { setPull((p) => { if (p >= 70) location.reload(); return 0; }); start.current = null; };
    addEventListener('touchstart', down, { passive: true });
    addEventListener('touchmove', move, { passive: true });
    addEventListener('touchend', up);
    return () => { removeEventListener('touchstart', down); removeEventListener('touchmove', move); removeEventListener('touchend', up); };
  }, []);
  if (!pull) return null;
  return (
    <div className="ptr" style={{ transform: `translate(-50%, ${pull}px)`, opacity: Math.min(1, pull / 70) }} aria-hidden>
      <RefreshCw size={18} style={{ transform: `rotate(${pull * 4}deg)` }} />
    </div>
  );
}
