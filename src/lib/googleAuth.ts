import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';
import { isElectronApp, isNativeCapacitorApp } from './serverConnection';

export const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

/** Default active HTTPS relay origin (override with VITE_GOOGLE_RELAY_ORIGIN when published or using a custom domain) */
export const DEFAULT_DEV_GOOGLE_RELAY_ORIGIN =
  'https://ais-dev-vhjhvkydbuvho2vgnqgqo7-597411182357.us-west1.run.app';

export const BRIDGE_STATE_KEY = 'cistek_google_bridge_state';
export const BRIDGE_REDIRECT_FLAG_KEY = 'cistek_google_bridge_redirect';

function isIpv4OrPrivateHost(host: string): boolean {
  const lower = (host || '').toLowerCase();
  if (!lower) return true;
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '0.0.0.0') return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(lower)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) return true;
  return false;
}

export function getConfiguredGoogleRelayOrigin(): string {
  try {
    const envVal = (
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_GOOGLE_RELAY_ORIGIN || ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (/^https:\/\/[^\s/]+$/i.test(envVal)) {
      return envVal;
    }
  } catch {
    // Ignore env read errors
  }
  return DEFAULT_DEV_GOOGLE_RELAY_ORIGIN;
}

/** Authorized HTTPS origin hosted in Firebase Auth for external-browser Google Sign-In relay */
export const AUTHORIZED_GOOGLE_RELAY_ORIGIN = getConfiguredGoogleRelayOrigin();

export function getGoogleRelayOrigin(): string {
  if (typeof window !== 'undefined') {
    // When running locally on PC / Electron (localhost or 127.0.0.1), open the bridge
    // directly on the local server using "localhost" (always authorized in Firebase Auth)
    // so login works reliably with zero dependency on external preview/published URLs.
    if (canUseLocalhostGoogleCallback()) {
      const port = window.location.port ? `:${window.location.port}` : '';
      return `http://localhost${port}`;
    }
    if (window.location.protocol === 'https:' && !isIpv4OrPrivateHost(window.location.hostname)) {
      return window.location.origin;
    }
  }
  return getConfiguredGoogleRelayOrigin();
}

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

export function isInAppWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  // Android WebView includes "; wv)" or "Version/4.0" without real standalone Chrome
  return /;\s*wv\)|\bWebView\b|Instagram|FBAN|FBAV|Line\//i.test(ua);
}

export function needsExternalGoogleBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeCapacitorApp() || isElectronApp() || isInAppWebView()) return true;
  const host = window.location.hostname.toLowerCase();
  const proto = window.location.protocol;
  // Normal desktop browser on http://localhost can run Firebase popup directly
  // (with localhost bridge fallback if blocked).
  if (proto === 'http:' && host === 'localhost') return false;
  if (proto === 'http:' || proto === 'file:' || proto === 'capacitor:') return true;
  if (isIpv4OrPrivateHost(host)) return true;
  return false;
}

export function canUseLocalhostGoogleCallback(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeCapacitorApp()) return false;
  const host = window.location.hostname.toLowerCase();
  return window.location.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1');
}

export function buildAndroidChromeIntentUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const scheme = parsed.protocol.replace(':', '');
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${scheme};package=com.android.chrome;end`;
  } catch {
    return url;
  }
}

export function generateBridgeCode(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildExternalGoogleRelayUrl(code: string): string {
  const params = new URLSearchParams({
    google_bridge: '1',
    code,
  });
  if (canUseLocalhostGoogleCallback() && typeof window !== 'undefined') {
    params.set('callback', window.location.origin);
  }
  return `${getGoogleRelayOrigin()}/?${params.toString()}`;
}

export function extractGoogleBridgeParams(): {
  active: boolean;
  code: string;
  callback: string;
} {
  if (typeof window === 'undefined') return { active: false, code: '', callback: '' };
  const params = new URLSearchParams(window.location.search);
  const queryActive = params.get('google_bridge') === '1';
  let redirectPending = false;
  let storedCode = '';
  let storedCallback = '';
  try {
    redirectPending = sessionStorage.getItem(BRIDGE_REDIRECT_FLAG_KEY) === '1';
    if (redirectPending && !queryActive) {
      const saved = sessionStorage.getItem(BRIDGE_STATE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { code?: string; callback?: string };
        storedCode = (parsed.code || '').trim();
        storedCallback = (parsed.callback || '').trim();
      }
    }
  } catch {
    // ignore storage errors
  }
  const active = queryActive || redirectPending;
  const code = (params.get('code') || storedCode || '').trim();
  const rawCallback = (params.get('callback') || storedCallback || '').trim();
  const safeCallback = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(rawCallback)
    ? rawCallback
    : '';
  return { active, code, callback: safeCallback };
}

export function isGooglePopupUnsupportedError(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('no está autorizado') ||
    lower.includes('unauthorized-domain') ||
    lower.includes('requested action is invalid') ||
    lower.includes('request action is invalid') ||
    lower.includes('invalid-action') ||
    lower.includes('missing-initial-state') ||
    lower.includes('no está disponible en este entorno') ||
    lower.includes('no permite abrir la ventana') ||
    lower.includes('operation-not-supported') ||
    lower.includes('ventana emergente') ||
    lower.includes('popup-blocked') ||
    lower.includes('webview')
  );
}

function translateFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  const rawMsg = ((err as Error)?.message || '').toLowerCase();
  if (code === 'auth/popup-closed-by-user') {
    return new Error('Se cerró la ventana de Google antes de completar el inicio de sesión.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error(
      'El navegador bloqueó la ventana emergente de Google. Usa "Abrir Google en Chrome / Brave" abajo o entra con tu correo/usuario y contraseña.'
    );
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return new Error(
      `El dominio (${host}) no está autorizado en Firebase Auth para Google. Usa "Abrir Google en Chrome / Brave" abajo o entra con tu correo/usuario y contraseña.`
    );
  }
  if (
    code === 'auth/invalid-action' ||
    code === 'auth/missing-initial-state' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/internal-error' ||
    rawMsg.includes('requested action is invalid') ||
    rawMsg.includes('request action is invalid') ||
    rawMsg.includes('invalid-action') ||
    rawMsg.includes('missing initial state')
  ) {
    return new Error(
      'Este navegador interno / WebView no permite la ventana emergente de Google. Abre el enlace en Chrome o Brave (botón de abajo) o entra con tu correo/usuario y contraseña.'
    );
  }
  return err instanceof Error ? err : new Error(String(err));
}

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else {
      if (!isSigningIn) {
        cachedAccessToken = null;
      }
      onAuthFailure?.();
    }
  });
};

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  // Never invoke signInWithPopup inside Capacitor Android APK or an in-app WebView
  if (isNativeCapacitorApp() || isInAppWebView()) {
    throw new Error(
      'En la app de Android / WebView debes abrir Google en Chrome o Brave para evitar el error de Firebase, o entrar con tu correo/usuario y contraseña.'
    );
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || (await result.user.getIdToken());
    if (!token) {
      throw new Error('No se obtuvo token de acceso de Google.');
    }
    cachedAccessToken = token;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    throw translateFirebaseAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInRedirect(): Promise<void> {
  if (isNativeCapacitorApp() || isInAppWebView()) {
    throw new Error('Abre este enlace en Google Chrome o Brave primero.');
  }
  try {
    await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
  } catch (err) {
    throw translateFirebaseAuthError(err);
  }
}

export async function readGoogleRedirectResult(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  if (isNativeCapacitorApp() || isInAppWebView()) return null;
  try {
    const result = await getRedirectResult(auth, browserPopupRedirectResolver);
    if (!result) return null;
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || (await result.user.getIdToken());
    if (!token) return null;
    cachedAccessToken = token;
    return { user: result.user, accessToken: token };
  } catch (err) {
    throw translateFirebaseAuthError(err);
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function logoutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut().catch(() => {});
}
