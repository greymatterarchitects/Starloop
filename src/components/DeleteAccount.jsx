import { useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { endSession, fanPost } from '../fan.js';

/** "Delete my account": permanently erases the fan's account and data after a clear confirmation. */
export default function DeleteAccount({ acct }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const needPw = !!acct?.hasPassword;
  const ok = typed.trim().toUpperCase() === 'DELETE' && (!needPw || pw);

  const go = async () => {
    if (!ok || busy) return;
    setErr(''); setBusy(true);
    try {
      await fanPost('/api/fans/me/delete', { password: pw });
      try { Object.keys(localStorage).filter((k) => k.startsWith('starloop:')).forEach((k) => localStorage.removeItem(k)); } catch {}
      endSession();
      location.assign('/');
    } catch (x) { setErr(x.message || 'Could not delete. Please try again'); setBusy(false); }
  };

  if (!open) return <button type="button" className="delete-acct__open" onClick={() => setOpen(true)}><Trash2 size={14} /> Delete my account</button>;
  return (
    <section className="card delete-acct">
      <b><AlertTriangle size={16} /> Delete your account?</b>
      <p>This permanently deletes your profile, posts, comments, messages, club memberships, follows and Stars. <b>It can’t be undone.</b> Pending UPI payouts are cancelled.</p>
      {needPw && <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Your password" autoComplete="current-password" />}
      <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type DELETE to confirm" autoCapitalize="characters" />
      {err && <em>{err}</em>}
      <div className="delete-acct__row">
        <button type="button" className="club-btn" onClick={() => { setOpen(false); setPw(''); setTyped(''); setErr(''); }}>Cancel</button>
        <button type="button" className="club-btn delete-acct__go" disabled={!ok || busy} onClick={go}>{busy ? 'Deleting…' : 'Delete forever'}</button>
      </div>
    </section>
  );
}
