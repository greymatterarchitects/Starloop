import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

// NOTE: plain-language starting text. Have a lawyer review before relying on it.
const UPDATED = '5 December 2026';

const TERMS = [
  ['Who can use StarLoop', 'You must be at least 13 years old. If you are under 18, use StarLoop with a parent or guardian’s permission. One account per person.'],
  ['StarLoop is a fan app', 'StarLoop is made by fans, for fans. It is not run by, endorsed by or connected to any film star, studio or their teams. Star photos and facts come from public sources such as Wikipedia and Wikidata.'],
  ['Your posts', 'You own what you post. By posting, you let StarLoop show it in the app and in share images. Only post things you made or have the right to share. Don’t post hate, harassment, threats, sexual content, private information about others, or anything illegal.'],
  ['Stars (points)', 'Stars are rewards for taking part. They have no cash value until a redemption is approved. We may refuse or reverse Stars earned through fake accounts, automation, self-referrals or other abuse, and we may change how many Stars things earn. Redemptions need a confirmed email and are checked by hand.'],
  ['Reporting and removal', 'Use Report on any fan, post or message. We may remove content or suspend accounts that break these rules, with or without notice.'],
  ['No guarantees', 'StarLoop is provided as is. Rankings, news, box-office numbers and release dates come from outside sources and may be wrong or late.'],
  ['Changes', 'We may update these terms. If the changes are important, we will tell you in the app.'],
];
const PRIVACY = [
  ['What we collect', 'Your email, name, password (stored only as a secure hash), profile details you add, the clubs you join, your posts, comments, messages, check-ins and Stars history. To prevent fake accounts we keep a one-way scrambled code of your network address — not the address itself.'],
  ['What we use it for', 'To run your account and fan clubs, show rankings, send the alerts you asked for, stop spam and fraud, and pay approved Star redemptions.'],
  ['Who can see what', 'Your name, photo, bio, clubs, posts and ranks are public to other fans. Private messages are seen only by you and the other fan (and by us if a message is reported). Your email is never shown to other fans.'],
  ['Who we share it with', 'We don’t sell your data. We use service providers to run StarLoop: hosting (Vercel), database (Upstash) and email (Resend). They only process data to provide their service to us.'],
  ['Your choices', 'You can edit your profile any time, block fans, and ask us to delete your account and data from Profile → Account.'],
  ['Children', 'StarLoop is not meant for children under 13. If you think a child under 13 has an account, report it and we will remove it.'],
  ['Contact', 'Questions or deletion requests: use Report in the app or the contact on the Profile page.'],
];

function Legal({ title, items }) {
  const nav = useNavigate();
  return (
    <div className="page page--disc legal">
      <button className="back" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}><ChevronLeft size={22} /> Back</button>
      <h1 className="disc-title">{title}</h1>
      <p className="disc-sub">Last updated {UPDATED}</p>
      {items.map(([h, p]) => (<section key={h}><h2>{h}</h2><p>{p}</p></section>))}
      <p className="legal__links"><Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link></p>
    </div>
  );
}
export const Terms = () => <Legal title="Terms of use" items={TERMS} />;
export const Privacy = () => <Legal title="Privacy policy" items={PRIVACY} />;
