import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect } from 'react';
import Home from './pages/Home.jsx';
const Discover = lazy(() => import('./pages/Discover.jsx'));
const ClubDetail = lazy(() => import('./pages/Clubs.jsx').then((m) => ({ default: m.ClubDetail })));
const ChatRoom = lazy(() => import('./pages/Chat.jsx').then((m) => ({ default: m.ChatRoom })));
const Messages = lazy(() => import('./pages/Messages.jsx'));
const MessageThread = lazy(() => import('./pages/Messages.jsx').then((m) => ({ default: m.MessageThread })));
const NewPost = lazy(() => import('./pages/PostPages.jsx').then((m) => ({ default: m.NewPost })));
const PostPage = lazy(() => import('./pages/PostPages.jsx').then((m) => ({ default: m.PostPage })));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const TrendingAll = lazy(() => import('./pages/TrendingAll.jsx'));
import StarClub from './pages/StarClub.jsx';
const FanProfile = lazy(() => import('./pages/FanProfile.jsx'));
const Party = lazy(() => import('./pages/Party.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const NewsPage = lazy(() => import('./pages/NewsPage.jsx'));
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'));
const Leaders = lazy(() => import('./pages/Leaders.jsx'));
const Film = lazy(() => import('./pages/Film.jsx'));
const Poster = lazy(() => import('./pages/Poster.jsx'));
const Terms = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Terms })));
const Privacy = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Privacy })));
const Verify = lazy(() => import('./pages/Verify.jsx'));
const LevelWatcher = lazy(() => import('./components/LevelWatcher.jsx'));
import { StoryProvider } from './components/StoryViewer.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { document.querySelector('.app')?.scrollTo?.(0, 0); window.scrollTo(0, 0); }, [pathname]);
  // Once the first page is up, quietly download the other main pages so tapping them never waits.
  useEffect(() => {
    const go = () => [
      () => import('./pages/Discover.jsx'), () => import('./pages/Chat.jsx'), () => import('./pages/Profile.jsx'),
      () => import('./pages/PostPages.jsx'), () => import('./pages/TrendingAll.jsx'), () => import('./pages/FanProfile.jsx'),
      () => import('./pages/Leaders.jsx'), () => import('./pages/Film.jsx'), () => import('./pages/Party.jsx'),
      () => import('./pages/Messages.jsx'), () => import('./pages/NewsPage.jsx'), () => import('./pages/Clubs.jsx'),
    ].reduce((p, load) => p.then(() => load().catch(() => {})), Promise.resolve());
    if (navigator.connection?.saveData) return;
    const id = window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : setTimeout(go, 2500);
    return () => (window.cancelIdleCallback ? cancelIdleCallback(id) : clearTimeout(id));
  }, []);
  return (
    <StoryProvider>
      <div className="stage">
        <div className="app">
          <ErrorBoundary key={pathname}>
          <Suspense fallback={<div className="page" />}>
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
            <Route path="/reset" element={<ResetPassword />} />
            <Route path="/verify" element={<Verify />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/leaders" element={<Leaders />} />
            <Route path="/film/:qid" element={<Film />} />
            <Route path="/poster" element={<Poster />} />
            <Route path="*" element={<Home />} />
          </Routes>
          </Suspense>
          </ErrorBoundary>
          <Suspense fallback={null}><LevelWatcher /></Suspense>
        </div>
      </div>
    </StoryProvider>
  );
}
