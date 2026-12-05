import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fanGet, fanPost, useFan } from '../fan.js';
import { Heart, Trash2 } from 'lucide-react';
import { useLocal } from '../api.js';
import { Avatar, BellButton, BottomNavHome, Logo } from '../components/ui.jsx';
import SearchBox from '../components/SearchBox.jsx';
import { AuthSheet } from './StarClub.jsx';
import InviteCard from '../components/InviteCard.jsx';
import StarsWallet from '../components/StarsWallet.jsx';
import AccountSecurity from '../components/AccountSecurity.jsx';
import FanHub from '../components/FanHub.jsx';
import CreatorCard from '../components/CreatorCard.jsx';
import InstallPrompt from '../components/InstallPrompt.jsx';
import DeleteAccount from '../components/DeleteAccount.jsx';
import { LANGS, setLang, useT } from '../i18n.js';

export default function Profile() {
  const fan = useFan();
  const [me, setMe] = useLocal('starloop:me', { name: '', favorite: null });
  const [follows, setFollows] = useLocal('starloop:follows', []);
  const [acct, setAcct] = useState(null);
  const [sent, setSent] = useState('');
  useEffect(() => { if (fan.registered) fanGet('/api/fans/me').then(setAcct).catch(() => {}); }, [fan.registered]);
  const resend = () => fanPost('/api/fans/auth/verify/resend').then(() => setSent('Sent! Check your inbox and spam folder.')).catch((e) => setSent(e.message));
  const nav = useNavigate();
  const [auth, setAuth] = useState(false);
  const { t, lang } = useT();

  return (
    <div className="page page--home">
      <header className="topbar"><Logo /><div className="topbar__right"><BellButton /></div></header>
      <section className="card profile">
        <span className="ring ring--sunset"><Avatar src={fan.registered ? fan.me.avatar || me.favorite?.image : me.favorite?.image} name={fan.registered ? fan.me.name : 'Guest'} size={84} /></span>
        <b style={{ fontSize: 20 }}>{fan.registered ? fan.me.name : 'Guest fan'}</b>
        {fan.registered && <Link to={`/fan/${fan.id}`} className="page-sub">Edit name and photo on your fan profile</Link>}
      </section>

      <div className="profile-auth">
        {fan.registered ? (
          <>
            <span>{t('Signed in as')} <b>{fan.me.name}</b></span>
            <Link to={`/fan/${fan.id}`} className="club-btn club-btn--primary">{t('My fan profile')}</Link>
            <button className="club-btn" onClick={fan.logout}>{t('Log out')}</button>
          </>
        ) : (
          <>
            <span>Sign in to join clubs, post, earn Stars and badges and get alerts.</span>
            <button className="club-btn club-btn--primary" onClick={() => setAuth(true)}>{t('Sign up / Log in')}</button>
          </>
        )}
      </div>
      {acct && acct.mailReady && !acct.verified && (
        <div className="verify-banner"><span>{sent || 'Confirm your email to unlock Stars rewards and invite bonuses.'}</span>{!sent && <button className="club-btn" onClick={resend}>Resend email</button>}</div>
      )}
      <FanHub fan={fan} />
      <section className="lang-pick">
        <b>{t('Language')}</b>
        <div className="lang-pick__row">
          {LANGS.map(([code, label]) => (
            <button key={code} type="button" className={lang === code ? 'is-active' : ''} onClick={() => setLang(code)} lang={code}>{label}</button>
          ))}
        </div>
      </section>
      <StarsWallet fan={fan} />
      <InviteCard fan={fan} />
      <CreatorCard fan={fan} />
      <InstallPrompt compact />
      <AccountSecurity fan={fan} />
      {fan.registered && <DeleteAccount acct={acct} />}
      <p className="legal__links" style={{ textAlign: 'center' }}><Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link></p>
      {auth && <AuthSheet fan={fan} onClose={() => setAuth(false)} onDone={() => setAuth(false)} />}

      <h2 className="sec-title">Following ({follows.length})</h2>
      <p className="page-sub">Tap “Follow” inside any star’s story to add them here. Tap ♥ to make them your avatar.</p>
      <SearchBox />
      <div className="follows">
        {follows.map((f) => (
          <div key={f.id} className="follow">
            <button onClick={() => nav(`/star/${encodeURIComponent(f.id)}`)}><Avatar src={f.image} name={f.name} size={56} /><span>{f.name}</span></button>
            <div>
              <button aria-label="Set as avatar" className={me.favorite?.id === f.id ? 'is-on' : ''} onClick={() => setMe({ ...me, favorite: f })}><Heart size={16} /></button>
              <button aria-label="Unfollow" onClick={() => setFollows(follows.filter((x) => x.id !== f.id))}><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </div>
      <BottomNavHome />
    </div>
  );
}
