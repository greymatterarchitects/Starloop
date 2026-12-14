/* Runs first. Inside the Android app the same web code is served from https://localhost (bundled, offline),
   so links to our API, uploaded photos and share URLs must point at the live site instead.
   On the website none of this runs and SITE_ORIGIN is just the page's own origin. */
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';

const NATIVE = Capacitor.isNativePlatform();
export const SITE = (import.meta.env.VITE_SITE_URL || 'https://starloop-theta.vercel.app').replace(/\/$/, '');
const PUBLIC_SITE = (import.meta.env.VITE_PUBLIC_SITE_URL || SITE).replace(/\/$/, '');
/** Origin to use in links people share (and for API calls inside the app). */
globalThis.SITE_ORIGIN = NATIVE ? SITE : location.origin;

if (NATIVE) {
  document.documentElement.classList.add('is-app');
  const remote = (u) => (typeof u === 'string' && /^\/(api|uploads|s)\//.test(u) ? SITE + u : u);

  // The CDN can serve a cached website response without CORS headers. Use Android's HTTP
  // client for our JSON API, preserving WebView fetch for files and other requests.
  const f = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const method = (init?.method || 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    // A test build can share the established CDN for public Home data. Account and
    // session requests always go to the same backend as that build's Firebase project.
    const publicContent = typeof input === 'string'
      && /^\/api\/(stars|fanbase|portraits|movies|news|industries|clubs|sources|search)(?:[/?]|$)/.test(input);
    const url = method === 'GET' && publicContent && !headers.has('Authorization')
      ? PUBLIC_SITE + input : remote(input);
    const jsonPost = method === 'POST' && typeof init?.body === 'string'
      && headers.get('Content-Type')?.startsWith('application/json');
    if (typeof input !== 'string' || !input.startsWith('/api/') || (method !== 'GET' && !jsonPost)) {
      return f(url, init);
    }

    const signal = init?.signal;
    signal?.throwIfAborted();
    let abort;
    const request = CapacitorHttp.request({
      url, method, headers: Object.fromEntries(headers),
      data: jsonPost ? init.body : undefined,
      connectTimeout: 15000, readTimeout: 65000,
    });
    try {
      const result = signal ? await Promise.race([request, new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
      })]) : await request;
      const empty = [204, 205, 304].includes(result.status);
      const body = empty ? null : typeof result.data === 'string' ? result.data : JSON.stringify(result.data);
      return new Response(body, { status: result.status, headers: result.headers });
    } catch (e) {
      if (signal?.aborted) throw e;
      // Android's own wording ("Unable to resolve host ...") means nothing to a fan.
      throw new TypeError('No internet connection. Check it and try again');
    } finally {
      if (abort) signal.removeEventListener('abort', abort);
    }
  };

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

  // Android's web view has no share sheet and ignores downloads, so both go through our small native plugin
  // (StarMediaPlugin.java): the normal Android share sheet, and "save to the phone's gallery".
  const StarMedia = registerPlugin('StarMedia');
  const base64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  const share = async ({ title, text, url, files } = {}) => {
    const file = files?.[0];
    await StarMedia.share({
      title: title || '', text: [text, url].filter(Boolean).join('\n'),
      ...(file ? { data: await base64(file), filename: file.name, mime: file.type } : {}),
    });
  };
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  globalThis.saveToPhone = async (blob, filename) => StarMedia.save({ data: await base64(blob), filename, mime: blob.type });

  // Android back button: close whatever is open on top, else go back inside the app; close it from the home screen.
  import('@capacitor/app').then(({ App }) => App.addListener('backButton', ({ canGoBack }) => {
    const open = [...document.querySelectorAll('.sheet, .post-sheet, .photo-view, .story, .alerts, .bday--pop')].at(-1);
    if (open) {
      if (open.matches('.story')) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else if (open.matches('.alerts')) document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      else if (open.matches('.bday--pop')) open.querySelector('.bday__close')?.click();
      else open.click(); // the dimmed area behind a sheet closes it
      return;
    }
    if (canGoBack && location.pathname !== '/') history.back(); else App.exitApp();
  }));

  // Shared links (https://starloop.../star/X) opened from WhatsApp etc. land on the right page.
  import('@capacitor/app').then(({ App }) => App.addListener('appUrlOpen', ({ url }) => {
    try {
      const u = new URL(url);
      if (u.pathname.endsWith('.html')) { location.assign(u.pathname); return; }
      const to = appPath(u);
      import('./fan.js').then(({ noteLink }) => noteLink(u.search + (to.includes('?ref=') ? `&${to.split('?')[1]}` : '')));
      history.pushState({}, '', to);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {}
  }));

  // /s/<kind>/<id> share links are turned into pages by the server on the website; inside the app we do it here
  // (same mapping as describe() in server/og.js).
  function appPath(u) {
    const [, s, kind, raw] = u.pathname.split('/');
    if (s !== 's') return u.pathname + u.search;
    const id = raw && raw !== '_' ? decodeURIComponent(raw) : '';
    if (['star', 'fan', 'city', 'birthday', 'fdfs'].includes(kind) && id) return `/star/${encodeURIComponent(id)}`;
    if (kind === 'trending') return /^[a-z]{3,12}$/.test(id) ? `/trending?industry=${id}` : '/trending';
    if (kind === 'invite' && /^[a-f0-9]{16}$/.test(id)) return `/?ref=${id}`;
    return '/';
  }
}
