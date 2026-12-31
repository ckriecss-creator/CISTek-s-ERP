import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import {
  BRIDGE_REDIRECT_FLAG_KEY,
  BRIDGE_STATE_KEY,
  buildAndroidChromeIntentUrl,
  extractGoogleBridgeParams,
  googleSignIn,
  googleSignInRedirect,
  isAndroidDevice,
  isInAppWebView,
  readGoogleRedirectResult,
} from '../lib/googleAuth';

export const GoogleBridgeRelay: React.FC = () => {
  const initialParams = extractGoogleBridgeParams();
  const [bridgeMeta] = useState<{ code: string; callback: string }>(() => {
    if (initialParams.code || initialParams.callback) {
      try {
        sessionStorage.setItem(
          BRIDGE_STATE_KEY,
          JSON.stringify({ code: initialParams.code, callback: initialParams.callback })
        );
      } catch {
        // ignore storage errors
      }
      return { code: initialParams.code, callback: initialParams.callback };
    }
    try {
      const saved = sessionStorage.getItem(BRIDGE_STATE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { code?: string; callback?: string };
        return { code: parsed.code || '', callback: parsed.callback || '' };
      }
    } catch {
      // ignore storage errors
    }
    return { code: '', callback: '' };
  });

  const { code, callback } = bridgeMeta;
  const inWebView = isInAppWebView();
  const onAndroid = isAndroidDevice();
  const currentHref = typeof window !== 'undefined' ? window.location.href : '';

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showRedirectFallback, setShowRedirectFallback] = useState(onAndroid);
  const [accessToken, setAccessToken] = useState('');
  const [email, setEmail] = useState('');
  const [autoSent, setAutoSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const finalizeAuthorizedToken = useCallback(
    async (token: string, userEmail: string) => {
      setAccessToken(token);
      setEmail(userEmail);
      try {
        sessionStorage.removeItem(BRIDGE_REDIRECT_FLAG_KEY);
      } catch {
        // ignore storage errors
      }
      if (code) {
        const targets: string[] = [];
        if (callback) {
          targets.push(`${callback}/api/auth/google-browser/complete`);
        }
        // If relay runs on the local PC server (localhost or 127.0.0.1), also try relative endpoint
        // in case IPv4/IPv6 loopback differs between callback and current browser origin.
        if (
          typeof window !== 'undefined' &&
          window.location.protocol === 'http:' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
          !targets.includes('/api/auth/google-browser/complete')
        ) {
          targets.push('/api/auth/google-browser/complete');
        }
        for (const target of targets) {
          try {
            const res = await fetch(target, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code, accessToken: token }),
            });
            if (res.ok) {
              setAutoSent(true);
              break;
            }
          } catch {
            // Try next target or fall back to manual copy/paste
          }
        }
      }
    },
    [callback, code]
  );

  useEffect(() => {
    if (inWebView) return;
    let active = true;
    void (async () => {
      try {
        const res = await readGoogleRedirectResult();
        if (!active) return;
        try {
          sessionStorage.removeItem(BRIDGE_REDIRECT_FLAG_KEY);
        } catch {
          // ignore
        }
        if (!res) return;
        await finalizeAuthorizedToken(res.accessToken, res.user.email || '');
      } catch (err) {
        if (!active) return;
        try {
          sessionStorage.removeItem(BRIDGE_REDIRECT_FLAG_KEY);
        } catch {
          // ignore
        }
        setError((err as Error).message || 'No se pudo completar el regreso desde Google.');
      }
    })();
    return () => {
      active = false;
    };
  }, [finalizeAuthorizedToken, inWebView]);

  const handleContinueWithGoogle = async () => {
    setBusy(true);
    setError('');
    try {
      const { user, accessToken: token } = await googleSignIn();
      await finalizeAuthorizedToken(token, user.email || '');
    } catch (err) {
      setError((err as Error).message || 'No se pudo completar el inicio de sesión con Google.');
      setShowRedirectFallback(true);
    } finally {
      setBusy(false);
    }
  };

  const handleRedirectFallback = async () => {
    setBusy(true);
    setError('');
    try {
      try {
        sessionStorage.setItem(BRIDGE_REDIRECT_FLAG_KEY, '1');
        if (code || callback) {
          sessionStorage.setItem(BRIDGE_STATE_KEY, JSON.stringify({ code, callback }));
        }
      } catch {
        // ignore
      }
      await googleSignInRedirect();
    } catch (err) {
      try {
        sessionStorage.removeItem(BRIDGE_REDIRECT_FLAG_KEY);
      } catch {
        // ignore
      }
      setError((err as Error).message || 'No se pudo redirigir a Google.');
      setBusy(false);
    }
  };

  const handleCopyToken = async () => {
    if (!accessToken) return;
    try {
      await navigator.clipboard.writeText(accessToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback: user selects textarea
    }
  };

  const handleCopyUrl = async () => {
    if (!currentHref) return;
    try {
      await navigator.clipboard.writeText(currentHref);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-8 text-slate-100">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl sm:p-8">
        <div className="flex items-center gap-3">
          <img
            src="/cistek-logo.png"
            alt="CISTek's ERP"
            className="h-12 w-12 rounded-xl object-cover shadow-md"
          />
          <div>
            <h1 className="text-lg font-bold text-white">CISTek&apos;s ERP</h1>
            <p className="text-xs text-slate-400">Inicio seguro con Google en navegador externo</p>
          </div>
        </div>

        {inWebView ? (
          <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
            <p className="font-bold text-amber-300">
              Esta página se abrió dentro de un navegador interno (WebView).
            </p>
            <p className="leading-relaxed">
              Google bloquea el inicio de sesión en WebView con el error{' '}
              <strong>&quot;The requested action is invalid&quot;</strong>. Abre este enlace en{' '}
              <strong>Google Chrome</strong> o <strong>Brave</strong>:
            </p>
            <div className="flex flex-wrap gap-2">
              {onAndroid && currentHref && (
                <a
                  href={buildAndroidChromeIntentUrl(currentHref)}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Abrir en Chrome</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-slate-900 px-3 text-xs font-semibold text-amber-200 hover:bg-slate-800"
              >
                <Copy className="h-4 w-4" />
                <span>{copiedUrl ? 'Copiado' : 'Copiar enlace'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
            <p className="leading-relaxed">
              Autoriza tu cuenta de Google aquí en Chrome, Brave o Edge para entrar de forma segura
              a tu app de <strong>PC</strong> o <strong>Android</strong>.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-900/60 bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-300">
            {error}
          </div>
        )}

        {!accessToken ? (
          <div className="space-y-2.5">
            {!inWebView && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleContinueWithGoogle()}
                className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-slate-700 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{busy ? 'Conectando con Google...' : 'Continuar con Google'}</span>
              </button>
            )}

            {!inWebView && showRedirectFallback && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRedirectFallback()}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 text-xs font-bold text-blue-300 transition-colors hover:bg-blue-500/20 disabled:opacity-60"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>¿Bloqueó la ventana emergente? Usar redirección en Chrome</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div className="space-y-1">
                <div className="font-bold">
                  ¡Sesión autorizada{email ? ` (${email})` : ''}!
                </div>
                {autoSent ? (
                  <p>
                    Se envió automáticamente a tu PC. Regresa a la ventana de CISTek&apos;s ERP y
                    ya entrarás solo. Puedes cerrar esta pestaña.
                  </p>
                ) : (
                  <p>
                    Copia el código de sesión de abajo y pégalo en tu app de{' '}
                    <strong>PC</strong> o <strong>Android</strong>.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Código de sesión de Google (solo uso temporal)
              </label>
              <textarea
                readOnly
                rows={3}
                value={accessToken}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
              >
                <Copy className="h-4 w-4" />
                <span>{copied ? '¡Código copiado!' : 'Copiar código de sesión'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setAccessToken('');
                setAutoSent(false);
                setEmail('');
                setCopied(false);
              }}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Usar otra cuenta de Google</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
