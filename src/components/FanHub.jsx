import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Award, BadgeCheck, Check, ChevronRight, Crown, Flame, Gift, IdCard, Image, Lock, MessagesSquare, Palette, PenLine, Pin, QrCode, ScrollText, Sparkles, Star, Sticker, Ticket, Trophy, Users, Vote, X, Zap } from 'lucide-react';
import { fanGet, fanPost, peekFan } from '../fan.js';
import { Avatar } from './ui.jsx';
import CardSheet from './CardSheet.jsx';
import { certificateCard, idCard, levelCard, topPctCard } from '../cards.js';
import { useT } from '../i18n.js';

export const ACH_ICONS = { vote: Vote, flame: Flame, pen: PenLine, message: MessagesSquare, users: Users, ticket: Ticket, star: Star, sticker: Sticker, image: Image, zap: Zap, crown: Crown, trophy: Trophy };
const RARITY = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };

/** Live fan status (level, cards, stickers, achievements) shared by Profile widgets. */
export function useStatus(fan) {
  const [s, setS] = useState(() => (fan.registered ? peekFan('/api/fans/me/status') : null));
  const load = () => fanGet('/api/fans/me/status').then(setS).catch(() => {});
  useEffect(() => { if (fan.registered) load(); else setS(null); }, [fan.id]);
  return [s, setS, load];
}

/** Profile → level, title, frame, share cards and the daily sticker pack. */
export default function FanHub({ fan }) {
  const [s, setS] = useStatus(fan);
  const [card, setCard] = useState(null);
  const [style, setStyle] = useState(false);
  const [pack, setPack] = useState(null);
  const [msg, setMsg] = useState('');
  const [allAch, setAllAch] = useState(false);
  const { t } = useT();
  if (!fan.registered || !s) return null;

  const pct = Math.min(100, Math.round(((s.points - s.levelFrom) / Math.max(1, s.levelTo - s.levelFrom)) * 100));
  const top = s.clubs[0];
  const cards = [
    { id: 'id', icon: IdCard, label: t('Fan ID card'), make: () => idCard(s), text: `My StarLoop Fan ID · Level ${s.level}`, url: `${location.origin}/fan/${s.id}` },
    { id: 'cert', icon: ScrollText, label: t('Fan since certificate'), make: () => certificateCard(s), text: `Proud StarLoop fan No. ${s.memberNo}`, url: `${location.origin}/fan/${s.id}` },
    top && { id: 'pct', icon: Trophy, label: t('Top {n}% fan', { n: top.pct }), make: () => topPctCard(s, top), text: `I'm in the top ${top.pct}% of ${top.starName} fans on StarLoop!`, url: `${location.origin}/star/${encodeURIComponent(top.starId)}` },
    { id: 'lv', icon: Zap, label: t('Level {n} card', { n: s.level }), make: () => levelCard(s), text: `I just hit fan level ${s.level} on StarLoop`, url: `${location.origin}/fan/${s.id}` },
  ].filter(Boolean);
  const done = s.achievements.filter((a) => a.done).length;
  const shownAch = allAch ? s.achievements : [...s.achievements].sort((a, b) => (b.done - a.done) || (b.have / b.goal - a.have / a.goal)).slice(0, 6);

  const openPack = async () => {
    setMsg('');
    try { const r = await fanPost('/api/fans/stickers/open'); setPack(r); setS(r.status); } catch (e) { setMsg(e.message); }
  };

  return (
    <>
      <section className="hub">
        <div className="hub__top">
          <span className={`frame frame--${s.style.frame}`}><Avatar src={s.avatar || top?.starImage} name={s.name} size={64} /></span>
          <div className="hub__who">
            <b>{s.name} {s.superfan && <BadgeCheck size={16} className="hub__check" aria-label="Verified superfan" />}</b>
            <span className="hub__title">{s.style.title}</span>
            <small>{t('Fan No.')} {String(s.memberNo).padStart(6, '0')}{s.streak > 1 && <> · <Flame size={11} /> {t('{n}-day streak', { n: s.streak })}</>}</small>
          </div>
          <button type="button" className="hub__edit" onClick={() => setStyle(true)} aria-label={t('Customize profile')}><Palette size={16} /></button>
        </div>
        <div className="hub__level">
          <span className="hub__lv">LV {s.level}</span>
          <div className="hub__bar"><i style={{ width: `${pct}%` }} /></div>
          <small>{t('{n} pts to level {l}', { n: Math.max(0, s.levelTo - s.points), l: s.level + 1 })}</small>
        </div>
        <div className="hub__cards">
          {cards.map((c) => { const I = c.icon; return <button key={c.id} type="button" className={`hub__card hub__card--${c.id}`} onClick={() => setCard(c)}><I size={20} /><span>{c.label}</span></button>; })}
        </div>
        <div className="hub__pack">
          <div><b><Gift size={15} /> {t('Daily sticker pack')}</b><small>{t('{n} of {m} collected', { n: Object.keys(s.stickers.have).length, m: s.stickers.all.length })}</small></div>
          <button type="button" className="club-btn club-btn--primary" disabled={!s.stickers.canOpen} onClick={openPack}>{s.stickers.canOpen ? t('Open') : t('Opened today')}</button>
        </div>
        <div className="stickers">
          {s.stickers.all.map((k) => {
            const n = s.stickers.have[k.id];
            return <span key={k.id} className={`sticker sticker--${k.rarity} ${n ? '' : 'is-locked'}`} title={n ? `${k.label} · ${RARITY[k.rarity]}${n > 1 ? ` ×${n}` : ''}` : RARITY[k.rarity]}>{n ? k.emoji : <Lock size={12} />}{n > 1 && <em>×{n}</em>}</span>;
          })}
        </div>
        {msg && <p className="error-note">{msg}</p>}
      </section>

      <section className="ach">
        <header><b><Award size={16} /> {t('Achievements')}</b><small>{done}/{s.achievements.length}</small></header>
        <div className="ach__grid">
          {shownAch.map((a) => { const I = ACH_ICONS[a.icon] || Trophy; return (
            <div key={a.id} className={`ach__item ${a.done ? 'is-done' : ''}`} title={a.desc}>
              <span className="ach__icon"><I size={18} /></span>
              <b>{a.label}</b>
              <small>{a.done ? t('Unlocked') : `${a.have}/${a.goal}`}</small>
              {!a.done && <i className="ach__bar"><i style={{ width: `${(a.have / a.goal) * 100}%` }} /></i>}
              {s.style.pins.includes(a.id) && <Pin size={11} className="ach__pin" />}
            </div>
          ); })}
        </div>
        <button type="button" className="ach__more" onClick={() => setAllAch((v) => !v)}>{allAch ? t('Show less') : t('See all {n}', { n: s.achievements.length })} <ChevronRight size={14} /></button>
      </section>

      <div className="hub-links">
        <Link to="/leaders" className="hub-link"><Trophy size={16} /> {t('Leaderboards')} <ChevronRight size={14} /></Link>
        <Link to={`/poster${top ? `?star=${encodeURIComponent(top.starId)}` : ''}`} className="hub-link"><QrCode size={16} /> {t('QR poster for your college or theatre')} <ChevronRight size={14} /></Link>
      </div>

      {card && <CardSheet title={card.label} make={card.make} text={card.text} url={card.url} filename={`starloop-${card.id}.png`} onClose={() => setCard(null)} />}
      {style && <StyleSheet s={s} onSaved={setS} onClose={() => setStyle(false)} />}
      {pack && createPortal(
        <div className="sheet sheet--center" onClick={() => setPack(null)}>
          <div className="pack-reveal" onClick={(e) => e.stopPropagation()}>
            <span className={`pack-reveal__sticker sticker--${pack.sticker.rarity}`}>{pack.sticker.emoji}</span>
            <small className={`pack-reveal__rarity rarity--${pack.sticker.rarity}`}>{RARITY[pack.sticker.rarity]}</small>
            <b>{pack.sticker.label}</b>
            <p>{pack.fresh ? t('New sticker for your collection!') : t('Duplicate! Trade bragging rights with friends.')}</p>
            <button type="button" className="club-btn club-btn--primary" onClick={() => setPack(null)}>{t('Nice!')}</button>
          </div>
        </div>, document.body)}
    </>
  );
}

/** Pick title, avatar frame, profile theme (a star) and up to 3 pinned achievements. */
function StyleSheet({ s, onSaved, onClose }) {
  const [frame, setFrame] = useState(s.style.frame);
  const [title, setTitle] = useState(s.style.title);
  const [theme, setTheme] = useState(s.style.theme?.starId || '');
  const [pins, setPins] = useState(s.style.pins);
  const [err, setErr] = useState('');
  const { t } = useT();
  const themes = s.clubs.filter((c) => c.starImage);
  const save = async () => {
    try {
      const th = themes.find((c) => c.starId === theme);
      onSaved(await fanPost('/api/fans/me/style', { frame, title, pins, theme: th ? { starId: th.starId, name: th.starName, image: th.starImage } : null }));
      onClose();
    } catch (e) { setErr(e.message); }
  };
  const togglePin = (id) => setPins((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
  return createPortal(
    <div className="sheet" onClick={onClose}>
      <div className="sheet__panel sheet__panel--tall style-sheet" onClick={(e) => e.stopPropagation()}>
        <header><b><Sparkles size={16} /> {t('Customize profile')}</b><button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        <h4>{t('Avatar frame')}</h4>
        <div className="style-sheet__frames">
          {s.frames.map((f) => (
            <button key={f.id} type="button" disabled={!f.unlocked} className={frame === f.id ? 'is-on' : ''} onClick={() => setFrame(f.id)} title={f.unlocked ? f.label : f.how}>
              <span className={`frame frame--${f.id}`}><Avatar src={s.avatar} name={s.name} size={44} /></span>
              <small>{f.unlocked ? f.label : <><Lock size={10} /> {f.how}</>}</small>
            </button>
          ))}
        </div>
        <h4>{t('Fan title')}</h4>
        <div className="style-sheet__chips">
          {s.titles.map((x) => <button key={x} type="button" className={title === x ? 'is-on' : ''} onClick={() => setTitle(x)}>{title === x && <Check size={12} />} {x}</button>)}
        </div>
        <small className="style-sheet__hint">{t('Level up to unlock Warrior (5), Guardian (10), Commander (20) and Legend (35).')}</small>
        {themes.length > 0 && <>
          <h4>{t('Profile theme')}</h4>
          <div className="style-sheet__themes">
            <button type="button" className={!theme ? 'is-on' : ''} onClick={() => setTheme('')}><span className="style-sheet__none" /><small>{t('Default')}</small></button>
            {themes.map((c) => <button key={c.starId} type="button" className={theme === c.starId ? 'is-on' : ''} onClick={() => setTheme(c.starId)}><Avatar src={c.starImage} name={c.starName} size={44} /><small>{c.starName.split(' ')[0]}</small></button>)}
          </div>
        </>}
        <h4>{t('Pinned achievements')} <small>({pins.length}/3)</small></h4>
        <div className="style-sheet__chips">
          {s.achievements.filter((a) => a.done).map((a) => <button key={a.id} type="button" className={pins.includes(a.id) ? 'is-on' : ''} onClick={() => togglePin(a.id)}><Pin size={11} /> {a.label}</button>)}
          {!s.achievements.some((a) => a.done) && <small className="style-sheet__hint">{t('Unlock achievements to pin them on your profile.')}</small>}
        </div>
        {err && <p className="error-note">{err}</p>}
        <footer><button type="button" className="club-btn" onClick={onClose}>{t('Cancel')}</button><button type="button" className="club-btn club-btn--primary" onClick={save}>{t('Save')}</button></footer>
      </div>
    </div>,
    document.body,
  );
}
