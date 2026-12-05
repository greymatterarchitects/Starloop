/* Runs first. Inside the Android app the same web code is served from https://localhost (bundled, offline),
   so links to our API, uploaded photos and share URLs must point at the live site instead.
   On the website none of this runs and SITE_ORIGIN is just the page's own origin. */
import { Capacitor } from '@capacitor/core';

const NATIVE = Capacitor.isNativePlatform();
export const SITE = (import.meta.env.VITE_SITE_URL || 'https://starloop-theta.vercel.app').replace(/\/$/, '');
/** Origin to use in links people share (and for API calls inside the app). */
globalThis.SITE_ORIGIN = NATIVE ? SITE : location.origin;

if (NATIVE) {
  document.documentElement.classList.add('is-app');
  const remote = (u) => (typeof u === 'string' && /^\/(api|uploads|s)\//.test(u) ? SITE + u : u);

  // fetch('/api/...') → live server
  const f = window.fetch.bind(window);
  window.fetch = (input, init) => f(typeof input === 'string' ? remote(input) : input, init);

  // Live updates (chat, messages, watch parties)
  const ES = window.EventSource;
  if (ES) window.EventSource = class extends ES { constructor(url, opts) { super(remote(url), opts); } };

  // <img src="/uploads/..."> → live server
  const setAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    return setAttr.call(this, name, (name === 'src' || name === 'poster') ? remote(value) : value);
  };
  const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...srcDesc, set(v) { srcDesc.set.call(this, remote(v)); } });

  // Links that would open a new browser tab for one of our own pages: open them inside the app.
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href && href.startsWith('/') && !href.startsWith('//') && a.target === '_blank') {
      e.preventDefault();
      history.pushState({}, '', href);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }, true);

  // Android back button: go back inside the app; close it from the home screen.
  import('@capacitor/app').then(({ App }) => App.addListener('backButton', ({ canGoBack }) => {
    const open = document.querySelector('.sheet, .alerts, [role="dialog"]');
    if (open) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
    if (canGoBack && location.pathname !== '/') history.back(); else App.exitApp();
  }));

  // Shared links (https://starloop.../star/X) opened from WhatsApp etc. land on the right page.
  import('@capacitor/app').then(({ App }) => App.addListener('appUrlOpen', ({ url }) => {
    try { const u = new URL(url); history.pushState({}, '', u.pathname + u.search); window.dispatchEvent(new PopStateEvent('popstate')); } catch {}
  }));
}
