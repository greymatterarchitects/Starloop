import { lazy, Suspense, useEffect, useState } from 'react';
import { Gift, Share2 } from 'lucide-react';
import { fanGet, peekFan } from '../fan.js';
import { shareLink } from '../share.js';
import { useT } from '../i18n.js';
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));

const LADDER = [['Bronze Fan', 1], ['Silver Fan', 3], ['Gold Fan', 10], ['Platinum Fan', 25]];

/** Invite friends → climb Bronze / Silver / Gold / Platinum. Only friends who become active count. */
export default function InviteCard({ fan }) {
  const [data, setData] = useState(() => peekFan('/api/fans/invites'));
  const [sharing, setSharing] = useState(false);
  const { t } = useT();
  useEffect(() => { if (fan.registered) fanGet('/api/fans/invites').then(setData).catch(() => {}); }, [fan.id]);
  if (!fan.registered || !data) return null;
  const goal = data.next ? data.active + data.next.need : data.active || 1;
  const pct = Math.min(100, Math.round((data.active / goal) * 100));
  return (
    <section className="invite">
      <header>
        <b><Gift size={16} /> {t('Invite friends')}</b>
        <span className="invite__tier">{t(data.tier)}</span>
      </header>
      <div className="invite__ladder">
        {LADDER.map(([tier, n]) => <span key={tier} className={data.active >= n ? 'is-on' : ''}>{t(tier.replace(' Fan', ''))}<small>{n}</small></span>)}
      </div>
      <span className="bday__bar"><i style={{ width: `${pct}%` }} /></span>
      <p className="invite__stars">⭐ {t('+300 Stars for your 1st friend, +200 for the 2nd, +100 for the 3rd, +50 for every friend after')}</p>
      <small className="invite__note">
        {data.next ? t('{n} more active friends to reach {tier}', { n: data.next.need, tier: t(data.next.tier) }) : t('Top tier reached!')}
        {data.invited > data.active ? ` · ${t('{n} joined but not active yet', { n: data.invited - data.active })}` : ''}
      </small>
      <button type="button" className="club-btn club-btn--primary" onClick={() => setSharing(true)}><Share2 size={14} /> {t('Share my invite link')}</button>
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
