import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import Home from './pages/Home.jsx';
import Discover from './pages/Discover.jsx';
import Messages, { MessageThread } from './pages/Messages.jsx';
import { NewPost, PostPage } from './pages/PostPages.jsx';
import Profile from './pages/Profile.jsx';
import { BottomNavHome } from './components/ui.jsx';

/* Pages load in separate files. React.lazy alone shows a blank screen (at least ~300 ms in React 19)
   the first time each page opens, even when its file is already downloaded. page() remembers the
   loaded page and draws it straight away; the rest are downloaded quietly after the first screen. */
const PAGES = [];
function page(load) {
  let Loaded = null;
  // A failed download (weak signal) is retried once before the page shows its error.
  const get = () => load().catch(() => new Promise((r) => setTimeout(r, 1200)).then(load)).then((m) => { if (m.default) Loaded = m.default; return m; });
  const Lazy = lazy(get);
  function Page(props) {
    const [ready] = useState(() => !!Loaded); // decided once, so a page never swaps mid-visit
    const Ready = ready && Loaded;
    return Ready ? <Ready {...props} /> : <Lazy {...props} />;
  }
  Page.preload = () => (Loaded ? Promise.resolve() : get().catch(() => {}));
  PAGES.push(Page);
  return Page;
}
const DeleteAccountHelp = page(() => import('./pages/DeleteAccountHelp.jsx'));
const NotFound = page(() => import('./pages/NotFound.jsx'));
const ClubDetail = page(() => import('./pages/Clubs.jsx').then((m) => ({ default: m.ClubDetail })));
const ChatRoom = page(() => import('./pages/Chat.jsx').then((m) => ({ default: m.ChatRoom })));
const TrendingAll = page(() => import('./pages/TrendingAll.jsx'));
import StarClub from './pages/StarClub.jsx';
const FanProfile = page(() => import('./pages/FanProfile.jsx'));
const Party = page(() => import('./pages/Party.jsx'));
const Admin = page(() => import('./pages/Admin.jsx'));
const NewsPage = page(() => import('./pages/NewsPage.jsx'));
const CreditsPage = page(() => import('./pages/CreditsPage.jsx'));
const ResetPassword = page(() => import('./pages/ResetPassword.jsx'));
const Leaders = page(() => import('./pages/Leaders.jsx'));
const Film = page(() => import('./pages/Film.jsx'));
const Poster = page(() => import('./pages/Poster.jsx'));
const Terms = page(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Terms })));
const Privacy = page(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Privacy })));
const Verify = page(() => import('./pages/Verify.jsx'));
const LevelWatcher = lazy(() => import('./components/LevelWatcher.jsx'));
import { StoryProvider } from './components/StoryViewer.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import PullToRefresh from './components/PullToRefresh.jsx';

function LoadingPage() {
  return (
    <div className="page">
      <div className="startup-logo" role="status" aria-label="Loading StarLoop">
        <img src="/logo.png" alt="StarLoop" width="1000" height="263" />
      </div>
      <BottomNavHome />
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { document.querySelector('.app')?.scrollTo?.(0, 0); window.scrollTo(0, 0); }, [pathname]);
  // Once the first page is up, quietly download the other main pages so tapping them never waits.
  useEffect(() => {
    const go = () => PAGES.reduce((p, P) => p.then(P.preload), Promise.resolve());
    if (document.documentElement.classList.contains('is-app') || navigator.connection?.saveData) return;
    const id = window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 2500);
    return () => (window.cancelIdleCallback ? cancelIdleCallback(id) : clearTimeout(id));
  }, []);
  return (
    <StoryProvider>
      <div className="stage">
        <div className="app">
          <ErrorBoundary key={pathname}>
          <Suspense fallback={<LoadingPage />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/discover" element={<Navigate to="/clubs" replace />} />
            <Route path="/trending" element={<TrendingAll />} />
            <Route path="/movies" element={<Navigate to="/chat" replace />} />
            <Route path="/clubs" element={<Discover />} />
            <Route path="/clubs/:key" element={<ClubDetail />} />
            <Route path="/chat" element={<Messages />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/messages/:userId" element={<MessageThread />} />
            <Route path="/post/:id" element={<PostPage />} />
            <Route path="/new" element={<NewPost />} />
            <Route path="/chat/:room" element={<ChatRoom />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/star/:id" element={<StarClub />} />
            <Route path="/fan/:id" element={<FanProfile />} />
            <Route path="/party/:id" element={<Party />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/news/:id" element={<NewsPage />} />
            <Route path="/credits" element={<CreditsPage />} />
            <Route path="/reset" element={<ResetPassword />} />
            <Route path="/verify" element={<Verify />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/leaders" element={<Leaders />} />
            <Route path="/film/:qid" element={<Film />} />
            <Route path="/poster" element={<Poster />} />
            <Route path="/delete-account" element={<DeleteAccountHelp />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <PullToRefresh />
          </Suspense>
          </ErrorBoundary>
          <Suspense fallback={null}><LevelWatcher /></Suspense>
        </div>
      </div>
    </StoryProvider>
  );
}
