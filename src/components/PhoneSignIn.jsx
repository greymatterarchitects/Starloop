import { useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound, Lock, Phone, User } from 'lucide-react';
import { fanPost, startSession } from '../fan.js';
import { niceAuthError, sendPhoneCode } from '../firebaseAuth.js';

export { phoneConfig } from '../firebaseAuth.js';

/** Mobile number + SMS code sign-in (works for new and returning fans). Firebase sends and checks the code.
    With reset: the verified number picks the account and the fan chooses a new password.
    With link: the verified number is added to the account that is signed in. */
export default function PhoneSignIn({ fan, onDone, reset = false, link = false }) {
  const [step, setStep] = useState('number'); // number | code | name | password
  const [pw, setPw] = useState('');
  const [num, setNum] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [adult, setAdult] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const confirm = useRef(null), idToken = useRef(''), verifier = useRef(null), box = useRef(null);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => () => { try { verifier.current?.clear(); } catch {} }, []);

  const digits = num.replace(/\D/g, '');
  const e164 = num.trim().startsWith('+') ? `+${digits}` : `+91${digits.replace(/^0/, '')}`; // India by default

  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); } catch (x) { setErr(niceAuthError(x)); } finally { setBusy(false); } };

  const afterVerify = async () => {
    if (link) { await fanPost('/api/fans/me/phone', { idToken: idToken.current }); return onDone?.(); }
    if (reset) return setStep('password');
    const r = await fan.phoneLogin(idToken.current);
    if (r.needName) setStep('name'); else onDone?.();
  };

  const sendCode = () => run(async () => {
    if (!/^\+\d{10,15}$/.test(e164)) throw new Error('Enter a valid mobile number');
    confirm.current = await sendPhoneCode(e164, box.current, verifier, step === 'code');
    if (confirm.current.auto) { idToken.current = await confirm.current.confirm(); return afterVerify(); }
    setStep('code'); setCode(''); setWait(30);
  });

  const checkCode = () => run(async () => {
    if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code');
    idToken.current = await confirm.current.confirm(code);
    await afterVerify();
  });

  const savePassword = () => run(async () => {
    if (pw.length < 8) throw new Error('Choose a password with at least 8 characters');
    startSession(await fanPost('/api/fans/auth/phone/reset', { idToken: idToken.current, password: pw }));
    onDone?.();
  });

  const finish = () => run(async () => {
    if (name.trim().length < 2) throw new Error('Pick a display name (2+ characters)');
    if (!adult) throw new Error('You must be 18 or older to join');
    const r = await fan.phoneLogin(idToken.current, name.trim(), true);
    if (r.needName) throw new Error('Please choose a different display name');
    onDone?.();
  });

  const go = (e) => { e.preventDefault(); if (busy) return; step === 'number' ? sendCode() : step === 'code' ? checkCode() : step === 'password' ? savePassword() : finish(); };

  return (
    <div className="auth__phone" onKeyDown={(e) => { if (e.key === 'Enter') go(e); }}>
      {step === 'number' && (
        <label className="auth__field">
          <span>Mobile number</span>
          <div className="auth__input"><Phone size={16} /><input type="tel" inputMode="tel" value={num} onChange={(e) => setNum(e.target.value)} placeholder="98765 43210" maxLength={18} autoComplete="tel" /></div>
          <small className="auth__hint">Indian numbers by default. Start with + for other countries.</small>
        </label>
      )}
      {step === 'code' && (
        <label className="auth__field">
          <span>Code sent to {e164}</span>
          <div className="auth__input"><KeyRound size={16} /><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" autoComplete="one-time-code" autoFocus /></div>
          <small className="auth__hint">
            <button type="button" className="auth__link" onClick={() => setStep('number')} disabled={busy}>Change number</button>
            {' · '}
            {wait > 0 ? `Resend in ${wait}s` : <button type="button" className="auth__link" onClick={sendCode} disabled={busy}>Resend code</button>}
          </small>
        </label>
      )}
      {step === 'name' && (
        <label className="auth__field">
          <span>Display name</span>
          <div className="auth__input"><User size={16} /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="How fans will see you" maxLength={30} autoComplete="nickname" autoFocus /></div>
        </label>
      )}
      {step === 'password' && (
        <label className="auth__field">
          <span>New password</span>
          <div className="auth__input"><Lock size={16} /><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" maxLength={128} autoComplete="new-password" autoFocus /></div>
        </label>
      )}
      {step === 'name' && (
        <label className="auth__adult">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
          <span>I’m 18 or older</span>
        </label>
      )}
      <div ref={box} />
      {err && <p className="auth__error" role="alert"><AlertCircle size={15} /> {err}</p>}
      <button type="button" className="club-btn club-btn--primary auth__submit" onClick={go} disabled={busy}>
        {busy ? 'Please wait…' : step === 'number' ? 'Send code' : step === 'code' ? 'Verify' : step === 'password' ? 'Save new password' : 'Create account'}
      </button>
    </div>
  );
}

