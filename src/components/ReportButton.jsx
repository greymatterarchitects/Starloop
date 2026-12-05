import { createPortal } from 'react-dom';
import { useState } from 'react';
import { Flag } from 'lucide-react';
import { authHeaders, fanPost } from '../fan.js';

const REASONS = [['spam', 'Spam'], ['abuse', 'Bullying or harassment'], ['hate', 'Hate speech'], ['sexual', 'Sexual content'], ['fake', 'Fake account or scam'], ['other', 'Something else']];

/** Report a post, comment, fan or message; optionally block a fan. */
export default function ReportButton({ kind, target, text, blockId, className = 'club-btn', label = 'Report', onBlocked }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState('');
  if (!authHeaders().Authorization) return null;
  const send = async (reason) => {
    try { await fanPost('/api/fans/report', { kind, target, text, reason, author: blockId }); setDone('Thanks — our team will review it.'); }
    catch (e) { setDone(e.message); }
  };
  const block = async () => {
    try { const r = await fanPost(`/api/fans/users/${blockId}/block`); setDone(r.blocked ? 'Blocked. They can’t message you or comment on your posts.' : 'Unblocked.'); onBlocked?.(r.blocked); }
    catch (e) { setDone(e.message); }
  };
  return (
    <>
      <button type="button" className={className} onClick={() => { setOpen(true); setDone(''); }} aria-label={label}><Flag size={14} /> {label}</button>
      {open && createPortal(
        <div className="sheet" onClick={() => setOpen(false)}>
          <div className="sheet__panel report-sheet" onClick={(e) => e.stopPropagation()}>
            <h3>{done ? 'Done' : 'Why are you reporting this?'}</h3>
            {done ? <p>{done}</p> : (
              <div className="report-sheet__list">
                {REASONS.map(([k, l]) => <button key={k} type="button" onClick={() => send(k)}>{l}</button>)}
                {blockId && <button type="button" className="report-sheet__block" onClick={block}>Block this fan</button>}
              </div>
            )}
            <button type="button" className="club-btn" onClick={() => setOpen(false)}>Close</button>
          </div>
        </div>, document.body,
      )}
    </>
  );
}
