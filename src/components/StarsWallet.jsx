import { useEffect, useState } from 'react';
import { CalendarCheck, Flame, Gift, IndianRupee, Sparkles, Star } from 'lucide-react';
import { fanGet, fanPost, peekFan } from '../fan.js';
import { useT } from '../i18n.js';

const EARN_ROWS = [
  ['checkin', 'Daily check-in'], ['vote', 'Vote in Star vs Star'], ['comment', 'First comment on a post'],
  ['post', 'Post in a fan club'], ['share', 'Share a card'],
  ['streak', '7-day check-in streak'],
  ['referFirst', '1st friend you invite'], ['refer2', '2nd friend you invite'], ['refer3', '3rd friend you invite'], ['referNext', 'Every friend after that'],
];
const daysLeft = (until) => Math.max(0, Math.ceil((new Date(`${until}T23:59:59+05:30`) - Date.now()) / 864e5));

/** Stars wallet on Profile: balance, daily check-in, how to earn, and UPI redemption. */
export default function StarsWallet({ fan }) {
  const [w, setW] = useState(() => peekFan('/api/fans/stars'));
  const [upi, setUpi] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEarn, setShowEarn] = useState(false);
  const { t } = useT();
  useEffect(() => { if (fan.registered) fanGet('/api/fans/stars').then(setW).catch(() => {}); }, [fan.id]);
  if (!fan.registered || !w) return null;

  const act = async (fn) => { setBusy(true); setMsg(''); try { setW(await fn()); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  const pct = Math.min(100, Math.round((w.balance / w.offer.stars) * 100));
  const canRedeem = w.offer.open && w.balance >= w.offer.stars;

  return (
    <section className="wallet">
      <header>
        <b><Star size={16} fill="currentColor" /> {t('My Stars')}</b>
        {w.offer.open && <span className="wallet__offer"><Sparkles size={12} /> {t('Limited offer · {n} days left', { n: daysLeft(w.offer.until) })}</span>}
      </header>
      <div className="wallet__balance">
        <strong>{w.balance.toLocaleString('en-IN')}</strong>
        <span>{t('Stars')}</span>
        {w.streak > 1 && <em><Flame size={13} /> {t('{n}-day streak', { n: w.streak })}</em>}
      </div>
      {w.offer.open && (
        <div className="wallet__goal">
          <span className="bday__bar"><i style={{ width: `${pct}%` }} /></span>
          <small>{t('{s} Stars = ₹{r} to your UPI', { s: w.offer.stars.toLocaleString('en-IN'), r: w.offer.rupees })}{w.offer.perFanMonth ? ` · up to ${w.offer.perFanMonth}× a month` : ''}</small>
        </div>
      )}

      <div className="wallet__actions">
        <button type="button" className="club-btn club-btn--primary" disabled={busy || w.checkedInToday} onClick={() => act(() => fanPost('/api/fans/stars/checkin'))}>
          <CalendarCheck size={14} /> {w.checkedInToday ? t('Checked in today') : t('Check in +{n}', { n: w.earn.checkin })}
        </button>
        <button type="button" className="club-btn" onClick={() => setShowEarn((v) => !v)}><Gift size={14} /> {t('How to earn')}</button>
      </div>

      {showEarn && (
        <ul className="wallet__earn">
          {EARN_ROWS.map(([k, label]) => (
            <li key={k}><span>{t(label)}</span><b>+{w.earn[k]}</b></li>
          ))}
          <li className="wallet__note">{t('Posts, shares and comments earn Stars a few times a day. Invites count once your friend joins a club or votes.')}</li>
        </ul>
      )}

      {w.offer.open && (
        <form className="wallet__redeem" onSubmit={(e) => { e.preventDefault(); act(() => fanPost('/api/fans/stars/redeem', { upi })); }}>
          <input className="sheet__input" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder={t('Your UPI ID (name@bank)')} maxLength={60} autoComplete="off" />
          <button className="club-btn club-btn--primary" disabled={busy || !canRedeem || !upi.includes('@')}><IndianRupee size={14} /> {t('Redeem ₹{r}', { r: w.offer.rupees })}</button>
        </form>
      )}
      {!canRedeem && w.offer.open && <small className="wallet__hint">{t('{n} more Stars to redeem', { n: (w.offer.stars - w.balance).toLocaleString('en-IN') })}</small>}
      {msg && <p className="error-note">{msg}</p>}

      {w.redeems.length > 0 && (
        <ul className="wallet__redeems">
          {w.redeems.map((r) => (
            <li key={r.id}><span>₹{r.rupees} → {r.upi}</span><em className={`is-${r.status}`}>{t(r.status === 'pending' ? 'Processing' : r.status === 'paid' ? 'Paid' : 'Declined')}</em></li>
          ))}
        </ul>
      )}
      {w.ledger.length > 0 && (
        <details className="wallet__ledger">
          <summary>{t('Recent Stars')}</summary>
          <ul>{w.ledger.map((e, i) => <li key={i}><span>{t(e.label)}{e.note ? ` · ${e.note}` : ''}</span><b className={e.amount < 0 ? 'neg' : ''}>{e.amount > 0 ? '+' : ''}{e.amount}</b></li>)}</ul>
        </details>
      )}
    </section>
  );
}
