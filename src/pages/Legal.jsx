import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

// NOTE: plain-language starting text. Have a lawyer review before relying on it.
const UPDATED = '5 December 2026';
// Grievance Officer (IT Rules 2021). Fill in before launch.
export const GRIEVANCE = { name: 'Neoverse Labs', email: 'hello@starloopapp.in' };
const GO = `Grievance Officer, StarLoop (${GRIEVANCE.name}). Email: ${GRIEVANCE.email}. We acknowledge complaints within 24 hours and resolve them within 15 days.`;

const TERMS = [
  ['Who can use StarLoop', 'You must be 18 or older to create an account. One account per person.'],
  ['StarLoop is a fan app', 'StarLoop is made by fans, for fans. It is not run by, endorsed by or connected to any film star, studio or their teams. Star photos and facts come from public sources such as Wikipedia and Wikidata.'],
  ['Your posts', 'You own what you post. By posting, you let StarLoop show it in the app and in share images. Only post things you made or have the right to share. Don’t post hate, harassment, threats, sexual content, private information about others, or anything illegal.'],
  ['Stars (points)', 'Stars are rewards for taking part. They have no cash value until a redemption is approved. Redemptions are paused at the moment. We may refuse or reverse Stars earned through fake accounts, automation, self-referrals or other abuse, and we may change how many Stars things earn. Redemptions need a confirmed email or mobile number, are checked by hand, are limited to a few per person each month, and are paid while that month’s rewards budget lasts. One UPI ID per account. Stars are never sold and there are no entry fees.'],
  ['Reporting and removal', 'Use Report on any fan, post or message. We may remove content or suspend accounts that break these rules, with or without notice.'],
  ['No guarantees', 'StarLoop is provided as is. Rankings, news, box-office numbers and release dates come from outside sources and may be wrong or late.'],
  ['Copyright', 'Don’t upload film clips, songs or photos you don’t have the right to share. Rights holders can email the Grievance Officer to have content removed, and we act on valid notices promptly.'],
  ['Changes', 'We may update these terms. If the changes are important, we will tell you in the app.'],
  ['Grievance Officer', GO],
];
const PRIVACY = [
  ['What we collect', 'Your email or mobile number, name, password (stored only as a secure hash), profile details you add, the clubs you join, your posts, comments, messages, check-ins and Stars history. To prevent fake accounts we keep a one-way scrambled code of your network address — not the address itself.'],
  ['What we use it for', 'To run your account and fan clubs, show rankings, send the alerts you asked for, stop spam and fraud, and pay approved Star redemptions.'],
  ['Who can see what', 'Your name, photo, bio, clubs, posts and ranks are public to other fans. Private messages are seen only by you and the other fan (and by us if a message is reported). Your email is never shown to other fans.'],
  ['Who we share it with', 'We don’t sell your data. We use service providers to run StarLoop: hosting and video storage (Vercel), database (Upstash), email (Resend) and mobile-number sign-in (Google Firebase). They only process data to provide their service to us.'],
  ['Your choices', 'You can edit your profile any time and block fans. You can permanently delete your account and data yourself: Profile → Delete my account (full steps at /delete-account). Records of UPI payouts are kept as required by law.'],
  ['Children', 'StarLoop is only for people aged 18 and over. If you think someone under 18 has an account, tell the Grievance Officer and we will remove it.'],
  ['Contact and Grievance Officer', GO],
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
