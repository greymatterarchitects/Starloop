import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { fanPost, startSession } from '../fan.js';
import { LEVEL, strength } from '../components/AuthSheet.jsx';
import { Logo } from '../components/ui.jsx';

/** Opened from the emailed link (/reset?token=…): choose a new password, then you're signed in. */
export default function ResetPassword() {
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const st = useMemo(() => strength(pw, '', ''), [pw]);
  const match = pw && pw === pw2;

  const submit = async (e) => {
    e.preventDefault();
    if (!st.ok) return setErr('Choose a stronger password');
    if (!match) return setErr('The two passwords don’t match');
    setErr(''); setBusy(true);
    try {
      const r = await fanPost('/api/fans/auth/reset', { token, password: pw });
      startSession(r); setDone(true);
      setTimeout(() => nav('/profile', { replace: true }), 1500);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="page reset-page">
      <header className="topbar"><Logo /></header>
      <form className="auth reset" onSubmit={submit} noValidate>
        <h1>Choose a new password</h1>
        {!/^[a-f0-9]{64}$/.test(token) ? (
          <p className="auth__error">This reset link is incomplete. Open the link from your email again, or ask for a new one from Log in → Forgot password.</p>
        ) : done ? (
          <p className="auth__note reset__ok"><ShieldCheck size={16} /> Password changed. You’re signed in, and every other device was signed out.</p>
        ) : (
          <>
            <label className="auth__field">
              <span>New password</span>
              <div className="auth__input">
                <Lock size={16} />
                <input type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" maxLength={128} autoFocus />
                <button type="button" className="auth__eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
            </label>
            {pw && (
              <div className="auth__strength">
                <div className="auth__meter"><i style={{ width: `${(st.score / 4) * 100}%` }} className={`lv${st.score}`} /></div>
                <small>{LEVEL[st.score]}</small>
                <ul>
                  <li className={st.checks.length ? 'ok' : ''}><Check size={12} /> 8+ characters</li>
                  <li className={st.checks.mix ? 'ok' : ''}><Check size={12} /> Letters and a number or symbol</li>
                  <li className={st.checks.notCommon ? 'ok' : ''}><Check size={12} /> Not a common password</li>
                </ul>
              </div>
            )}
            <label className={`auth__field ${pw2 && !match ? 'is-bad' : ''}`}>
              <span>Type it again</span>
              <div className="auth__input"><Lock size={16} /><input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Same password" autoComplete="new-password" maxLength={128} /></div>
              {pw2 && !match && <em>The passwords don’t match</em>}
            </label>
            {err && <p className="auth__error" role="alert">{err}</p>}
            <button className="club-btn club-btn--primary auth__submit" disabled={busy || !st.ok || !match}>{busy ? 'Saving…' : 'Save new password'}</button>
            <p className="auth__fine"><ShieldCheck size={13} /> Saving signs you out on every other device.</p>
          </>
        )}
        <Link to="/" className="auth__link reset__home">Back to StarLoop</Link>
      </form>
    </div>
  );
}
