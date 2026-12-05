import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fanGet, fanPost, useFan } from '../fan.js';

/** Admin: Stars redemption requests. Pay each one from your own UPI app, then mark it paid. */
export default function Admin() {
  const fan = useFan();
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const load = () => fanGet('/api/fans/admin/redeems').then(setList).catch((e) => setErr(e.message));
  useEffect(() => { if (fan.registered) load(); }, [fan.id]);
  const mark = async (id, status) => {
    const reason = status === 'rejected' ? prompt('Reason (shown to the fan, optional)') || '' : '';
    try { await fanPost(`/api/fans/admin/redeems/${id}`, { status, reason }); load(); } catch (e) { alert(e.message); }
  };
  if (!fan.registered) return <div className="page admin"><p>Sign in with an admin account first. <Link to="/profile">Profile</Link></p></div>;
  if (err) return <div className="page admin"><p className="error-note">{err}</p></div>;
  if (!list) return <div className="page admin"><p>Loading…</p></div>;
  const pending = list.filter((r) => r.status === 'pending');
  return (
    <div className="page admin">
      <h1>Stars payouts</h1>
      <p className="page-sub">{pending.length} waiting · ₹{pending.reduce((n, r) => n + r.rupees, 0).toLocaleString('en-IN')} to pay. Pay each UPI ID from your own UPI app, then tap “Mark paid”.</p>
      <table className="admin__table">
        <thead><tr><th>Requested</th><th>Fan</th><th>UPI ID</th><th>Amount</th><th>Status</th><th /></tr></thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} className={`is-${r.status}`}>
              <td>{new Date(r.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
              <td>{r.user?.name || '—'}<br /><small>{r.email}</small></td>
              <td><code>{r.upi}</code></td>
              <td>₹{r.rupees}<br /><small>{r.stars} Stars</small></td>
              <td>{r.status}</td>
              <td>{r.status === 'pending' && <><button className="club-btn club-btn--primary" onClick={() => mark(r.id, 'paid')}>Mark paid</button> <button className="club-btn" onClick={() => mark(r.id, 'rejected')}>Decline</button></>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p>No requests yet.</p>}
      <ReportsQueue />
      <CreatorApprovals />
      <SocialKit />

    </div>
  );
}

function AdminPredictions() {
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState('');
  const [closes, setCloses] = useState('');
  const [industry, setIndustry] = useState('');
  const load = () => fanGet('/api/fans/admin/predictions').then(setList).catch(() => {});
  useEffect(() => { load(); }, []);
  const create = async (e) => {
    e.preventDefault();
    try {
      await fanPost('/api/fans/admin/predictions', { question: q, options: opts.split(',').map((s) => s.trim()).filter(Boolean), closesAt: closes ? new Date(closes).toISOString() : undefined, industry: industry || undefined });
      setQ(''); setOpts(''); setCloses(''); load();
    } catch (err) { alert(err.message); }
  };
  const settle = async (id, option) => { if (!confirm('Settle with this answer? Correct fans get Stars.')) return; try { await fanPost(`/api/fans/admin/predictions/${encodeURIComponent(id)}/settle`, { option }); load(); } catch (err) { alert(err.message); } };
  return (
    <section className="admin__preds">
      <h2>Custom predictions</h2>
      <form onSubmit={create} className="admin__form">
        <input className="sheet__input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Question, e.g. Will Peddi cross ₹100 Cr on day 1?" />
        <input className="sheet__input" value={opts} onChange={(e) => setOpts(e.target.value)} placeholder="Options, comma separated: Yes, No" />
        <label>Closes <input type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} /></label>
        <select value={industry} onChange={(e) => setIndustry(e.target.value)}><option value="">All industries</option>{['tollywood', 'bollywood', 'kollywood', 'mollywood', 'sandalwood', 'hollywood'].map((x) => <option key={x}>{x}</option>)}</select>
        <button className="club-btn club-btn--primary">Post prediction</button>
      </form>
      {list.map((p) => (
        <div key={p.id} className="admin__pred">
          <b>{p.question}</b> <small>{p.total} picks · closes {new Date(p.closesAt).toLocaleString('en-IN')}</small>
          <div>{p.options.map((o) => <button key={o.id} className={`club-btn ${p.answer === o.id ? 'club-btn--primary' : ''}`} disabled={!!p.answer} onClick={() => settle(p.id, o.id)}>{o.label} ({p.counts[o.id] || 0})</button>)}</div>
        </div>
      ))}
    </section>
  );
}

/** Reports from fans: remove the content, suspend the author, or dismiss. Check daily (IT Rules: acknowledge in 24 h). */
function ReportsQueue() {
  const [list, setList] = useState(null);
  const load = () => fanGet('/api/fans/admin/reports').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const act = async (id, body, ask) => { if (ask && !confirm(ask)) return; try { await fanPost(`/api/fans/admin/reports/${id}`, body); load(); } catch (e) { alert(e.message); } };
  if (!list) return null;
  return (
    <section className="admin__sec">
      <h2>Reports ({list.length} open)</h2>
      {!list.length && <p className="page-sub">No open reports.</p>}
      {list.map((r) => (
        <div key={r.id} className="admin__row">
          <span><b>{r.kind}</b> · {r.reason} · by {r.reporter?.name || '—'}<br /><small>{r.text || r.target}</small><br /><small>{new Date(r.at).toLocaleString('en-IN')}</small></span>
          <span className="admin__btns">
            {['post', 'comment', 'chat'].includes(r.kind) && <button className="club-btn" onClick={() => act(r.id, { remove: true }, 'Remove this content?')}>Remove</button>}
            <button className="club-btn" onClick={() => act(r.id, { remove: true, ban: true }, 'Remove and suspend the author? They will be signed out and can’t sign back in.')}>Remove + suspend</button>
            <button className="club-btn club-btn--primary" onClick={() => act(r.id, {})}>Dismiss</button>
          </span>
        </div>
      ))}
    </section>
  );
}

/** Creator program approvals (#86). */
function CreatorApprovals() {
  const [list, setList] = useState(null);
  const load = () => fanGet('/api/fans/admin/creators').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const decide = async (id, approve) => { try { await fanPost(`/api/fans/admin/creators/${id}`, { approve }); load(); } catch (e) { alert(e.message); } };
  if (!list) return null;
  return (
    <section className="admin__sec">
      <h2>Creator applications</h2>
      {!list.length && <p className="page-sub">No applications yet.</p>}
      {list.map((a) => (
        <div key={a.id} className={`admin__row is-${a.status}`}>
          <span><b>{a.user?.name}</b> · {a.platform} @{a.handle} · {Number(a.followers).toLocaleString('en-IN')} followers{a.star ? ` · ${a.star}` : ''}<br /><small>{new Date(a.at).toLocaleString('en-IN')} · {a.status}</small></span>
          {a.status === 'pending' && <span className="admin__btns"><button className="club-btn club-btn--primary" onClick={() => decide(a.id, true)}>Approve</button><button className="club-btn" onClick={() => decide(a.id, false)}>Decline</button></span>}
        </div>
      ))}
    </section>
  );
}

/** Social kit (#84/#85): ready-made 1080×1920 cards + captions for StarLoop's own Instagram, X and YouTube Shorts. */
function SocialKit() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => { fetch('/api/fans/leaders').then((r) => r.json()).then(setD).catch(() => {}); fetch('/api/fans/digest?industry=all').then((r) => r.json()).then((x) => setD((o) => ({ ...(o || {}), digest: x }))).catch(() => {}); }, []);
  if (!d) return null;
  const kits = [
    d.fans?.length && { id: 'top', label: 'Top fans of all time', caption: `🏆 StarLoop's top fans right now! Are you on the board? Join free 👉 ${location.origin}/leaders #StarLoop #FanClub`,
      spec: { title: 'StarLoop top fans', list: d.fans.slice(0, 5).map((p) => ({ name: p.user.name, image: p.user.avatar, sub: p.top ? `${p.top.starName} fan` : 'Superfan', value: String(p.points) })), sub: 'Can you make the board?', footer: 'Join StarLoop' } },
    d.week?.length && { id: 'week', label: 'Fans of the week', caption: `🔥 Fans of the week on StarLoop! Post, vote and climb 👉 ${location.origin}/leaders #StarLoop`,
      spec: { title: 'Fans of the week', list: d.week.slice(0, 5).map((p) => ({ name: p.user.name, image: p.user.avatar, sub: 'this week', value: `+${p.points}` })), sub: 'New week starts Monday', footer: 'Join StarLoop' } },
    d.wars?.[0] && { id: 'war', label: 'Biggest club war', caption: `⚔️ ${d.wars[0].a.name} fans vs ${d.wars[0].b.name} fans — who wins this week? Pick your side 👉 ${location.origin}/leaders #StarLoop`,
      spec: { eyebrow: 'Club war', image: d.wars[0].a.image, image2: d.wars[0].b.image, title: `${d.wars[0].a.name} vs ${d.wars[0].b.name}`, sub: `${d.wars[0].a.score} – ${d.wars[0].b.score} · ends Sunday`, footer: 'Pick your side on StarLoop' } },
    d.digest?.starOfDay && { id: 'sotd', label: 'Star of the day', caption: `⭐ Star of the day: ${d.digest.starOfDay.name}! Join the fan club 👉 ${location.origin}/star/${encodeURIComponent(d.digest.starOfDay.id)} #StarLoop`,
      spec: { eyebrow: 'Star of the day', image: d.digest.starOfDay.imageOriginal, title: d.digest.starOfDay.name, sub: d.digest.starOfDay.description, footer: 'Follow on StarLoop' } },
  ].filter(Boolean);
  const make = async (k) => { setBusy(k.id); const { drawCard, downloadBlob } = await import('../share.js'); downloadBlob(await drawCard(k.spec), `starloop-${k.id}.png`); setBusy(''); };
  return (
    <section className="admin__sec">
      <h2>Social kit</h2>
      <p className="page-sub">Story/Shorts-size cards (1080×1920) with captions for StarLoop's own Instagram, X and YouTube Shorts. Download, then post from the app.</p>
      {kits.map((k) => (
        <div key={k.id} className="admin__row">
          <span><b>{k.label}</b><br /><small>{k.caption}</small></span>
          <span className="admin__btns"><button className="club-btn" onClick={() => navigator.clipboard?.writeText(k.caption)}>Copy caption</button><button className="club-btn club-btn--primary" disabled={busy === k.id} onClick={() => make(k)}>{busy === k.id ? 'Making…' : 'Download card'}</button></span>
        </div>
      ))}
    </section>
  );
}
