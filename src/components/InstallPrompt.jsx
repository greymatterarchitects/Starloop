import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useT } from '../i18n.js';

/* "Add StarLoop to your home screen" (#88). Android/desktop Chrome: real install prompt.
   iPhone: short how-to (Share → Add to Home Screen). Hidden once installed or dismissed. */
let deferred = null;
const listeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((l) => l(e)); });
}
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);

export function useInstall() {
  const [ev, setEv] = useState(deferred);
  useEffect(() => { listeners.add(setEv); return () => listeners.delete(setEv); }, []);
  const can = !standalone() && (!!ev || ios());
  const install = async () => { if (!ev) return false; ev.prompt(); await ev.userChoice.catch(() => {}); deferred = null; setEv(null); return true; };
  return { can, ios: ios() && !ev, install };
}

export default function InstallPrompt({ compact = false }) {
  const { can, ios: isIos, install } = useInstall();
  const [hidden, setHidden] = useState(() => Number(localStorage.getItem('starloop:install-hide') || 0) > Date.now());
  const [help, setHelp] = useState(false);
  const { t } = useT();
  if (!can || (hidden && !compact)) return null;
  const dismiss = () => { localStorage.setItem('starloop:install-hide', String(Date.now() + 7 * 864e5)); setHidden(true); };
  return (
    <div className={`install ${compact ? 'install--compact' : ''}`}>
      <img src="/icon-192.png?v=2" alt="" width="40" height="40" />
      <div>
        <b>{t('Get the StarLoop app')}</b>
        <small>{help ? <>{t('Tap')} <Share size={12} /> {t('then “Add to Home Screen”')}</> : t('One tap from your home screen. Works offline, no app store.')}</small>
      </div>
      <button type="button" className="club-btn club-btn--primary" onClick={() => (isIos ? setHelp(true) : install())}><Download size={14} /> {t('Install')}</button>
      {!compact && <button type="button" className="install__x" onClick={dismiss} aria-label="Not now"><X size={16} /></button>}
    </div>
  );
}
