import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  applyClientUpdate,
  clearUpdateGuardForRelease,
  compareVersions,
  formatBytes,
  getClientRuntimeInfo,
  getEffectiveUpdateKey,
  getUpdateLoopStatus,
  isReleaseSkipped,
  loadInjectedUpdateKeys,
  markUpdateKeyInjected,
  pruneCompletedUpdateGuards,
  recordUpdateAttempt,
  skipReleaseVersion,
} from '../lib/updater';
import type {
  ClientRuntimeInfo,
  LatestUpdatesResponse,
  PublicReleaseInfo,
  UpdateProgressEvent,
} from '../lib/updater';

interface UpdateBannerProps {
  latestData: LatestUpdatesResponse | null;
  onRefreshCheck?: () => Promise<void>;
  preLogin?: boolean;
}

const AUTO_COUNTDOWN_SEC = 4;

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  latestData,
  preLogin = false,
}) => {
  const [runtime, setRuntime] = useState<ClientRuntimeInfo | null>(null);
  const [injectedKeys, setInjectedKeys] = useState<Set<string>>(() => new Set());
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [skippedTick, setSkippedTick] = useState(0);
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loopNotice, setLoopNotice] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [autoCancelledId, setAutoCancelledId] = useState<string | null>(null);
  const [restartReady, setRestartReady] = useState(false);

  const initialWebReleaseIdRef = useRef<string | null | undefined>(undefined);
  const autoTriggeredRef = useRef<string | null>(null);
  const applyingTimeoutRef = useRef<number | null>(null);

  // Check runtime info AND persisted injected update keys ONCE on program startup
  useEffect(() => {
    let active = true;
    void Promise.all([getClientRuntimeInfo(), loadInjectedUpdateKeys()]).then(([info, keys]) => {
      if (!active) return;
      pruneCompletedUpdateGuards(info);
      setInjectedKeys(keys);
      setRuntime(info);
      setKeysLoaded(true);
    });
    return () => {
      active = false;
      if (applyingTimeoutRef.current !== null) {
        window.clearTimeout(applyingTimeoutRef.current);
      }
    };
  }, []);

  // Capture whichever web bundle was already loaded when this browser tab booted
  useEffect(() => {
    if (!latestData) return;
    if (initialWebReleaseIdRef.current === undefined) {
      initialWebReleaseIdRef.current = latestData.activeWebReleaseId ?? null;
    }
  }, [latestData]);

  const candidate: PublicReleaseInfo | null = React.useMemo(() => {
    if (!latestData || !runtime) return null;
    const allowDowngrade = Boolean(latestData.settings?.allowDowngrade);

    if (runtime.platform === 'windows') {
      const win = latestData.latest.windows;
      if (!win) return null;
      const cmp = compareVersions(win.version, runtime.version);
      if (cmp > 0 || (allowDowngrade && cmp !== 0)) return win;
      return null;
    }

    if (runtime.platform === 'android') {
      const andr = latestData.latest.android;
      if (!andr) return null;
      const cmp = compareVersions(andr.version, runtime.version);
      const codeHigher = andr.versionCode > runtime.versionCode;
      if (cmp > 0 || (cmp === 0 && codeHigher) || (allowDowngrade && (cmp !== 0 || codeHigher))) {
        return andr;
      }
      return null;
    }

    // Web / PWA: trigger when active web release changed AFTER this tab booted (or server triggered rollback/update)
    const web = latestData.latest.web;
    const initialId = initialWebReleaseIdRef.current;
    if (initialId === undefined) return null;
    if (web && web.id !== initialId) {
      const cmp = compareVersions(web.version, runtime.version);
      if (cmp > 0 || (allowDowngrade && cmp !== 0)) {
        return web;
      }
      return null;
    }
    if (!web && initialId !== null && latestData.triggeredPlatform === 'web') {
      return {
        id: 'web_base_rollback',
        platform: 'web',
        variant: 'web-bundle',
        version: latestData.serverVersion || runtime.version,
        versionCode: 0,
        originalName: 'CISTek ERP Web',
        sizeBytes: 0,
        sha256: '',
        notes: 'Se restauró la versión base del sistema web.',
        mandatory: false,
        publishedAt: latestData.updatedAt,
        downloadUrl: '',
      };
    }
    return null;
  }, [latestData, runtime]);

  const candidateKey = React.useMemo(() => {
    if (!candidate) return '';
    return getEffectiveUpdateKey(candidate);
  }, [candidate]);

  const isKeyAlreadyInjected = React.useMemo(() => {
    if (!candidateKey || !keysLoaded) return false;
    return injectedKeys.has(candidateKey);
  }, [candidateKey, injectedKeys, keysLoaded]);

  const loopStatus = React.useMemo(() => {
    if (!candidate || !runtime) return { blocked: false, record: null, reason: '' };
    return getUpdateLoopStatus(candidate, runtime);
    // skippedTick ensures re-evaluation when user clicks Reintentar / Omitir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate, runtime, skippedTick]);

  const isSkipped = React.useMemo(() => {
    if (!candidate) return false;
    return isReleaseSkipped(candidate.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate, skippedTick]);

  const effectiveLoopNotice = loopNotice || (loopStatus.blocked ? loopStatus.reason : null);

  const shouldAutoApply = React.useMemo(() => {
    if (!keysLoaded || !candidate || !latestData || !runtime) return false;
    if (isKeyAlreadyInjected || loopStatus.blocked || isSkipped) return false;
    if (autoCancelledId === candidate.id) return false;
    if (dismissedId === candidate.id && !candidate.mandatory) return false;

    // Before login (first open): apply immediately to keep the app updated right away
    if (preLogin) {
      if (runtime.platform === 'windows') return runtime.isPackagedDesktop;
      if (runtime.platform === 'android') return runtime.hasNativeAndroidUpdater;
      if (runtime.platform === 'web') return true;
      return false;
    }

    // While signed in: respect server auto-apply flags so we never interrupt active work
    if (runtime.platform === 'windows') {
      return Boolean(latestData.settings?.autoApplyDesktop) && runtime.isPackagedDesktop;
    }
    if (runtime.platform === 'android') {
      return Boolean(latestData.settings?.autoPromptAndroid) && runtime.hasNativeAndroidUpdater;
    }
    if (runtime.platform === 'web') {
      return Boolean(latestData.settings?.autoReloadWeb);
    }
    return false;
  }, [keysLoaded, candidate, latestData, runtime, isKeyAlreadyInjected, loopStatus.blocked, isSkipped, autoCancelledId, dismissedId, preLogin]);

  const handleApply = useCallback(
    async (isManual = false) => {
      if (!candidate || !runtime || applying) return;

      const key = getEffectiveUpdateKey(candidate);
      if (!isManual) {
        if (injectedKeys.has(key)) {
          setCountdown(null);
          setAutoCancelledId(candidate.id);
          return;
        }
        const check = getUpdateLoopStatus(candidate, runtime);
        if (check.blocked) {
          setCountdown(null);
          setLoopNotice(check.reason);
          setAutoCancelledId(candidate.id);
          return;
        }
      }

      if (applyingTimeoutRef.current !== null) {
        window.clearTimeout(applyingTimeoutRef.current);
        applyingTimeoutRef.current = null;
      }

      // Persist the unique modification key & attempt BEFORE invoking native installer or reload,
      // so on the next startup this key is detected immediately and nothing downloads or installs again.
      recordUpdateAttempt(candidate, runtime);
      if (!isManual || runtime.platform === 'web') {
        await markUpdateKeyInjected(candidate);
        setInjectedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });
      }
      setApplying(true);
      setCountdown(null);
      setErrorMsg(null);
      setStatusMsg(null);
      if (isManual) setLoopNotice(null);

      try {
        const res = await applyClientUpdate(
          candidate,
          runtime,
          (ev) => {
            setProgress(ev);
          },
          true,
          {
            isManual,
            allowDowngrade: Boolean(latestData?.settings?.allowDowngrade),
          }
        );

        if (res.alreadyInjected) {
          await markUpdateKeyInjected(candidate);
          setInjectedKeys((prev) => {
            const next = new Set(prev);
            next.add(key);
            return next;
          });
          setCountdown(null);
          setApplying(false);
          return;
        }

        if (res.loopPrevented) {
          setLoopNotice(
            res.error ||
              `Se pausó la instalación automática para evitar un bucle en v${candidate.version}.`
          );
          setAutoCancelledId(candidate.id);
          setSkippedTick((n) => n + 1);
          setApplying(false);
          return;
        }

        if (!res.ok) {
          setErrorMsg(res.error || 'No se pudo completar la actualización.');
          setSkippedTick((n) => n + 1);
          setApplying(false);
          return;
        }

        if (res.needsPermission) {
          setStatusMsg(
            'Habilita "Permitir desde esta fuente" en Android y vuelve a tocar "Actualizar ahora".'
          );
          setSkippedTick((n) => n + 1);
          setApplying(false);
          return;
        }

        if (runtime.platform === 'android' && res.installing) {
          await markUpdateKeyInjected(candidate);
          setInjectedKeys((prev) => {
            const next = new Set(prev);
            next.add(key);
            return next;
          });
          setStatusMsg(
            'Se abrió el instalador de Android. Si cancelas la instalación, no volverá a abrirse solo al reiniciar.'
          );
          setSkippedTick((n) => n + 1);
          setApplying(false);
          return;
        }

        if (res.devMode || res.message) {
          setStatusMsg(res.message || 'Actualización lista. Reinicia para aplicar los cambios.');
          if (candidate.platform === 'web' || runtime.platform === 'web') {
            setRestartReady(true);
          }
          setSkippedTick((n) => n + 1);
          setApplying(false);
          return;
        }

        // Safety fallback: if Windows installer was launched but process didn't exit,
        // unfreeze the UI instead of spinning forever.
        if (runtime.platform === 'windows' && res.installing) {
          await markUpdateKeyInjected(candidate);
          setInjectedKeys((prev) => {
            const next = new Set(prev);
            next.add(key);
            return next;
          });
          setStatusMsg(
            `Instalando v${candidate.version}. La aplicación se reiniciará para aplicar los cambios.`
          );
          setRestartReady(true);
          applyingTimeoutRef.current = window.setTimeout(() => {
            setApplying(false);
            setSkippedTick((n) => n + 1);
            setLoopNotice(
              `Si la instalación de v${candidate.version} fue cancelada o falló, no se volverá a iniciar automáticamente al reiniciar.`
            );
          }, 20000);
        }
      } catch (err) {
        setErrorMsg((err as Error).message || 'Error al aplicar la actualización.');
        setSkippedTick((n) => n + 1);
        setApplying(false);
      }
    },
    [candidate, runtime, applying, injectedKeys, latestData?.settings?.allowDowngrade]
  );

  // Reset transient messages when a different release arrives
  useEffect(() => {
    setErrorMsg(null);
    setStatusMsg(null);
    setLoopNotice(null);
  }, [candidate?.id]);

  // Auto-update timer:
  // - On login screen (preLogin): immediately download & apply WITHOUT asking (strictly guarded against same/older version & loops)
  // - While signed in: short 4s notice that an update is downloading and will restart automatically
  useEffect(() => {
    if (!keysLoaded || !candidate || !shouldAutoApply || applying || errorMsg) {
      setCountdown(null);
      return;
    }
    if (autoTriggeredRef.current === candidate.id) return;
    if (preLogin) {
      autoTriggeredRef.current = candidate.id;
      setCountdown(0);
      void handleApply(false);
      return;
    }
    setCountdown(AUTO_COUNTDOWN_SEC);
    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(interval);
          autoTriggeredRef.current = candidate.id;
          void handleApply(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [keysLoaded, candidate, shouldAutoApply, applying, errorMsg, handleApply, preLogin]);

  const handleSkipRelease = () => {
    if (!candidate) return;
    const key = getEffectiveUpdateKey(candidate);
    skipReleaseVersion(candidate.id, candidate.version);
    void markUpdateKeyInjected(candidate);
    setInjectedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setAutoCancelledId(candidate.id);
    setDismissedId(candidate.id);
    setCountdown(null);
    setSkippedTick((n) => n + 1);
  };

  const handleManualRetry = () => {
    if (!candidate) return;
    clearUpdateGuardForRelease(candidate.id);
    setErrorMsg(null);
    setLoopNotice(null);
    setProgress(null);
    void handleApply(true);
  };

  if (!keysLoaded || !candidate || !runtime) return null;
  if (isKeyAlreadyInjected && !applying) return null;
  if (isSkipped && !applying) return null;
  if (!candidate.mandatory && dismissedId === candidate.id && !applying) return null;

  const canDismiss = (!candidate.mandatory && !preLogin) || Boolean(effectiveLoopNotice);

  const PlatformIcon =
    candidate.platform === 'windows'
      ? Monitor
      : candidate.platform === 'android'
      ? Smartphone
      : Globe;
  const platformLabel =
    candidate.platform === 'windows'
      ? candidate.variant === 'portable'
        ? 'PC Portable'
        : 'PC Windows'
      : candidate.platform === 'android'
      ? 'Android APK'
      : 'Web / Sistema';

  return (
    <div
      className={
        candidate.mandatory
          ? 'fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm'
          : 'mb-4'
      }
    >
      <div
        className={`w-full rounded-2xl border bg-white p-4 shadow-xl dark:bg-slate-900 ${
          effectiveLoopNotice
            ? 'border-amber-500/50 dark:border-amber-500/50'
            : 'border-blue-500/40 dark:border-blue-500/40'
        } ${candidate.mandatory ? 'max-w-lg p-6' : ''}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${
                effectiveLoopNotice ? 'bg-amber-500' : 'bg-blue-600'
              }`}
            >
              <PlatformIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Nueva actualización disponible · v{candidate.version}
                </h3>
                <span className="rounded-md bg-blue-600/15 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                  {platformLabel}
                </span>
                {candidate.mandatory && (
                  <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    Obligatoria
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Tu equipo tiene <span className="font-mono font-semibold">v{runtime.version}</span>
                {candidate.sizeBytes > 0 ? ` · ${formatBytes(candidate.sizeBytes)}` : ''}
                {candidate.sha256 ? (
                  <span className="ml-1.5 inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    SHA-256 verificado
                  </span>
                ) : null}
              </p>
              {candidate.notes && (
                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {candidate.notes}
                </p>
              )}
              {countdown !== null && countdown > 0 && !applying && !effectiveLoopNotice && (
                <p className="mt-1.5 text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  {`Nueva actualización detectada. Descargando automáticamente en ${countdown}s; el sistema se reiniciará para aplicar los cambios.`}
                </p>
              )}
              {preLogin && applying && !errorMsg && (
                <p className="mt-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Actualizando automáticamente sin preguntar. El sistema se reiniciará al terminar...
                </p>
              )}
              {restartReady && !applying && (
                <p className="mt-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Actualización aplicada. Reinicia el sistema para completar los cambios.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canDismiss && !applying && !restartReady && (
              <button
                type="button"
                onClick={() => {
                  setAutoCancelledId(candidate.id);
                  setDismissedId(candidate.id);
                  setCountdown(null);
                }}
                className="min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {preLogin ? 'Reiniciar después' : 'Posponer actualización'}
              </button>
            )}
            {restartReady && !applying ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRestartReady(false);
                    setDismissedId(candidate.id);
                  }}
                  className="min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Reiniciar después
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reiniciar ahora</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={applying}
                onClick={() => (effectiveLoopNotice ? handleManualRetry() : void handleApply(true))}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {applying ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {applying
                    ? 'Aplicando y preparando reinicio...'
                    : effectiveLoopNotice
                    ? 'Reintentar manualmente'
                    : candidate.platform === 'web'
                    ? 'Aplicar y reiniciar'
                    : 'Aplicar actualización'}
                </span>
              </button>
            )}
            {canDismiss && !applying && (
              <button
                type="button"
                aria-label="Posponer actualización"
                onClick={() => {
                  setAutoCancelledId(candidate.id);
                  setDismissedId(candidate.id);
                  setCountdown(null);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {(applying || progress) && !errorMsg && (
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span>{progress?.message || 'Preparando actualización...'}</span>
              <span className="font-mono tabular-nums">{progress?.percent ?? 0}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-200"
                style={{ width: `${Math.max(4, Math.min(100, progress?.percent ?? 0))}%` }}
              />
            </div>
          </div>
        )}

        {effectiveLoopNotice && !applying && !errorMsg && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
            <div className="flex min-w-0 items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{effectiveLoopNotice}</span>
            </div>
            <button
              type="button"
              onClick={handleSkipRelease}
              className="shrink-0 rounded-lg border border-amber-500/40 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-50 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
            >
              Omitir esta versión
            </button>
          </div>
        )}

        {statusMsg && !errorMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSkipRelease}
                className="shrink-0 rounded-lg border border-red-500/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-slate-800"
              >
                Omitir
              </button>
              <button
                type="button"
                onClick={handleManualRetry}
                className="shrink-0 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700"
              >
                Reintentar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
