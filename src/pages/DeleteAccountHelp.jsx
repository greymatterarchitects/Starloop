import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { GRIEVANCE } from './Legal.jsx';

/** Public page for app stores: how to delete a StarLoop account and what gets deleted. */
export default function DeleteAccountHelp() {
  const nav = useNavigate();
  return (
    <div className="page page--disc legal">
      <button className="back" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}><ChevronLeft size={22} /> Back</button>
      <h1 className="disc-title">Delete your StarLoop account</h1>
      <section>
        <h2>In the app or on the website</h2>
        <p>1. Sign in. 2. Open <Link to="/profile">Profile</Link>. 3. Scroll down and tap <b>Delete my account</b>. 4. Type DELETE (and your password, if you use one) and confirm.</p>
      </section>
      <section>
        <h2>Can’t sign in?</h2>
        <p>Email <a href={`mailto:${GRIEVANCE.email}?subject=Delete my StarLoop account`}>{GRIEVANCE.email}</a> from the email address on your account, or tell us the mobile number you signed in with. We delete the account within 15 days.</p>
      </section>
      <section>
        <h2>What is deleted</h2>
        <p>Your profile, display name and photo, posts, comments, chat and private messages, club memberships, follows, Stars balance and history, and all sign-ins. This happens straight away and can’t be undone.</p>
      </section>
      <section>
        <h2>What we keep</h2>
        <p>Records of UPI payouts already made (amount, date, UPI ID) are kept for up to 8 years for tax and accounting law. Reports you sent about other fans may be kept for safety reviews, without your name.</p>
      </section>
      <p className="legal__links"><Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link></p>
    </div>
  );
}
