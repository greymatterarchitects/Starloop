import { lazy, Suspense, useEffect, useState } from 'react';
import { Gift, Share2 } from 'lucide-react';
import { fanGet } from '../fan.js';
import { shareLink } from '../share.js';
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));

const LADDER = [['Bronze Fan', 1], ['Silver Fan', 3], ['Gold Fan', 10], ['Platinum Fan', 25]];

/** Invite friends → climb Bronze / Silver / Gold / Platinum. Only friends who become active count. */
export default function InviteCard({ fan }) {
  const [data, setData] = useState(null);
  const [sharing, setSharing] = useState(false);
  useEffect(() => { if (fan.registered) fanGet('/api/fans/invites').then(setData).catch(() => {}); }, [fan.id]);
  if (!fan.registered || !data) return null;
  const goal = data.next ? data.active + data.next.need : data.active || 1;
  const pct = Math.min(100, Math.round((data.active / goal) * 100));
  return (
    <section className="invite">
      <header>
        <b><Gift size={16} /> Invite friends</b>
        <span className="invite__tier">{data.tier}</span>
      </header>
      <div className="invite__ladder">
        {LADDER.map(([t, n]) => <span key={t} className={data.active >= n ? 'is-on' : ''}>{t.replace(' Fan', '')}<small>{n}</small></span>)}
      </div>
      <span className="bday__bar"><i style={{ width: `${pct}%` }} /></span>
      <small className="invite__note">
        {data.next ? `${data.next.need} more active ${data.next.need === 1 ? 'friend' : 'friends'} to reach ${data.next.tier}` : 'Top tier reached!'}
        {data.invited > data.active ? ` · ${data.invited - data.active} joined but not active yet` : ''}
      </small>
      <button type="button" className="club-btn club-btn--primary" onClick={() => setSharing(true)}><Share2 size={14} /> Share my invite link</button>
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            onClose={() => setSharing(false)}
            filename="starloop-invite.png"
            card={{ eyebrow: 'You are invited', image: fan.me.avatar || '/logo.png', title: `${data.by} invited you to StarLoop`, sub: 'Live star rankings, fan clubs, battles and birthday walls', footer: 'Join with my link' }}
            text={`Join me on StarLoop: fan clubs, Star vs Star battles and more!`}
            url={shareLink('invite', data.code, { by: data.by })}
          />
        </Suspense>
      )}
    </section>
  );
}
