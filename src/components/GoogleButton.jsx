import { useState } from 'react';
import { AlertCircle, User } from 'lucide-react';
import { googleIdToken, niceAuthError } from '../firebaseAuth.js';

/** "Continue with Google". New fans then pick a display name and confirm they're 18+. */
export default function GoogleButton({ fan, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [need, setNeed] = useState(null); // { token } when a new fan must finish signing up
  const [name, setName] = useState('');
  const [adult, setAdult] = useState(false);

  const start = async () => {
    setErr(''); setBusy(true);
    try {
      const token = await googleIdToken();
      const r = await fan.googleLogin(token);
      if (r.needName) { setNeed({ token }); setName(r.suggested || ''); } else onDone?.();
    } catch (x) { setErr(niceAuthError(x)); } finally { setBusy(false); }
  };
  const finish = async () => {
    if (name.trim().length < 2) return setErr('Pick a display name (2+ characters)');
    if (!adult) return setErr('You must be 18 or older to join');
    setErr(''); setBusy(true);
    try { const r = await fan.googleLogin(need.token, name.trim(), true); if (!r.needName) onDone?.(); else setErr('Please choose a different display name'); }
    catch (x) { setErr(niceAuthError(x)); } finally { setBusy(false); }
  };

  if (need) return (
    <div className="auth__google-finish">
      <label className="auth__field">
        <span>Display name</span>
        <div className="auth__input"><User size={16} /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="How fans will see you" maxLength={30} autoComplete="nickname" autoFocus /></div>
      </label>
      <label className="auth__adult"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /><span>I’m 18 or older</span></label>
      {err && <p className="auth__error" role="alert"><AlertCircle size={15} /> {err}</p>}
      <button type="button" className="club-btn club-btn--primary auth__submit" onClick={finish} disabled={busy}>{busy ? 'Please wait…' : 'Create account'}</button>
    </div>
  );
  return (
    <>
      <button type="button" className="auth__google" onClick={start} disabled={busy}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        {busy ? 'Please wait…' : 'Continue with Google'}
      </button>
      {err && <p className="auth__error" role="alert"><AlertCircle size={15} /> {err}</p>}
    </>
  );
}
