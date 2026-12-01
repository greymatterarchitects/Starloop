import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Check, Flame, Share2, Sparkles, Target } from 'lucide-react';
import { fanGet, fanPost, peekFan } from '../fan.js';
import { shareLink } from '../share.js';
import { useT } from '../i18n.js';
import { Avatar } from './ui.jsx';
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));

function Question({ p, onPick, t }) {
  const voted = !!p.mine || !p.open;
  return (
    <div className="pred__q">
      <p className="pred__question">{p.question}</p>
      <div className="pred__options">
        {p.options.map((o) => {
          const pct = p.total ? Math.round(((p.counts[o.id] || 0) / p.total) * 100) : 0;
          const right = p.answer === o.id, mine = p.mine === o.id;
          return (
            <button key={o.id} type="button" disabled={voted} onClick={() => onPick(p, o.id)}
              className={`pred__opt ${mine ? 'is-mine' : ''} ${right ? 'is-right' : ''} ${p.answer && mine && !right ? 'is-wrong' : ''}`}>
              {voted && <i style={{ width: `${pct}%` }} />}
              {o.image && <Avatar src={o.image} name={o.label} size={26} />}
              <span>{o.label}</span>
              {voted && <em>{pct}%</em>}
              {right && <Check size={14} />}
            </button>
          );
        })}
      </div>
      <small className="pred__meta">{p.answer ? t('Settled') : p.open ? (p.mine ? t('Locked in · result tomorrow') : t('{n} fans picked', { n: p.total })) : t('Closed')}</small>
    </div>
  );
}

/** Daily prediction ("Who will be #1 trending tomorrow?") plus any custom ones; correct picks earn Stars. */
export default function PredictionCard({ industry, fan, requireFan }) {
  const url = `/api/fans/predictions?industry=${industry}`;
  const [data, setData] = useState(() => peekFan(url));
  const [err, setErr] = useState('');
  const [sharing, setSharing] = useState(null);
  const { t } = useT();
  const load = useCallback(() => fanGet(url).then(setData).catch(() => {}), [url, fan.id]);
  useEffect(() => { setData(peekFan(url)); load(); }, [load]);
  const pick = (p, option) => requireFan(async () => {
    setErr('');
    try { await fanPost(`/api/fans/predictions/${encodeURIComponent(p.id)}`, { option }); await load(); setSharing({ p, option }); }
    catch (e) { if (e.status === 401) throw e; setErr(e.message); }
  });
  if (!data?.today && !data?.custom?.length) return null;
  const y = data.yesterday;
  const yWinner = y?.answer && y.options.find((o) => o.id === y.answer);
  return (
    <section className="pred">
      <header>
        <b><Target size={16} /> {t('Predict & win')}</b>
        <span className="pred__reward"><Sparkles size={12} /> +{data.reward} {t('Stars if right')}</span>
      </header>
      {data.streak?.streak > 0 && <p className="pred__streak"><Flame size={13} /> {t('{n} correct in a row', { n: data.streak.streak })}</p>}
      {data.today && <Question p={data.today} onPick={pick} t={t} />}
      {data.custom.map((p) => <Question key={p.id} p={p} onPick={pick} t={t} />)}
      {yWinner && <p className="pred__yesterday">{t("Yesterday's answer:")} <b>{yWinner.label}</b>{y.mine ? (y.mine === y.answer ? ` · ${t('you got it!')}` : ` · ${t('better luck today')}`) : ''}</p>}
      {err && <p className="error-note">{err}</p>}
      {sharing && (
        <Suspense fallback={null}>
          <ShareSheet
            onClose={() => setSharing(null)}
            filename={`starloop-prediction-${sharing.p.id.replace(/[^a-z0-9]+/gi, '-')}.png`}
            card={{ eyebrow: 'My prediction', image: sharing.p.options.find((o) => o.id === sharing.option)?.image || undefined, title: sharing.p.question, big: undefined, sub: `I picked ${sharing.p.options.find((o) => o.id === sharing.option)?.label}. What's your call?`, footer: 'Predict on StarLoop' }}
            text={`${sharing.p.question} I picked ${sharing.p.options.find((o) => o.id === sharing.option)?.label}! Make your prediction:`}
            url={shareLink('trending', industry)}
          />
        </Suspense>
      )}
    </section>
  );
}
