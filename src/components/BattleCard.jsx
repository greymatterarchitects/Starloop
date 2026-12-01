import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Share2, Swords, Trophy } from 'lucide-react';
import { shareLink } from '../share.js';
import { useT } from '../i18n.js';
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));
import { fanGet, peekFan, fanPost } from '../fan.js';
import { Avatar, Skel } from './ui.jsx';

const enc = encodeURIComponent;
const left = (iso) => {
  const ms = new Date(iso) - Date.now();
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
  return ms <= 0 ? 'ended' : d > 0 ? `${d}d ${h}h left` : `${h}h left`;
};

/** Weekly Star vs Star battle for an industry. Votes from a star's Top 10 fans count double. */
export default function BattleCard({ industry, fan, requireFan }) {
  const [data, setData] = useState(() => peekFan(`/api/fans/battle?industry=${industry}`));
  const [err, setErr] = useState('');
  const [sharing, setSharing] = useState(false);
  const [sharingResult, setSharingResult] = useState(false);
  const { t } = useT();
  const load = useCallback(() => fanGet(`/api/fans/battle?industry=${industry}`).then(setData).catch((e) => setErr(e.message)), [industry, fan.id]);
  useEffect(() => { setData(null); load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  const b = data?.current;
  const vote = (pick) => requireFan(async () => {
    setErr('');
    try { await fanPost('/api/fans/battle/vote', { industry, pick }); await load(); } catch (e) { if (e.status === 401) throw e; setErr(e.message); }
  });
  if (!data) return <section className="battle"><Skel h={150} r={22} /></section>;
  if (!b) return null;
  const total = b.a.weighted + b.b.weighted;
  const pa = total ? Math.round((b.a.weighted / total) * 100) : 50;
  const L = data.last;
  const lastTotal = L ? L.a.weighted + L.b.weighted : 0;
  const lastWinner = L && lastTotal && L.a.weighted !== L.b.weighted ? (L.a.weighted > L.b.weighted ? L.a : L.b) : null;
  const lastLoser = lastWinner && (lastWinner === L.a ? L.b : L.a);
  const winPct = lastWinner ? Math.round((lastWinner.weighted / lastTotal) * 100) : 0;
  const weekNo = L ? Math.ceil(((new Date(L.week) - new Date(new Date(L.week).getFullYear(), 0, 1)) / 864e5 + 1) / 7) : 0;
  const side = (k) => {
    const s = b[k];
    const mine = b.myVote === k;
    return (
      <div className={`battle__side battle__side--${k} ${mine ? 'is-mine' : ''}`}>
        <Link to={`/star/${enc(s.id)}`} className="battle__star">
          <span className="battle__ring"><Avatar src={s.image} name={s.name} size={64} /></span>
          <b>{s.name}</b>
        </Link>
        <span className="battle__votes">{s.weighted} {s.weighted === 1 ? "pt" : "pts"} · {s.votes} {s.votes === 1 ? "vote" : "votes"}</span>
        {b.myVote ? (mine && <span className="battle__mine">{t('Your vote')}</span>) : <button className="battle__btn" onClick={() => vote(k)}>{t('Vote')}</button>}
      </div>
    );
  };
  return (
    <section className="battle">
      <header className="battle__head">
        <b><Swords size={16} /> {t('Star vs Star')}</b>
        <small>Week of {new Date(b.week).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {left(b.endsAt)}</small>
      </header>
      <div className="battle__arena">
        {side('a')}
        <span className="battle__vs">VS</span>
        {side('b')}
      </div>
      <div className="battle__bar" aria-label={`${b.a.name} ${pa}%, ${b.b.name} ${100 - pa}%`}>
        <i style={{ width: `${pa}%` }} /><em>{pa}%</em><em>{100 - pa}%</em>
      </div>
      <p className="battle__note">{t('One vote per fan. Votes from a star’s Top 10 fans count double.')}</p>
      {err && <p className="error-note">{err}</p>}
      <button type="button" className="share-chip battle__share" onClick={() => setSharing(true)}><Share2 size={14} /> {t('Rally fans to vote')}</button>
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            onClose={() => setSharing(false)}
            filename={`starloop-battle-${b.week}.png`}
            card={{ eyebrow: 'Star vs Star battle', image: b.a.image, image2: b.b.image, big: `${pa}% – ${100 - pa}%`, title: `${b.a.name} vs ${b.b.name}`, sub: b.myVote ? `I voted for ${b[b.myVote].name}. ${left(b.endsAt)} to vote!` : `${left(b.endsAt)}. Who are you backing?`, footer: 'Vote on StarLoop' }}
            text={b.myVote ? `I voted for ${b[b.myVote].name} in ${b.a.name} vs ${b.b.name}! Add your vote on StarLoop:` : `${b.a.name} vs ${b.b.name}: who wins this week? Vote on StarLoop:`}
            url={shareLink('battle', (b.myVote ? b[b.myVote] : b.a).id, { vs: (b.myVote === 'b' ? b.a : b.b).name })}
          />
        </Suspense>
      )}
      {lastWinner && (
        <div className="battle__result">
          <span className="battle__result-ring"><Avatar src={lastWinner.image} name={lastWinner.name} size={40} /></span>
          <p><Trophy size={13} /> {t('Last week’s champion:')} <Link to={`/star/${enc(lastWinner.id)}`}>{lastWinner.name}</Link><br />
            <small>{t('won {p}% to {q}% against {name}', { p: winPct, q: 100 - winPct, name: lastLoser.name })}</small></p>
          <button type="button" className="share-chip" onClick={() => setSharingResult(true)}><Share2 size={13} /> {t('Share result')}</button>
        </div>
      )}
      {sharingResult && lastWinner && (
        <Suspense fallback={null}>
          <ShareSheet
            onClose={() => setSharingResult(false)}
            filename={`starloop-result-${L.week}.png`}
            card={{ eyebrow: `Star vs Star · Week ${weekNo} result`, image: lastWinner.image, image2: lastLoser.image, big: `${winPct}%`, title: `${lastWinner.name} wins!`, sub: `Beat ${lastLoser.name} ${winPct}%–${100 - winPct}% · ${L.a.votes + L.b.votes} fans voted`, footer: 'New battle is live on StarLoop' }}
            text={`🏆 ${lastWinner.name} beat ${lastLoser.name} ${winPct}%–${100 - winPct}% in this week's Star vs Star! New battle is live, vote now:`}
            url={shareLink('battle', lastWinner.id, { vs: lastLoser.name })}
          />
        </Suspense>
      )}
    </section>
  );
}
