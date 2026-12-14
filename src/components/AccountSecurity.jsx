import { useEffect, useState } from 'react';
import { KeyRound, LogOut, Phone, ShieldCheck } from 'lucide-react';
import { fanPost } from '../fan.js';
import PhoneSignIn, { phoneConfig } from './PhoneSignIn.jsx';

/** Profile → Account security: mobile number (for OTP log in and forgot password), set or change password, sign out everywhere. */
export default function AccountSecurity({ fan, acct, onChange }) {
  const [phoneOn, setPhoneOn] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => { phoneConfig().then((c) => setPhoneOn(!!c.ready)); }, []);
  const first = acct?.hasPassword === false; // joined with Google or a mobile number: no password yet
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  if (!fan.registered) return null;

  const change = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await fanPost('/api/fans/auth/password', { current, next });
      setCurrent(''); setNext(''); setOpen(false);
      setMsg({ ok: true, text: first ? 'Password saved.' : 'Password changed. Other devices were signed out.' });
      onChange?.();
    } catch (x) { setMsg({ ok: false, text: x.message }); } finally { setBusy(false); }
  };
  const everywhere = async () => {
    if (!confirm('Sign out on every device, including this one?')) return;
    try { await fanPost('/api/fans/auth/logout-all'); } catch {}
    fan.logout();
  };

  return (
    <section className="security">
      <b><ShieldCheck size={16} /> Account security</b>
      {acct && phoneOn && !open && !adding && (
        <div className="security__row">
          <span className="security__phone"><Phone size={14} /> {acct.phone ? `Mobile number ${acct.phone}` : 'Add your mobile number, so you can log in with OTP and reset a forgotten password'}</span>
          <button type="button" className={`club-btn ${acct.phone ? '' : 'club-btn--primary'}`} onClick={() => { setAdding(true); setMsg(null); }}>{acct.phone ? 'Change' : 'Add number'}</button>
        </div>
      )}
      {adding ? (
        <>
          <PhoneSignIn link onDone={() => { setAdding(false); setMsg({ ok: true, text: 'Mobile number saved. You can now use it to log in or reset your password.' }); onChange?.(); }} />
          <button type="button" className="club-btn" onClick={() => setAdding(false)}>Cancel</button>
        </>
      ) : !open ? (
        <div className="security__row">
          {acct && <button type="button" className="club-btn" onClick={() => { setOpen(true); setMsg(null); }}><KeyRound size={14} /> {first ? 'Set a password' : 'Change password'}</button>}
          <button type="button" className="club-btn" onClick={everywhere}><LogOut size={14} /> Sign out of all devices</button>
        </div>
      ) : (
        <form className="security__form" onSubmit={change}>
          {!first && <input className="sheet__input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" autoComplete="current-password" maxLength={128} />}
          <input className="sheet__input" type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password (8+ characters, a number or symbol)" autoComplete="new-password" maxLength={128} />
          <div className="security__row">
            <button className="club-btn club-btn--primary" disabled={busy || (!first && !current) || next.length < 8}>{busy ? 'Saving…' : 'Save new password'}</button>
            <button type="button" className="club-btn" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <p className={msg.ok ? 'security__ok' : 'error-note'}>{msg.text}</p>}
    </section>
  );
}
