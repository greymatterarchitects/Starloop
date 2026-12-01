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
      <AdminPredictions />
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
