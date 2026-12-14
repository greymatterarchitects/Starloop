/* Firebase sign-in helpers shared by mobile OTP, Continue with Google and OTP password reset.
   In the browser: Firebase's web SDK (invisible reCAPTCHA, Google popup).
   In the Android app (Capacitor): the native Firebase SDK (no reCAPTCHA, native Google account picker).
   Either way we end with a Firebase ID token that our server checks with Google. */
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

export const isNativeApp = () => Capacitor.isNativePlatform();

let configP = null;
export const phoneConfig = () => (configP ||= fetch('/api/fans/auth/phone/config').then((r) => {
  if (!r.ok) throw new Error('Could not load sign-in configuration');
  return r.json();
}).catch(() => {
  configP = null;
  return { ready: false };
}));

let webP = null;
async function webAuth() {
  webP ||= (async () => {
    const cfg = await phoneConfig();
    if (!cfg.ready) throw new Error('Sign-in with Firebase isn’t available yet');
    const [{ initializeApp }, auth] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId });
    return { auth: auth.getAuth(app), ...auth };
  })().catch((error) => {
    webP = null;
    throw error;
  });
  return webP;
}
/** Never leave the button on "Please wait…" forever: give up with a clear message. */
function timeout(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Sign-in timed out'), { code: 'timeout' })), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

async function nativeIdToken(auth) {
  const { token } = await timeout(auth.getIdToken(), 20000);
  if (!token) throw new Error('Could not verify your sign-in. Please try again');
  return token;
}

/**
 * Sends an SMS code to `e164`. Resolves to { confirm(code) => idToken, auto }.
 * `auto` is true when Android read the SMS by itself (no code to type).
 * `box` is an empty element for the web reCAPTCHA; `verifierRef` keeps it between resends.
 */
export async function sendPhoneCode(e164, box, verifierRef, resendCode = false) {
  if (isNativeApp()) {
    // The Capacitor plugin is a proxy that supplies a "then" method on property access.
    // Keep it synchronous so promise resolution never treats the plugin as a thenable.
    const fa = FirebaseAuthentication;
    const listeners = [];
    try {
      let resolve, reject;
      const pending = new Promise((onSuccess, onFailure) => {
        resolve = onSuccess;
        reject = onFailure;
      });
      listeners.push(await fa.addListener('phoneCodeSent', ({ verificationId }) => {
        resolve({
          auto: false,
          confirm: async (code) => {
            await timeout(fa.confirmVerificationCode({ verificationId, verificationCode: code }), 30000);
            return nativeIdToken(fa);
          },
        });
      }));
      listeners.push(await fa.addListener('phoneVerificationCompleted', () => {
        resolve({ auto: true, confirm: () => nativeIdToken(fa) });
      }));
      listeners.push(await fa.addListener('phoneVerificationFailed', ({ message, code }) => {
        reject(Object.assign(new Error(message || 'Could not send the code'), { code }));
      }));
      fa.signInWithPhoneNumber({ phoneNumber: e164, resendCode }).catch(reject);
      return await timeout(pending, 90000);
    } finally {
      await Promise.allSettled(listeners.map((listener) => listener.remove()));
    }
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
    const fa = FirebaseAuthentication;
    await timeout(fa.signInWithGoogle(), 90000);
    return nativeIdToken(fa);
  }
  const fb = await webAuth();
  const r = await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
  return r.user.getIdToken();
}

/** Friendly messages for Firebase errors. Setup problems say exactly what to fix, plus the raw code. */
export function niceAuthError(x) {
  const raw = (String(x?.code || '') + ' ' + String(x?.message || '')).trim();
  const tag = raw ? ` [${raw.replace(/^Firebase: /, '').slice(0, 90)}]` : '';
  const c = raw;
  if (/invalid.verification.code|invalid sms verification code/i.test(c)) return 'Wrong code. Check the SMS and try again';
  if (/code.expired|session.expired|sms code has expired/i.test(c)) return 'That code has expired. Send a new one';
  if (/popup-closed|cancelled|canceled|12501|16:/.test(c)) return 'Sign-in was cancelled';
  if (/invalid-phone-number/.test(c)) return 'Enter a valid mobile number with country code';
  if (/too-many-requests|quota|17010|17052/.test(c)) return `Too many tries. Please wait a while and try again${tag}`;
  if (/popup-blocked/.test(c)) return 'Allow pop-ups for this site, then try again';
  // ----- app / Firebase setup problems (fixable only in the Firebase / Google Play consoles) -----
  if (/\b10\b|DEVELOPER_ERROR|developer error/i.test(c))
    return `Google sign-in isn’t set up for this app build: add the app’s SHA-1 and SHA-256 fingerprints in Firebase. If you installed from Google Play, also add Play’s “App signing key” fingerprints.${tag}`;
  if (/app-not-authorized|INVALID_APP_CREDENTIAL|missing-client-identifier|17028|17093|play.?integrity|safetynet|recaptcha/i.test(c))
    return `Mobile OTP isn’t set up for this app build: add the app’s SHA-256 fingerprint in Firebase and enable the Play Integrity API in Google Cloud.${tag}`;
  if (/billing-not-enabled|BILLING_NOT_ENABLED/i.test(c))
    return `Mobile OTP needs the Firebase Blaze (pay-as-you-go) plan to send SMS. Please use Google or Email for now.${tag}`;
  if (/operation-not-allowed|OPERATION_NOT_ALLOWED|17006/i.test(c))
    return `This sign-in method is switched off in Firebase (Authentication → Sign-in method).${tag}`;
  if (/network|timeout|unavailable|7:/i.test(c)) return `Couldn’t reach Google. Check your internet and try again.${tag}`;
  return (x?.message?.replace(/^Firebase: /, '') || 'Something went wrong. Please try again') + (x?.code ? ` [${x.code}]` : '');
}
