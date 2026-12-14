import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fanPost } from '../fan.js';
import PhoneSignIn, { phoneConfig } from './PhoneSignIn.jsx';
import GoogleButton from './GoogleButton.jsx';
import { AlertCircle, Check, Eye, EyeOff, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const COMMON = ['password', '12345678', '123456789', 'qwerty', 'iloveyou', 'abcd1234', 'starloop', 'letmein', 'welcome'];

/** How strong a new password is: 0–4, with the checks fans see ticked off. */
export function strength(pw, email, name) {
  const checks = {
    length: pw.length >= 8,
    mix: /[a-z]/i.test(pw) && /[^a-z]/i.test(pw),
    notCommon: pw.length > 0 && !COMMON.some((c) => pw.toLowerCase().includes(c)) && !/^(.)\1+$/.test(pw),
    notPersonal: pw.length > 0 && !(email.split('@')[0].length >= 4 && pw.toLowerCase().includes(email.split('@')[0].toLowerCase()))
      && !(name.trim().length >= 4 && pw.toLowerCase().includes(name.toLowerCase().replace(/\s+/g, ''))),
  };
  const ok = checks.length && checks.mix && checks.notCommon && checks.notPersonal;
  // A password that fails any required check is never shown as better than "Weak".
  let score = ok ? (pw.length >= 12 ? 4 : pw.length >= 10 ? 3 : 2) : Math.min(1, Object.values(checks).filter(Boolean).length - 2);
  if (score < 0) score = 0;
  return { checks, score, ok };
}
export const LEVEL = ['Too weak', 'Weak', 'Okay', 'Good', 'Strong'];

/** Sign up / log in sheet. Opens on <body>, above everything on the page. */
export default function AuthSheet({ fan, onClose, onDone, initialMode = 'signup' }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [touched, setTouched] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [adult, setAdult] = useState(false);
  const [website, setWebsite] = useState(''); // hidden trap field: people never fill it, bots do
  const [phoneOn, setPhoneOn] = useState(false); // mobile sign-in is offered once Firebase is set up
  const [method, setMethod] = useState('email');
  useEffect(() => { phoneConfig().then((c) => { if (c.ready) { setPhoneOn(true); setMethod('phone'); } }); }, []);
  const [mailOn, setMailOn] = useState(false); // email reset links are offered once the email service is set up
  useEffect(() => { if (forgot) fetch('/api/fans/auth/reset-available').then((r) => r.json()).then((d) => setMailOn(!!d.available)).catch(() => {}); }, [forgot]);
  const openedAt = useRef(Date.now());
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, [mode]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const signup = mode === 'signup';
  const st = useMemo(() => strength(password, email, name), [password, email, name]);
  const problems = {
    name: signup && name.trim().length < 2 ? 'Pick a display name (2+ characters)' : '',
    email: !EMAIL_RE.test(email.trim()) ? 'Enter a valid email' : '',
    adult: signup && !adult ? 'You must be 18 or older to join' : '',
    password: signup ? (!st.ok ? 'Choose a stronger password' : '') : (!password ? 'Enter your password' : ''),
  };
  const valid = !problems.name && !problems.email && !problems.password && !problems.adult;
  const showProblem = (k) => touched[k] && problems[k];

  const submit = async (e) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true, adult: true });
    if (!valid || busy) return;
    setErr(''); setBusy(true);
    try {
      if (signup) await fan.signup(email.trim(), password, name.trim(), { elapsed: Date.now() - openedAt.current, website, adult: true });
      else await fan.login(email.trim(), password);
      onDone?.();
    } catch (x) {
      setErr(x.message || 'Something went wrong. Please try again');
      if (x.status === 409) { setMode('login'); setPassword(''); }
    } finally { setBusy(false); }
  };
  const switchMode = (m) => { setMode(m); setErr(''); setTouched({}); setForgot(false); };

  return createPortal(
    <div className="sheet sheet--top sheet--auth" onClick={onClose}>
      <form className="sheet__panel auth" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <header className="auth__head">
          <div>
            <b>{signup ? 'Create your fan account' : 'Welcome back'}</b>
            <small>{signup ? 'Join fan clubs, vote in battles and earn Stars' : 'Log in to your StarLoop account'}</small>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>

        <div className="seg seg--wide auth__tabs" role="tablist">
          <button type="button" role="tab" aria-selected={signup} className={signup ? 'is-active' : ''} onClick={() => switchMode('signup')}>Sign up</button>
          <button type="button" role="tab" aria-selected={!signup} className={!signup ? 'is-active' : ''} onClick={() => switchMode('login')}>Log in</button>
        </div>

        {phoneOn && !forgot && <GoogleButton fan={fan} onDone={onDone} />}
        {phoneOn && !forgot && <div className="auth__or"><span>or</span></div>}
        {phoneOn && !forgot && (
          <div className="auth__method">
            <button type="button" className={method === 'phone' ? 'is-on' : ''} onClick={() => setMethod('phone')}>Mobile number</button>
            <button type="button" className={method === 'email' ? 'is-on' : ''} onClick={() => setMethod('email')}>Email</button>
          </div>
        )}
        {forgot && phoneOn ? (
          <div className="auth__reset">
            <small className="auth__hint">Verify the mobile number on your account, then choose a new password.</small>
            <PhoneSignIn fan={fan} onDone={onDone} reset />
            {mailOn && <><div className="auth__or"><span>or</span></div><ForgotForm initialEmail={email} /></>}
            <div className="auth__or"><span>or</span></div>
            <small className="auth__hint">No mobile number on your account? Continue with Google using the same email, then set a new password in your Profile.</small>
            <GoogleButton fan={fan} onDone={onDone} />
            <button type="button" className="auth__link" onClick={() => setForgot(false)}>Back to log in</button>
          </div>
        ) : method === 'phone' ? <PhoneSignIn fan={fan} onDone={onDone} /> : <>
        {signup && (
          <label className={`auth__field ${showProblem('name') ? 'is-bad' : ''}`}>
            <span>Display name</span>
            <div className="auth__input"><User size={16} /><input ref={first} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, name: true }))} placeholder="How fans will see you" maxLength={30} autoComplete="nickname" /></div>
            {showProblem('name') && <em>{problems.name}</em>}
          </label>
        )}
        <label className={`auth__field ${showProblem('email') ? 'is-bad' : ''}`}>
          <span>Email</span>
          <div className="auth__input"><Mail size={16} /><input ref={signup ? null : first} type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, email: true }))} placeholder="you@example.com" maxLength={120} autoComplete="email" autoCapitalize="off" spellCheck={false} /></div>
          {showProblem('email') && <em>{problems.email}</em>}
        </label>
        <label className={`auth__field ${showProblem('password') ? 'is-bad' : ''}`}>
          <span>Password</span>
          <div className="auth__input">
            <Lock size={16} />
            <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
              onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock'))} onBlur={() => setTouched((t) => ({ ...t, password: true }))}
              placeholder={signup ? 'At least 8 characters' : 'Your password'} maxLength={128} autoComplete={signup ? 'new-password' : 'current-password'} />
            <button type="button" className="auth__eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          {caps && <em className="auth__warn">Caps Lock is on</em>}
          {!signup && showProblem('password') && <em>{problems.password}</em>}
        </label>

        {signup && password && (
          <div className="auth__strength" aria-live="polite">
            <div className="auth__meter"><i style={{ width: `${(st.score / 4) * 100}%` }} className={`lv${st.score}`} /></div>
            <small>{LEVEL[st.score]}</small>
            <ul>
              <li className={st.checks.length ? 'ok' : ''}><Check size={12} /> 8+ characters</li>
              <li className={st.checks.mix ? 'ok' : ''}><Check size={12} /> Letters and a number or symbol</li>
              <li className={st.checks.notCommon ? 'ok' : ''}><Check size={12} /> Not a common password</li>
              <li className={st.checks.notPersonal ? 'ok' : ''}><Check size={12} /> Doesn’t contain your name or email</li>
            </ul>
          </div>
        )}

        {signup && (
          <label className={`auth__adult ${showProblem('adult') ? 'is-bad' : ''}`}>
            <input type="checkbox" checked={adult} onChange={(e) => { setAdult(e.target.checked); setTouched((t) => ({ ...t, adult: true })); }} />
            <span>I’m 18 or older</span>
            {showProblem('adult') && <em>{problems.adult}</em>}
          </label>
        )}
        {!signup && (
          <button type="button" className="auth__link" onClick={() => setForgot((v) => !v)}>Forgot password?</button>
        )}
        {forgot && !phoneOn && <ForgotForm initialEmail={email} />}

        {/* Hidden from people; bots fill it in and get turned away. */}
        <input className="auth__trap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />

        {err && <p className="auth__error" role="alert"><AlertCircle size={15} /> {err}</p>}

        <button className="club-btn club-btn--primary auth__submit" disabled={busy || (Object.keys(touched).length > 0 && !valid)}>
          {busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'}
        </button>
        </>}
        <p className="auth__fine"><ShieldCheck size={13} /> <span>{signup ? <>By signing up you agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy policy</a>. One account per person.</> : 'Your password is stored securely and never shown to anyone.'}</span></p>
      </form>
    </div>,
    document.body,
  );
}

/** "Forgot password?": emails a one-time reset link. The answer is the same whether or not the account exists. */
function ForgotForm({ initialEmail }) {
  const [email, setEmail] = useState(initialEmail || '');
  const [state, setState] = useState('idle'); // idle | busy | sent | unavailable
  const [err, setErr] = useState('');
  const send = async () => {
    if (!EMAIL_RE.test(email.trim())) return setErr('Enter the email you signed up with');
    setErr(''); setState('busy');
    try { await fanPost('/api/fans/auth/forgot', { email: email.trim() }); setState('sent'); }
    catch (x) { if (x.status === 503) setState('unavailable'); else { setErr(x.message); setState('idle'); } }
  };
  if (state === 'sent') return <p className="auth__note">If an account uses <b>{email.trim()}</b>, we’ve emailed a link to reset the password. It works once and expires in 30 minutes. Check your spam folder too.</p>;
  if (state === 'unavailable') return <p className="auth__note">Password reset by email isn’t available yet. If you’re locked out, create a new account; your old one stays safe.</p>;
  return (
    <div className="auth__forgot">
      <small>We’ll email you a link to choose a new password.</small>
      <div className="auth__input"><Mail size={16} /><input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } }} placeholder="you@example.com" autoComplete="email" autoCapitalize="off" /></div>
      {err && <em className="auth__forgot-err">{err}</em>}
      <button type="button" className="club-btn" onClick={send} disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Email me a reset link'}</button>
    </div>
  );
}
