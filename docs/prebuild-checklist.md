# StarLoop – pre-build checklist (web → Android app → Play Store)

Status: ✅ done · 🟡 partly / needs your check · ❌ not done · ➖ not applicable
Last reviewed: 5 Dec 2026 (after the code-items round)

---

## A. Accounts and sign-in
1. ✅ Email + password sign-up works
2. ✅ Email + password log-in works
3. ✅ Password strength meter and rules match server rules
4. ✅ Wrong password shows a clear message, no account hint
5. ✅ Login attempts limited (per network and per email)
6. ✅ Sign-up bot trap (hidden field + speed check)
7. ✅ Disposable email domains blocked
8. ✅ 18+ checkbox required (email and mobile), enforced on server
9. ✅ Mobile number + OTP (Firebase) built
10. 🟡 Mobile OTP tested end to end with test number (blocked by Firebase rate limit – test from your phone)
11. ❌ Continue with Google (needs Google enabled in Firebase)
12. 🟡 Forgot password email (needs RESEND_API_KEY, or move to Firebase email reset)
13. 🟡 Email verification email (needs RESEND_API_KEY)
14. ✅ Change password (hidden for mobile-only accounts)
15. ✅ Sign out of all devices
16. ✅ Stale sign-ins auto sign out (401 → signed out)
17. ✅ Sessions expire after set days
18. ✅ Delete my account (password + type DELETE)
19. ✅ Deleting account removes posts, comments, messages, follows, Stars
20. ✅ Account deletion web page: /delete-account
21. ❌ Link a phone number to an existing email account (and vice versa)
22. ✅ One account per phone number
23. 🟡 One account per person (best effort: network check on referrals only)
24. ✅ Session token never put in URLs (except DM stream query – short-lived, consider header-based)
25. ✅ Passwords stored hashed

## B. Legal and policy
26. ✅ Terms of use page
27. ✅ Privacy policy page
28. ✅ Grievance Officer section (Neoverse Labs, hello@starloopapp.in)
29. ❌ hello@starloopapp.in actually receives mail (buy domain + set up mailbox)
30. 🟡 Grievance Officer named person (IT Rules expect a person)
31. ✅ "Unofficial fan club, not affiliated" notice on every club
32. ✅ No verified tick on star pages
33. ✅ News credited to publisher, never shown as the star posting
34. ✅ Publisher photos only as small thumbnails
35. ✅ Wikimedia photo credits shown
36. ✅ Copyright takedown process in Terms
37. ✅ 18+ only in Terms and Privacy
38. ✅ Privacy lists processors: Vercel, Upstash, Resend, Firebase
39. 🟡 Privacy says where data is stored (country/region) – add
40. 🟡 Privacy says how long data is kept – add retention periods
41. ✅ Stars: no entry fees, never sold, checked by hand
42. 🟡 Cash redemption (₹100 per 1000 Stars) – have a lawyer confirm it's not a "money game" under the 2025 gaming law
43. 🟡 Trend predictions earning Stars that turn into cash – highest legal risk; consider making prediction Stars non-cashable
44. ❌ TDS / tax handling plan for payouts (if a person passes thresholds)
45. ❌ KYC for UPI payouts above a limit (fraud)
46. ✅ Report button on posts, fans, messages
47. ✅ Block a fan
48. ✅ Admin report queue
49. 🟡 Respond to reports within 24h acknowledge / 15 days resolve – a person must check daily
50. ❌ Trademark search for "StarLoop" (IP India)
51. ➖ Cookie banner (no ad/analytics cookies used) – keep it that way, or add consent
52. ❌ Content rating questionnaire answers prepared (UGC, chat, 18+)
53. ❌ Data safety form answers prepared (see section P)

## C. Content and moderation
54. ✅ Swear filter in chat rooms
55. ✅ Swear filter in posts, comments, DMs, party chat, titles, bios
56. ✅ Rate limits: posts 20/h, comments 60/h, DMs 120/h, chat 15/min
57. ✅ Blocked fans can't comment or message you
58. ✅ Edit own post
59. ✅ Delete own post (Stars taken back)
60. ✅ Delete own comment; post owner can delete comments on their post
61. ✅ Delete own chat room message
62. ✅ Delete own private message
63. ✅ Admin can delete any post
64. ✅ Admin can delete any chat room message (via reports or directly)
65. ✅ Admin can suspend / restore an account (suspended fans are signed out and can’t sign in)
66. ❌ Image moderation (nudity/violence) for uploads
67. 🟡 Video posts – off until Blob store connected; needs moderation plan before enabling
68. ❌ Link spam filter (URLs in posts/comments)
69. ✅ Swear words blocked in display names and squad names
70. ✅ Names can’t include “official”, “verified”, “admin”, “StarLoop”
71. ✅ Watch parties: no film streaming, chat only

## D. Core features (web)
72. ✅ Home loads fast with cached data
73. ✅ Star circles in fame order (Tollywood)
74. 🟡 Fame order for Bollywood/Kollywood/others (only Tollywood pinned)
75. ✅ Industry tabs switch
76. ✅ Trending this week
77. ✅ Trending stars India/Global
78. ✅ Search stars, movies
79. ✅ Star club page: rank ticket, members, follow, join
80. ✅ Club rank by members
81. ✅ Fan card / share card
82. ✅ Fan reel
83. ✅ Fan zone: club war, city, college, squad
84. ✅ Create post / campaign / fan art / meme / edit
85. ✅ Campaign title + description
86. ✅ Comments, likes, shares
87. ✅ Notifications bell
88. ✅ Messages inbox and threads, live
89. ✅ Fan chat rooms, live
90. ✅ Watch parties
91. ✅ Leaderboards
92. ✅ Stars wallet, daily check-in, streak
93. ✅ Referral Stars 300/200/100/50
94. ✅ Redeem 1000 Stars → ₹100 UPI (manual payout)
95. ✅ Invite link with credit, QR poster
96. ✅ Language picker
97. ✅ Film pages incl. films with no check-ins
98. ✅ News story page with "Read on publisher" link
99. ✅ 404 page
100. ✅ Terms/Privacy reachable without sign-in

## E. UI and layout
101. ✅ No sideways scrolling on 375px phones (all 21 pages checked)
102. 🟡 Check smallest phones (320px) and large phones (430px)
103. 🟡 Check tablets (768px) – app may be installed on tablets
104. ✅ Logo + tagline aligned
105. ✅ Avatars never stretched
106. ✅ Bottom nav doesn't cover content
107. 🟡 Safe areas (notch, gesture bar) inside the Android app
108. 🟡 Android back button behaviour inside the app (should go back, then exit on Home)
109. ✅ Bottom sheets for post options
110. 🟡 Dark mode – app is light only; force light in the app shell
111. 🟡 Text size: test with Android "Large font" setting
112. ✅ Empty states ("No messages yet", "Be the first follower")
113. ✅ Loading skeletons
114. ✅ Error messages in plain words
115. 🟡 Long names / long Telugu text don't break cards
116. 🟡 Telugu/Hindi/Tamil translations complete on all screens
117. ✅ Pull-to-refresh in the installed app
118. ✅ Small icon buttons enlarged to ~32px touch areas
119. 🟡 Colour contrast for grey text on pastel backgrounds
120. ✅ Images lazy-load
121. 🟡 Splash screen design for the app
122. ❌ App icon (adaptive icon: foreground + background, 512px store icon)
123. ❌ Feature graphic 1024×500 for Play Store
124. ❌ Phone screenshots (at least 2, ideally 6–8)

## F. Performance
125. ✅ Cached data shown instantly, refreshed in background
126. ✅ Pages preloaded after first paint
127. ✅ No blank screen between pages
128. ✅ Page loader retries once on weak network
129. ✅ Service worker serves app shell offline after 2.5s
130. 🟡 Main bundle ~311 KB (96 KB gzip) – fine; check on a slow 3G phone
131. 🟡 Firebase only loads when mobile sign-in is used (lazy) – keep it that way
132. ❌ Lighthouse score recorded (aim 90+ performance on mobile)
133. 🟡 Live connections close at 50s on Vercel and reconnect – check battery/data use on phones

## G. Security
134. ✅ Server checks every permission (edit/delete/admin)
135. ✅ Safe saves (no lost updates)
136. ✅ Rate limits on sign-up, login, OTP, posts, DMs, chat, delete
137. ✅ Video upload tokens tied to signed-in fan
138. ✅ Upload types and sizes checked
139. 🟡 Firebase API key restricted to your domains/app in Google Cloud console
140. ❌ Firebase App Check (stops abuse of OTP SMS)
141. ❌ Budget alert on Google Cloud billing (SMS costs)
142. ✅ Secrets only in Vercel env vars, not in code
143. 🟡 Admin list (STARLOOP_ADMINS) set in Vercel
144. ✅ Security headers (nosniff, frame-ancestors, HSTS, referrer, permissions)
145. ✅ No passwords or tokens in logs
146. 🟡 Shared Redis also used by another app – separate database before scaling

## H. Data and backups
147. ❌ Automatic daily backup of starloop:db
148. ❌ Restore tested once
149. 🟡 Single JSON document grows with every post – plan to split before ~10k active fans
150. ✅ Data wiped clean before launch

## I. Payments / payouts (Stars → UPI)
151. ✅ Minimum 1000 Stars
152. ✅ Verified email or mobile required
153. ✅ Account older than 3 days
154. ✅ Admin approves by hand
155. ✅ Payout cap per person: 3 per month (STARLOOP_REDEEM_PER_FAN_MONTH)
156. ✅ Monthly payout budget: ₹10,000 (STARLOOP_REDEEM_BUDGET_MONTH); one UPI ID per account
157. ✅ Pending payouts cancelled on account deletion
158. 🟡 UPI ID format check
159. ❌ Record of payouts kept for accounts/tax

## J. Notifications
160. ✅ In-app bell
161. ❌ Push notifications in the Android app (FCM) – needed for "someone replied"
162. ❌ Android 13+ notification permission prompt (only if push added)
163. 🟡 Email notifications (need Resend)

## K. Domain and hosting
164. ❌ Buy starloopapp.in
165. ❌ Connect domain to Vercel (HTTPS auto)
166. ❌ Add domain to Firebase authorized domains
167. ❌ Update share links, sitemap, Privacy/Terms URLs to the new domain
168. ❌ Redirect starloop-theta.vercel.app → new domain
169. ❌ Email for the domain (Zoho / Google Workspace)
170. ❌ SPF/DKIM/DMARC for sending email from the domain
171. ✅ Sitemap exists
172. ❌ Sitemap submitted to Google Search Console

## L. Android app build
173. ❌ Choose wrapper: Trusted Web Activity (recommended: uses Chrome, small, auto-updates with the site) or Capacitor
174. ❌ Package name decided (e.g. in.starloopapp.app) – can never change later
175. ❌ App name on phone: "StarLoop"
176. ❌ Version code 1, version name 1.0.0
177. ❌ Target latest Android API level required by Play
178. ❌ Upload key created and backed up in 2 safe places
179. ❌ Play App Signing enabled
180. ❌ Digital Asset Links file (/.well-known/assetlinks.json) on the site – removes the browser bar in TWA
181. ❌ Web manifest checked: name, short_name, icons, theme colour, start_url, display standalone
182. ❌ Splash screen and status bar colours set
183. ❌ Build AAB (Play requires .aab, not .apk)
184. ❌ Test the AAB on at least 2 real Android phones (old + new)
185. ❌ Test offline / airplane mode opening
186. ❌ Test sign-in inside the app (Firebase reCAPTCHA works in TWA)
187. ❌ Test sharing from the app (share sheet)
188. ❌ Test file/photo picker for posts inside the app
189. ❌ Test video picker (when video enabled)
190. ❌ Test deep links: opening a starloop link opens the app
191. ❌ Test back button, rotation, split screen
192. ❌ App size check

## M. Play Console listing
193. ❌ Developer account type (personal vs organization) – new personal accounts need 12 testers × 14 days closed test
194. ❌ App title (30 chars), short description (80), full description (4000)
195. ❌ Avoid star names/photos in store listing (trademark/personality-rights risk)
196. ❌ Category: Social or Entertainment
197. ❌ Contact email, website, privacy policy URL
198. ❌ Content rating questionnaire
199. ❌ Target audience: 18+
200. ❌ Data safety form
201. ❌ Ads declaration: no ads
202. ❌ Government/financial features declaration (UPI payouts – answer carefully)
203. ❌ Account deletion URL
204. ❌ App access: give reviewers a test login (email + password) so they can see signed-in screens
205. ❌ Closed testing track with testers' emails
206. ❌ Release notes

## N. Reviewer-proofing (common rejection reasons)
207. 🟡 App must do more than show a website – StarLoop has accounts, posting, chat: OK, but make sure nothing opens in an external browser unexpectedly
208. ✅ User-generated content: report + block + terms present (required by Play UGC policy)
209. ✅ Report button on chat room messages
210. 🟡 Real-money rewards: Play may ask for details about Stars → cash
211. ✅ No impersonation of celebrities (unofficial notice, no ticks)
212. 🟡 Store screenshots must not show celebrity photos as endorsements
213. ✅ Privacy policy link works without sign-in
214. ✅ Delete account inside the app
215. ❌ Test login for reviewers that never gets rate-limited or blocked

## O. Analytics and monitoring
216. ❌ Error tracking (e.g. Sentry) to see crashes on real phones
217. ❌ Basic analytics (privacy-friendly) – if added, update Privacy + Data safety
218. ❌ Uptime alert for the site and API
219. 🟡 Vercel logs checked daily first week

## P. Data safety form – what StarLoop collects (prepare answers)
220. Name (display name) – collected, shown publicly
221. Email address – collected, account management
222. Phone number – collected (mobile sign-in), account management
223. User IDs – collected
224. Photos and videos – collected (posts), shared publicly
225. Messages – collected (DMs, chat), not shared
226. Other user content (posts, comments) – collected, shared publicly
227. Approximate location – only if "Use my location" used; check whether stored
228. Payment info – UPI ID for payouts – collected
229. App interactions (check-ins, votes) – collected
230. Data encrypted in transit – yes (HTTPS)
231. Users can request deletion – yes (in app)

## Q. Launch day
232. ❌ Admin account works and can see reports and payouts
233. ❌ Someone checks reports and grievance email daily
234. ❌ Payout process written down (who pays, when, from which UPI)
235. ❌ Announcement post / invite links ready
236. ❌ Rollback plan (redeploy previous Vercel deployment)
237. ❌ First-week bug list owner

---

### Must-do before building the app (shortest path)
1. Buy **starloopapp.in**, connect it, set up hello@ mailbox (items 29, 164–170)
2. Decide **package name** (174) and create + back up the **upload key** (178)
3. Make **app icon, feature graphic, screenshots** (122–124)
4. Prepare **Play Console answers**: data safety, content rating, reviewer test login (198–206, 220–231)
5. Decide on **cash payouts** with a lawyer, or launch with payouts paused (42–45)
6. Add **Firebase App Check + billing budget alert** before real SMS traffic (140–141)
7. Set up **daily database backup** (147)
