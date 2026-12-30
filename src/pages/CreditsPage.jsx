import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useApi } from '../api.js';

const out = { target: '_blank', rel: 'noopener noreferrer' };

export default function CreditsPage() {
  const nav = useNavigate();
  const { data, error } = useApi('/api/credits');
  const [q, setQ] = useState('');
  const found = (data || []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="page page--disc legal">
      <button className="back" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}><ChevronLeft size={22} /> Back</button>
      <h1 className="disc-title">Sources and credits</h1>
      <section><h2>News and videos</h2>
        <p>Headlines are collected with the <a href="https://www.gdeltproject.org" {...out}>GDELT Project</a>, <a href="https://currentsapi.services" {...out}>Currents News API</a>, news search and publishers’ feeds. StarLoop writes its own short version, some with AI, and links to the publisher’s full story. Videos play from official channels in YouTube’s player, under the <a href="https://www.youtube.com/t/terms" {...out}>YouTube Terms</a> and <a href="https://policies.google.com/privacy" {...out}>Google Privacy Policy</a>.</p></section>
      <section><h2>Star facts and rankings</h2>
        <p>From <a href="https://www.wikipedia.org" {...out}>Wikipedia</a> (text under CC BY-SA 4.0), <a href="https://www.wikidata.org" {...out}>Wikidata</a> and Wikimedia page-view counts.</p></section>
      <section><h2>Star photos</h2>
        <p>Main star photos come from Wikimedia under the licence shown for each. Photos on stories show their own credit. Some are cropped or resized. Tap a name for the original photo and full licence.</p>
        <input className="credits__find" type="search" placeholder="Find a star" aria-label="Find a star" value={q} onChange={(e) => setQ(e.target.value)} />
        {error && <p>The photo list couldn’t be loaded. Try again in a minute.</p>}
        <ul className="credits__list">
          {found.slice(0, 60).map((c) => <li key={c.name}><a href={c.page} {...out}>{c.name}</a><small>{c.by}{c.license ? ` · ${c.license}` : ''}</small></li>)}
        </ul>
        {found.length > 60 && <p>{found.length - 60} more. Search for a name to find it.</p>}
        {data && !found.length && <p>No star with that name.</p>}</section>
      <p className="legal__links"><Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link></p>
    </div>
  );
}
