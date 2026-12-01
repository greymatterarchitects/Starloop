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
    </div>
  );
}
