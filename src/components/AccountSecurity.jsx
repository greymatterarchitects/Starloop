import { useState } from 'react';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { fanPost } from '../fan.js';

/** Profile → Account security: change password (signs out other devices) and sign out everywhere. */
export default function AccountSecurity({ fan, acct }) {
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
      setMsg({ ok: true, text: 'Password changed. Other devices were signed out.' });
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
      {!open ? (
        <div className="security__row">
          {acct?.hasPassword !== false && <button type="button" className="club-btn" onClick={() => { setOpen(true); setMsg(null); }}><KeyRound size={14} /> Change password</button>}
          <button type="button" className="club-btn" onClick={everywhere}><LogOut size={14} /> Sign out of all devices</button>
        </div>
      ) : (
        <form className="security__form" onSubmit={change}>
          <input className="sheet__input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" autoComplete="current-password" maxLength={128} />
          <input className="sheet__input" type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password (8+ characters, a number or symbol)" autoComplete="new-password" maxLength={128} />
          <div className="security__row">
            <button className="club-btn club-btn--primary" disabled={busy || !current || next.length < 8}>{busy ? 'Saving…' : 'Save new password'}</button>
            <button type="button" className="club-btn" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
      {msg && <p className={msg.ok ? 'security__ok' : 'error-note'}>{msg.text}</p>}
    </section>
  );
}
