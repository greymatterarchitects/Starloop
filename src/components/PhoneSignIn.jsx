import { useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound, Phone, User } from 'lucide-react';

let configP = null; // Firebase web config from our server – asked once per visit
export const phoneConfig = () => (configP ||= fetch('/api/fans/auth/phone/config').then((r) => r.json()).catch(() => ({ ready: false })));

let authP = null;
async function firebaseAuth(cfg) {
  authP ||= (async () => {
    const [{ initializeApp }, auth] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId });
    return { auth: auth.getAuth(app), ...auth };
  })();
  return authP;
}

/** Mobile number + SMS code sign-in (works for new and returning fans). Firebase sends and checks the code. */
export default function PhoneSignIn({ fan, onDone }) {
  const [step, setStep] = useState('number'); // number | code | name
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

  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); } catch (x) { setErr(nice(x)); } finally { setBusy(false); } };

  const sendCode = () => run(async () => {
    if (!/^\+\d{10,15}$/.test(e164)) throw new Error('Enter a valid mobile number');
    const cfg = await phoneConfig();
    const fb = await firebaseAuth(cfg);
    // Invisible reCAPTCHA stops bots from sending SMS (and running up the bill).
    if (!verifier.current) verifier.current = new fb.RecaptchaVerifier(fb.auth, box.current, { size: 'invisible' });
    confirm.current = await fb.signInWithPhoneNumber(fb.auth, e164, verifier.current);
    setStep('code'); setCode(''); setWait(30);
  });

  const checkCode = () => run(async () => {
    if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code');
    const cred = await confirm.current.confirm(code);
    idToken.current = await cred.user.getIdToken();
    const r = await fan.phoneLogin(idToken.current);
    if (r.needName) setStep('name'); else onDone?.();
  });

  const finish = () => run(async () => {
    if (name.trim().length < 2) throw new Error('Pick a display name (2+ characters)');
    if (!adult) throw new Error('You must be 18 or older to join');
    await fan.phoneLogin(idToken.current, name.trim(), true);
    onDone?.();
  });

  const go = (e) => { e.preventDefault(); if (busy) return; step === 'number' ? sendCode() : step === 'code' ? checkCode() : finish(); };

  return (
    <div className="auth__phone" onKeyDown={(e) => { if (e.key === 'Enter') go(e); }}>
      {step === 'number' && (
        <label className="auth__field">
          <span>Mobile number</span>
          <div className="auth__input"><Phone size={16} /><input type="tel" inputMode="tel" value={num} onChange={(e) => setNum(e.target.value)} placeholder="98765 43210" maxLength={18} autoComplete="tel" autoFocus /></div>
          <small className="auth__hint">Indian numbers by default. Start with + for other countries.</small>
        </label>
      )}
      {step === 'code' && (
        <label className="auth__field">
          <span>Code sent to {e164}</span>
          <div className="auth__input"><KeyRound size={16} /><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit code" autoComplete="one-time-code" autoFocus /></div>
          <small className="auth__hint">
            <button type="button" className="auth__link" onClick={() => setStep('number')}>Change number</button>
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
      {step === 'name' && (
        <label className="auth__adult">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
          <span>I’m 18 or older</span>
        </label>
      )}
      <div ref={box} />
      {err && <p className="auth__error" role="alert"><AlertCircle size={15} /> {err}</p>}
      <button type="button" className="club-btn club-btn--primary auth__submit" onClick={go} disabled={busy}>
        {busy ? 'Please wait…' : step === 'number' ? 'Send code' : step === 'code' ? 'Verify' : 'Create account'}
      </button>
    </div>
  );
}

function nice(x) {
  const c = x?.code || '';
  if (c.includes('invalid-verification-code')) return 'Wrong code. Check the SMS and try again';
  if (c.includes('code-expired')) return 'That code has expired. Send a new one';
  if (c.includes('too-many-requests') || c.includes('quota')) return 'Too many tries. Please wait a while and try again';
  if (c.includes('operation-not-allowed') || c.includes('billing-not-enabled')) return 'Mobile sign-in isn’t available for this number yet. Please use Email for now';
  if (c.includes('invalid-phone-number')) return 'Enter a valid mobile number';
  return x?.message?.replace(/^Firebase: /, '') || 'Something went wrong. Please try again';
}
