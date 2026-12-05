import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fanPost } from '../fan.js';
import { Logo } from '../components/ui.jsx';

/** Opened from the emailed link (/verify?token=…). */
export default function Verify() {
  const [sp] = useSearchParams();
  const [state, setState] = useState('busy');
  const [err, setErr] = useState('');
  useEffect(() => {
    fanPost('/api/fans/auth/verify', { token: sp.get('token') || '' }).then(() => setState('ok')).catch((e) => { setErr(e.message); setState('bad'); });
  }, []);
  return (
    <div className="page page--disc legal" style={{ textAlign: 'center', paddingTop: 60 }}>
      <Logo variant="solid" />
      {state === 'busy' && <p className="disc-sub">Confirming your email…</p>}
      {state === 'ok' && <><h1 className="disc-title">Email confirmed ✅</h1><p className="disc-sub">Stars rewards and invite bonuses are unlocked.</p></>}
      {state === 'bad' && <><h1 className="disc-title">Link didn’t work</h1><p className="disc-sub">{err}</p></>}
      <p><Link className="club-btn club-btn--primary" to="/profile">Go to my profile</Link></p>
    </div>
  );
}
