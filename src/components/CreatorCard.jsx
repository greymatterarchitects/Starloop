import { useEffect, useState } from 'react';
import { BadgeCheck, Megaphone } from 'lucide-react';
import { fanGet, fanPost } from '../fan.js';
import { useT } from '../i18n.js';

/** Creator program (#86): fan-page admins apply for a verified Creator badge. */
export default function CreatorCard({ fan }) {
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ platform: 'instagram', handle: '', followers: '', star: '' });
  const [msg, setMsg] = useState('');
  const { t } = useT();
  const load = () => fanGet('/api/fans/creator/mine').then(setState).catch(() => {});
  useEffect(() => { if (fan.registered) load(); }, [fan.id]);
  if (!fan.registered || !state) return null;
  if (state.creator) return <section className="creator creator--on"><BadgeCheck size={18} /> <span>{t('You’re a verified StarLoop Creator.')}</span></section>;
  const pending = state.app?.status === 'pending';
  const submit = async (e) => {
    e.preventDefault(); setMsg('');
    try { await fanPost('/api/fans/creator/apply', { ...f, followers: Number(String(f.followers).replace(/\D/g, '')) }); setOpen(false); load(); }
    catch (x) { setMsg(x.message); }
  };
  return (
    <section className="creator">
      <header><b><Megaphone size={16} /> {t('Run a fan page?')}</b>{pending && <small className="creator__pending">{t('Under review')}</small>}</header>
      <p>{t('Fan-page admins with 1,000+ followers get a verified Creator badge and get featured in clubs.')}</p>
      {!open && !pending && <button type="button" className="club-btn" onClick={() => setOpen(true)}>{t('Apply for Creator badge')}</button>}
      {open && (
        <form className="creator__form" onSubmit={submit}>
          <select className="sheet__input" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}>
            {[['instagram', 'Instagram'], ['youtube', 'YouTube'], ['x', 'X'], ['facebook', 'Facebook'], ['sharechat', 'ShareChat'], ['moj', 'Moj']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input className="sheet__input" value={f.handle} onChange={(e) => setF({ ...f, handle: e.target.value })} placeholder="@yourfanpage" maxLength={41} />
          <input className="sheet__input" value={f.followers} onChange={(e) => setF({ ...f, followers: e.target.value })} placeholder={t('Followers (e.g. 25000)')} inputMode="numeric" />
          <input className="sheet__input" value={f.star} onChange={(e) => setF({ ...f, star: e.target.value })} placeholder={t('Which star is your page about?')} maxLength={80} />
          {msg && <p className="error-note">{msg}</p>}
          <div className="security__row"><button className="club-btn club-btn--primary">{t('Send application')}</button><button type="button" className="club-btn" onClick={() => setOpen(false)}>{t('Cancel')}</button></div>
        </form>
      )}
    </section>
  );
}
