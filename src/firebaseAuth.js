/* Firebase sign-in helpers shared by mobile OTP, Continue with Google and OTP password reset.
   In the browser: Firebase's web SDK (invisible reCAPTCHA, Google popup).
   In the Android app (Capacitor): the native Firebase SDK (no reCAPTCHA, native Google account picker).
   Either way we end with a Firebase ID token that our server checks with Google. */
import { Capacitor } from '@capacitor/core';

export const isNativeApp = () => Capacitor.isNativePlatform();

let configP = null; // Firebase web config from our server – asked once per visit
export const phoneConfig = () => (configP ||= fetch('/api/fans/auth/phone/config').then((r) => r.json()).catch(() => ({ ready: false })));

let webP = null;
async function webAuth() {
  webP ||= (async () => {
    const cfg = await phoneConfig();
    if (!cfg.ready) throw new Error('Sign-in with Firebase isn’t available yet');
    const [{ initializeApp }, auth] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId });
    return { auth: auth.getAuth(app), ...auth };
  })();
  return webP;
}
const nativeAuth = () => import('@capacitor-firebase/authentication').then((m) => m.FirebaseAuthentication);

/**
 * Sends an SMS code to `e164`. Resolves to { confirm(code) => idToken, auto }.
 * `auto` is true when Android read the SMS by itself (no code to type).
 * `box` is an empty element for the web reCAPTCHA; `verifierRef` keeps it between resends.
 */
export async function sendPhoneCode(e164, box, verifierRef) {
  if (isNativeApp()) {
    const fa = await nativeAuth();
    await fa.removeAllListeners();
    return new Promise((resolve, reject) => {
      const done = () => fa.removeAllListeners();
      fa.addListener('phoneCodeSent', (e) => {
        resolve({
          auto: false,
          confirm: async (code) => {
            await fa.confirmVerificationCode({ verificationId: e.verificationId, verificationCode: code });
            done();
            return (await fa.getIdToken()).token;
          },
        });
      });
      fa.addListener('phoneVerificationCompleted', () => { done(); resolve({ auto: true, confirm: async () => (await fa.getIdToken()).token }); });
      fa.addListener('phoneVerificationFailed', (e) => { done(); reject(Object.assign(new Error(e.message || 'Could not send the code'), { code: e.code || '' })); });
      fa.signInWithPhoneNumber({ phoneNumber: e164 }).catch((x) => { done(); reject(x); });
    });
  }
  const fb = await webAuth();
  // Invisible reCAPTCHA stops bots from sending SMS (and running up the bill).
  if (!verifierRef.current) verifierRef.current = new fb.RecaptchaVerifier(fb.auth, box, { size: 'invisible' });
  const c = await fb.signInWithPhoneNumber(fb.auth, e164, verifierRef.current);
  return { auto: false, confirm: async (code) => (await c.confirm(code)).user.getIdToken() };
}

/** Continue with Google → Firebase ID token. */
export async function googleIdToken() {
  if (isNativeApp()) {
    const fa = await nativeAuth();
    await fa.signInWithGoogle();
    return (await fa.getIdToken()).token;
  }
  const fb = await webAuth();
  const r = await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
  return r.user.getIdToken();
}

/** Friendly messages for Firebase errors. */
export function niceAuthError(x) {
  const c = String(x?.code || '') + ' ' + String(x?.message || '');
  if (/invalid-verification-code/.test(c)) return 'Wrong code. Check the SMS and try again';
  if (/code-expired|session-expired/.test(c)) return 'That code has expired. Send a new one';
  if (/too-many-requests|quota/.test(c)) return 'Too many tries. Please wait a while and try again';
  if (/operation-not-allowed|billing-not-enabled/.test(c)) return 'This sign-in method isn’t available yet. Please use Email for now';
  if (/invalid-phone-number/.test(c)) return 'Enter a valid mobile number';
  if (/popup-closed|cancelled|canceled|12501/.test(c)) return 'Sign-in was cancelled';
  if (/popup-blocked/.test(c)) return 'Allow pop-ups for this site, then try again';
  return x?.message?.replace(/^Firebase: /, '') || 'Something went wrong. Please try again';
}
