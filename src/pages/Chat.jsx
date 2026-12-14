import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, MessageSquareMore, Send, Trash2 } from 'lucide-react';
import { timeAgo, useApi } from '../api.js';
import { fanGet, fanPost, useFan } from '../fan.js';
import ReportButton from '../components/ReportButton.jsx';
import AuthSheet from '../components/AuthSheet.jsx';
import { Avatar, BottomNavDiscover, Logo, ProfileAvatar, Skel } from '../components/ui.jsx';

export default function Chat() {
  const { data } = useApi('/api/chat/rooms', 15_000);
  return (
    <div className="page page--disc">
      <header className="topbar topbar--disc"><Logo variant="solid" /><div className="topbar__right"><ProfileAvatar ring="orange" /></div></header>
      <h1 className="disc-title">Chat</h1>
      <p className="disc-sub">Real-time fan rooms · messages appear instantly for everyone</p>
      <div className="rooms">
        {!data && Array.from({ length: 5 }, (_, i) => <Skel key={i} h={66} r={16} />)}
        {(data || []).map((r) => (
          <Link key={r.id} to={`/chat/${r.id}`} className="room">
            <span className="room__icon"><MessageSquareMore size={22} /></span>
            <span className="room__body">
              <b>{r.label}</b>
              <small>{r.last ? `${r.last.name}: ${r.last.text}` : 'No messages yet — start the conversation'}</small>
            </span>
            <span className="room__meta">{r.online > 0 && <i>{r.online} online</i>}{r.last && <small>{timeAgo(r.last.at)}</small>}</span>
          </Link>
        ))}
      </div>
      <BottomNavDiscover />
    </div>
  );
}

export function ChatRoom() {
  const { room } = useParams();
  const nav = useNavigate();
  const fan = useFan();
  const { id: myId, me } = fan;
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [auth, setAuth] = useState(false);
  const [live, setLive] = useState(false);
  const [blocks, setBlocks] = useState([]); // fans I blocked: their messages are hidden for me
  const end = useRef();
  useEffect(() => { setBlocks([]); if (myId) fanGet('/api/fans/blocks').then((d) => setBlocks(d.ids || [])).catch(() => {}); }, [myId]);

  useEffect(() => {
    const es = new EventSource(`/api/chat/${room}/stream`);
    es.addEventListener('init', (e) => { setMsgs(JSON.parse(e.data)); setLive(true); });
    es.addEventListener('message', (e) => { const x = JSON.parse(e.data); setMsgs((m) => (m.some((y) => y.id === x.id) ? m : [...m, x].slice(-200))); });
    es.addEventListener('delete', (e) => { const { id } = JSON.parse(e.data); setMsgs((m) => m.filter((y) => y.id !== id)); });
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    return () => es.close();
  }, [room]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.length]);

  const remove = async (id) => {
    if (!window.confirm('Delete this message for everyone?')) return;
    try { await fanPost(`/api/chat/${room}/${id}/delete`); setMsgs((m) => m.filter((y) => y.id !== id)); }
    catch (x) { setErr(x.message); }
  };
  const send = async (e) => {
    e.preventDefault();
    if (!myId) { setAuth(true); return; }
    if (!text.trim()) return;
    try { await fanPost(`/api/chat/${room}`, { text }); setText(''); setErr(''); }
    catch (x) { if (x.status === 401) setAuth(true); else setErr(x.message); }
  };

  return (
    <div className="page page--disc page--chat">
      <button className="back" onClick={() => nav('/chat')}><ChevronLeft size={22} /> Rooms</button>
      <h1 className="disc-title" style={{ fontSize: 28, textTransform: 'capitalize' }}>{room === 'all' ? 'StarLoop Lounge' : `${room} Fans`}</h1>
      <p className="disc-sub"><span className={`live-dot ${live ? 'on' : ''}`} /> {live ? 'Live' : 'Connecting…'}</p>
      <div className="msgs">
        {msgs.length === 0 && <p className="empty">No messages yet. Say hi 👋</p>}
        {msgs.filter((m) => !blocks.includes(m.userId)).map((m) => (
          <div key={m.id} className={`msg ${m.userId && m.userId === myId ? 'msg--me' : ''}`}>
            {m.userId ? <Link to={`/fan/${m.userId}`}><Avatar name={m.name} src={m.avatar} size={30} /></Link> : <Avatar name={m.name} size={30} />}
            <div><small>{m.name} · {timeAgo(m.at)}{m.userId && m.userId === myId && <button type="button" className="msg__del" onClick={() => remove(m.id)} aria-label="Delete message"><Trash2 size={12} /></button>}{myId && m.userId && m.userId !== myId && <ReportButton kind="chat" target={`${room}|${m.id}`} text={m.text} blockId={m.userId} label="" className="msg__del" onBlocked={(on) => setBlocks((b) => (on ? [...b, m.userId] : b.filter((x) => x !== m.userId)))} />}</small><p>{m.text}</p></div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={send}>
        {myId ? (
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message as ${me.name}…`} maxLength={500} />
        ) : (
          <input readOnly onFocus={() => setAuth(true)} placeholder="Sign in to join the chat" />
        )}
        <button aria-label="Send"><Send size={20} /></button>
      </form>
      {err && <p className="empty" role="alert">{err}</p>}
      {auth && <AuthSheet fan={fan} initialMode="login" onClose={() => setAuth(false)} onDone={() => setAuth(false)} />}
    </div>
  );
}
