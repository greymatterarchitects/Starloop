import { Link } from 'react-router-dom';
import { BottomNavHome, Logo } from '../components/ui.jsx';

/** Shown for links that don't match any StarLoop page. */
export default function NotFound() {
  return (
    <div className="page page--home not-found">
      <header className="topbar"><Logo /></header>
      <div className="not-found__box">
        <b className="not-found__code">404</b>
        <h1>This page isn’t here</h1>
        <p>The link may be mistyped, or the page was removed.</p>
        <Link to="/" className="club-btn club-btn--primary">Go to Home</Link>
        <Link to="/clubs" className="club-btn">Browse fan clubs</Link>
      </div>
      <BottomNavHome />
    </div>
  );
}
