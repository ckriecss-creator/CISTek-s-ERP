import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Calculator, CalendarClock, CloudUpload, Coffee, Lock, MessageSquare, RefreshCw, ShieldCheck, Utensils, WifiOff, X } from 'lucide-react';
import { apiRequest, buildUploadUrl, getAuthToken, setAuthToken, setCompanyToken } from './lib/api';
import { getSignedInGoogleEmail, uploadCompanyBackupToCloud } from './lib/cloudBackup';
import { hasConfiguredFirestore } from './lib/firebase';
import { logoutGoogle } from './lib/googleAuth';
import {
  dispatchSystemNotification,
  ensureAndroidNotificationChannels,
  getNotificationPermissionState,
  requestMobileNotificationAuthorization,
  setScreenWakeLock,
  syncNotificationPermissionState,
} from './lib/notifications';
import {
  flushOfflineQueue,
  getOfflineQueue,
  isOfflineNetworkError,
  loadBootstrapCache,
  saveBootstrapCache,
} from './lib/offlineSync';
import {
  buildWsUrl,
  getCustomServerBaseUrl,
  isElectronApp,
  isNativeCapacitorLocalOrigin,
} from './lib/serverConnection';
import {
  isStandaloneToken,
  loadStandaloneBootstrap,
  saveStandaloneBootstrap,
  updateStandalonePrefs,
} from './lib/standaloneMode';
import {
  DEFAULT_CALENDAR_SOUND_ID,
  DEFAULT_NOTIF_DURATION_SEC,
  installAudioUnlockListener,
} from './lib/soundCatalog';
import { useOnlineStatus, usePWAInstall } from './lib/usePWAInstall';
import {
  compareVersions,
  fetchLatestUpdates,
  getClientRuntimeInfo,
  getEffectiveUpdateKey,
  loadInjectedUpdateKeys,
} from './lib/updater';
import type { LatestUpdatesResponse } from './lib/updater';
import { CalculatorModal } from './components/CalculatorModal';
import { ChatPanel } from './components/ChatPanel';
import { CyberTerminalView } from './components/CyberTerminalView';
import { DailyBootSplash } from './components/DailyBootSplash';
import { ExitMenuModal } from './components/ExitMenuModal';
import { FirstRunTailscaleModal } from './components/FirstRunTailscaleModal';
import { HelpdeskModal } from './components/HelpdeskModal';
import { LoginScreen } from './components/LoginScreen';
import { PreferencesModal } from './components/PreferencesModal';
import { SidebarNav } from './components/SidebarNav';
import { UpdateBanner } from './components/UpdateBanner';
import { UserDirectoryProvider } from './components/UserAvatar';
import { AccountingModule } from './modules/AccountingModule';
import { AdminModule } from './modules/AdminModule';
import { CalendarModule } from './modules/CalendarModule';
import { CyberModule } from './modules/CyberModule';
import { DashboardModule } from './modules/DashboardModule';
import { ExtraAreaModule } from './modules/ExtraAreaModule';
import { FilesModule } from './modules/FilesModule';
import { GimnasioModule } from './modules/GimnasioModule';
import { PosModule } from './modules/PosModule';
import { RestaurantModule } from './modules/RestaurantModule';
import { UpdatesModule } from './modules/UpdatesModule';
import { UserPanelModule } from './modules/UserPanelModule';
import {
  DEFAULT_GLOBAL_UI,
  applyThemeToDocument,
  applyTypographyToDocument,
  getSystemPrefersDark,
  resolveEffectiveColorTheme,
  resolveEffectiveSeasonalTheme,
  resolveEffectiveThemeMode,
} from './lib/themes';
import type {
  AlertItem,
  BootstrapData,
  CalendarEvent,
  ChatMessage,
  CyberStatePayload,
  DeliveryRouteRecord,
  GlobalUiConfig,
  ModuleKey,
  PosSettingsConfig,
  PostItNote,
  PublicCompany,
  PublicUser,
  UserPreferences,
} from './types/erp';

interface ToastItem {
  id: string;
  title: string;
  message: string;
  kind?: 'alert' | 'calendar' | 'chat' | 'restaurant' | 'info';
  durationSec?: number;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [state, setState] = useState<BootstrapData | null>(null);
  const [loadingBoot, setLoadingBoot] = useState(false);

  const [activeModule, setActiveModule] = useState<ModuleKey>('inicio');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Global Overlays
  const [chatOpen, setChatOpen] = useState(false);
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [incomingChatMsgs, setIncomingChatMsgs] = useState<ChatMessage[]>([]);
  const [incomingTyping, setIncomingTyping] = useState<{
    emisor: string;
    destino: string;
    typing: boolean;
    ts: number;
  } | null>(null);
  const [incomingReadReceipt, setIncomingReadReceipt] = useState<{
    conversacion: string;
    lector: string;
    ts: number;
  } | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [previewPrefs, setPreviewPrefs] = useState<UserPreferences | null>(null);
  const [helpdeskOpen, setHelpdeskOpen] = useState(false);
  const [breakModalOpen, setBreakModalOpen] = useState(false);
  const [breakReason, setBreakReason] = useState('Salida a Comer');
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [kioskLocked, setKioskLocked] = useState(false);
  const [kioskUnlockOpen, setKioskUnlockOpen] = useState(false);
  const [kioskAdminUser, setKioskAdminUser] = useState('');
  const [kioskAdminPass, setKioskAdminPass] = useState('');
  const [kioskUnlockBusy, setKioskUnlockBusy] = useState(false);
  const [kioskUnlockError, setKioskUnlockError] = useState('');
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
  });
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [serverReachable, setServerReachable] = useState(true);
  const [latestUpdates, setLatestUpdates] = useState<LatestUpdatesResponse | null>(null);
  const [canManageUpdates, setCanManageUpdates] = useState(false);
  const [cyberState, setCyberState] = useState<CyberStatePayload | null>(null);
  const [livePosSettings, setLivePosSettings] = useState<PosSettingsConfig | null>(null);
  const [liveRoutes, setLiveRoutes] = useState<DeliveryRouteRecord[] | null>(null);
  const [chatReloadSignal, setChatReloadSignal] = useState<{ conv: string; ts: number } | null>(null);
  const [posProductHistorySignal, setPosProductHistorySignal] = useState(0);
  const [showDailySplash, setShowDailySplash] = useState(false);
  const dailySplashCheckedRef = useRef<string>('');

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const currentUserNameRef = useRef<string | undefined>(undefined);
  const stateRef = useRef<BootstrapData | null>(null);
  const lastCompanyIdRef = useRef<string | null>(null);
  const prevOnlineRef = useRef<boolean>(isOnline);
  const aiNoticeShownRef = useRef<boolean>(false);

  useEffect(() => {
    installAudioUnlockListener();
    void syncNotificationPermissionState().then((perm) => setNotifPermission(perm));
  }, []);

  const notify = useCallback(
    (
      title: string,
      message: string,
      kind: ToastItem['kind'] = 'info',
      explicitDurationSec?: number
    ) => {
      const id = `${Date.now()}_${Math.random()}`;
      const rawDur =
        explicitDurationSec ??
        stateRef.current?.me?.prefs?.notif_duration ??
        stateRef.current?.sys?.default_notif_duration ??
        DEFAULT_NOTIF_DURATION_SEC;
      const durationSec = Number.isFinite(Number(rawDur)) ? Number(rawDur) : DEFAULT_NOTIF_DURATION_SEC;

      setToasts((prev) => [...prev.slice(-4), { id, title, message, kind, durationSec }]);
      if (durationSec > 0) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, durationSec * 1000);
      }
    },
    []
  );

  // Apply automatic / light / dark + 10 themes + per-user custom theme + Mexico holiday themes
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => getSystemPrefersDark());
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (ev: MediaQueryListEvent) => setSystemPrefersDark(ev.matches);
    setSystemPrefersDark(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.cistekDesktop?.getKioskState) {
      void window.cistekDesktop
        .getKioskState()
        .then((res) => {
          if (res && typeof res.locked === 'boolean') setKioskLocked(res.locked);
        })
        .catch(() => {});
    } else {
      try {
        setKioskLocked(localStorage.getItem('cistek_kiosk_locked') === '1');
      } catch {
        // Ignore storage error
      }
    }
  }, []);

  const effectivePrefs = previewPrefs || state?.me?.prefs || {};
  const themeModePref: 'dark' | 'light' | 'auto' = effectivePrefs.tema || 'auto';
  const currentTheme = resolveEffectiveThemeMode(themeModePref, systemPrefersDark);
  useEffect(() => {
    stateRef.current = state;
    currentUserNameRef.current = state?.me?.nombre;
    if (state?.company?.id) {
      lastCompanyIdRef.current = state.company.id;
      saveBootstrapCache(state.company.id, state);
      setPendingOfflineCount(getOfflineQueue(state.company.id).length);
    }
  }, [state]);

  const effectiveGlobalUi: GlobalUiConfig = state?.globalUi || DEFAULT_GLOBAL_UI;
  const effectiveColorTheme = useMemo(
    () => resolveEffectiveColorTheme(effectivePrefs.color_theme, effectiveGlobalUi),
    [effectivePrefs.color_theme, effectiveGlobalUi]
  );
  const effectiveSeasonalTheme = useMemo(
    () => resolveEffectiveSeasonalTheme(effectiveGlobalUi, new Date(), effectivePrefs.fondo_temporada),
    [effectiveGlobalUi, effectivePrefs.fondo_temporada]
  );

  useEffect(() => {
    applyThemeToDocument(currentTheme, effectiveColorTheme, effectiveSeasonalTheme, {
      customTheme: effectivePrefs.custom_theme,
      forceGlobalColor: Boolean(effectiveGlobalUi.forceGlobalColorTheme && effectiveGlobalUi.globalColorTheme),
      useSeasonalColors: Boolean(effectivePrefs.usar_colores_festivos),
      seasonalMode: effectivePrefs.fondo_temporada && effectivePrefs.fondo_temporada !== 'auto'
        ? effectivePrefs.fondo_temporada
        : effectiveGlobalUi.seasonalMode,
      seasonalIntensity: effectivePrefs.fondo_intensidad || 'vivido',
      modePref: themeModePref,
    });
  }, [
    currentTheme,
    themeModePref,
    effectiveColorTheme,
    effectiveSeasonalTheme,
    effectivePrefs.custom_theme,
    effectivePrefs.usar_colores_festivos,
    effectivePrefs.fondo_temporada,
    effectivePrefs.fondo_intensidad,
    effectiveGlobalUi.forceGlobalColorTheme,
    effectiveGlobalUi.globalColorTheme,
    effectiveGlobalUi.seasonalMode,
  ]);

  useEffect(() => {
    applyTypographyToDocument(effectivePrefs.font, effectivePrefs.font_scale);
  }, [effectivePrefs.font, effectivePrefs.font_scale]);

  // Windows-style daily welcome splash — ONLY on the user's first login of the day
  useEffect(() => {
    if (!state?.company?.id || !state?.me?.nombre) return;
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const userKey = (state.me.id || state.me.nombre).trim().toLowerCase();
    const checkId = `${state.company.id}:${userKey}:${todayKey}`;
    if (dailySplashCheckedRef.current === checkId) return;
    dailySplashCheckedRef.current = checkId;

    const storageKey = `cistek_daily_boot_${state.company.id}_${userKey}`;
    let alreadyShownToday = false;
    try {
      alreadyShownToday = localStorage.getItem(storageKey) === todayKey;
    } catch {
      alreadyShownToday = false;
    }
    const hadPriorServerLogin = Boolean(state.priorSessionToday);
    if (!alreadyShownToday && !hadPriorServerLogin) {
      setShowDailySplash(true);
    }
    try {
      localStorage.setItem(storageKey, todayKey);
    } catch {
      // Ignore storage errors
    }
  }, [state?.company?.id, state?.me?.id, state?.me?.nombre, state?.priorSessionToday]);

  // Guard active module against company rented activity or user permissions
  useEffect(() => {
    if (!state) return;
    const isAdmin = state.me.role === 'admin' || state.me.role === 'creador';
    const cMods = state.company.modulos;
    const uMods = state.me.modulos;
    if (
      activeModule === 'punto_venta' &&
      (!cMods.punto_venta || (!isAdmin && !uMods.punto_venta && !uMods.ventas && !uMods.inventario_compras))
    ) {
      setActiveModule('inicio');
    } else if (
      activeModule === 'restaurante' &&
      (!cMods.restaurante ||
        (!isAdmin &&
          !uMods.restaurante &&
          !uMods.restaurante_meseros &&
          !uMods.restaurante_cocina &&
          !uMods.restaurante_caja))
    ) {
      setActiveModule('inicio');
    } else if (
      activeModule === 'gimnasio' &&
      ((state.company.id !== 'master' && !cMods.gimnasio && !state.company.renta?.gimnasio?.activa) ||
        (!isAdmin && !uMods.gimnasio && !uMods.gimnasio_coach && !uMods.gimnasio_cliente))
    ) {
      setActiveModule('inicio');
    } else if (activeModule === 'actualizaciones' && !canManageUpdates) {
      setActiveModule('inicio');
    }
  }, [state, activeModule, canManageUpdates]);

  const refreshLatestUpdates = useCallback(async () => {
    if (isNativeCapacitorLocalOrigin() || (token && isStandaloneToken(token))) return;
    try {
      const info = await fetchLatestUpdates();
      setLatestUpdates(info);
      setCanManageUpdates(Boolean(info.canManage));
    } catch {
      // Ignore transient network errors when checking updates
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setCanManageUpdates(false);
    }
    void refreshLatestUpdates();
  }, [token, refreshLatestUpdates]);

  useEffect(() => {
    const mins = latestUpdates?.settings?.autoCheckIntervalMinutes ?? 10;
    const intervalMs = Math.max(60_000, Math.min(24 * 60 * 60_000, mins * 60_000));
    const timer = window.setInterval(() => {
      if (navigator.onLine) void refreshLatestUpdates();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [latestUpdates?.settings?.autoCheckIntervalMinutes, refreshLatestUpdates]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ companyId: string; count: number }>).detail;
      if (detail && (!lastCompanyIdRef.current || detail.companyId === lastCompanyIdRef.current)) {
        setPendingOfflineCount(detail.count);
      }
    };
    window.addEventListener('cistek:offline-queue-changed', handler);
    return () => window.removeEventListener('cistek:offline-queue-changed', handler);
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoadingBoot(true);
    if (isStandaloneToken(getAuthToken())) {
      const localBoot = loadStandaloneBootstrap();
      if (localBoot) {
        lastCompanyIdRef.current = localBoot.company.id;
        setServerReachable(false);
        setPendingOfflineCount(getOfflineQueue(localBoot.company.id).length);
        setState(localBoot);
        void ensureAndroidNotificationChannels();
        setLoadingBoot(false);
        return;
      }
    }
    try {
      const boot = await apiRequest<BootstrapData>('/api/bootstrap');
      setServerReachable(true);
      saveBootstrapCache(boot.company.id, boot);
      lastCompanyIdRef.current = boot.company.id;
      setPendingOfflineCount(getOfflineQueue(boot.company.id).length);
      setState(boot);
      const isPureGymMember =
        Boolean(boot.company.modulos?.gimnasio || boot.company.renta?.gimnasio?.activa) &&
        boot.me.role !== 'admin' &&
        boot.me.role !== 'creador' &&
        Boolean(boot.me.modulos?.gimnasio_cliente) &&
        !boot.me.modulos?.gimnasio_coach;
      if (isPureGymMember) {
        setActiveModule((curr) => (curr === 'inicio' ? 'gimnasio' : curr));
      }
      void ensureAndroidNotificationChannels();
    } catch (err) {
      let cached: BootstrapData | null = null;
      if (isOfflineNetworkError(err)) {
        setServerReachable(false);
        const rememberedRaw = (() => {
          try {
            return localStorage.getItem('cistek_remembered_company');
          } catch {
            return null;
          }
        })();
        const rememberedId = rememberedRaw
          ? (JSON.parse(rememberedRaw) as { id?: string })?.id || null
          : null;
        const candidateId = lastCompanyIdRef.current || rememberedId;
        if (candidateId) {
          cached = loadBootstrapCache(candidateId);
        }
      }

      if (cached) {
        setState(cached);
        setPendingOfflineCount(getOfflineQueue(cached.company.id).length);
        notify('Modo Offline Activo', 'Cargando copia local para seguir trabajando sin internet.');
      } else {
        notify('Error de sesión', (err as Error).message);
        setAuthToken(null);
        setToken(null);
        setState(null);
      }
    } finally {
      setLoadingBoot(false);
    }
  }, [notify]);

  const syncPendingOperations = useCallback(async () => {
    const companyId = lastCompanyIdRef.current;
    if (!companyId || !navigator.onLine || syncingOffline) return;
    const queue = getOfflineQueue(companyId);
    if (queue.length === 0) return;

    setSyncingOffline(true);
    try {
      const { syncedCount, remainingCount } = await flushOfflineQueue(companyId);
      setPendingOfflineCount(remainingCount);
      if (syncedCount > 0) {
        await loadBootstrap();
        notify(
          'Sincronización Completa',
          `Se sincronizaron ${syncedCount} movimiento(s) con el servidor y la nube de Google.`
        );
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [loadBootstrap, notify, syncingOffline]);

  useEffect(() => {
    if (token) {
      loadBootstrap();
    }
  }, [token, loadBootstrap]);

  useEffect(() => {
    const becameOnline = !prevOnlineRef.current && isOnline;
    prevOnlineRef.current = isOnline;
    if (token && isOnline && (becameOnline || (serverReachable && pendingOfflineCount > 0)) && state?.company?.id) {
      void syncPendingOperations();
    }
  }, [isOnline, serverReachable, token, state?.company?.id, pendingOfflineCount, syncPendingOperations]);

  // Electron local server: upload backup to Google before quitting
  useEffect(() => {
    const desktop = window.cistekDesktop;
    if (!desktop?.onBeforeQuitBackup || !desktop?.notifyBeforeQuitDone) return;
    const unsubscribe = desktop.onBeforeQuitBackup(async () => {
      try {
        const curr = stateRef.current;
        const canBackup =
          curr &&
          (curr.me.role === 'admin' || curr.me.role === 'creador') &&
          hasConfiguredFirestore &&
          navigator.onLine &&
          !getCustomServerBaseUrl() &&
          Boolean(getSignedInGoogleEmail());
        if (canBackup && curr) {
          await Promise.race([
            uploadCompanyBackupToCloud(curr.company, curr.me.nombre).catch(() => null),
            new Promise((resolve) => window.setTimeout(resolve, 5000)),
          ]);
        }
      } finally {
        desktop.notifyBeforeQuitDone?.();
      }
    });
    return unsubscribe;
  }, []);

  // Electron local server: periodic automatic cloud backup every 10 minutes
  const backupCompanyId = state?.company?.id;
  const backupRole = state?.me?.role;
  const backupUser = state?.me?.nombre;
  useEffect(() => {
    if (
      !token ||
      !backupCompanyId ||
      !isElectronApp() ||
      !hasConfiguredFirestore ||
      Boolean(getCustomServerBaseUrl()) ||
      (backupRole !== 'admin' && backupRole !== 'creador')
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const curr = stateRef.current;
      if (!curr || !navigator.onLine || !getSignedInGoogleEmail()) return;
      void uploadCompanyBackupToCloud(curr.company, backupUser || curr.me.nombre).catch(() => {
        // Silent retry on next interval
      });
    }, 10 * 60_000);
    return () => window.clearInterval(timer);
  }, [token, backupCompanyId, backupRole, backupUser]);

  // Client-side Calendar Alarm Backup Watcher (handles local/offline reminders seamlessly)
  useEffect(() => {
    if (!token) return;
    const checkLocalCalendar = () => {
      const curr = stateRef.current;
      if (!curr) return;
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd} ${hh}:${min}`;
      const myName = curr.me.nombre.toLowerCase();

      for (const ev of curr.tareasCal || []) {
        if (ev.completada || !ev.fecha_hora || ev.fecha_hora.slice(0, 16) !== key) continue;
        const assigned = (ev.usuarios_asignados || ['GENERAL']).map((u) => u.toLowerCase());
        const relevant =
          assigned.includes('general') ||
          assigned.includes(myName) ||
          ev.creado_por.toLowerCase() === myName;
        if (!relevant) continue;

        const dedupKey = `cistek_cal_fired_${ev.id}_${key}`;
        try {
          if (localStorage.getItem(dedupKey)) continue;
          localStorage.setItem(dedupKey, '1');
        } catch {
          // Proceed anyway
        }

        notify(`Calendario · ${ev.creado_por}`, ev.descripcion, 'calendar');
        void dispatchSystemNotification({
          title: `Calendario · ${ev.creado_por}`,
          body: ev.descripcion,
          priority: 'calendario',
          soundId: ev.sonido || DEFAULT_CALENDAR_SOUND_ID,
          prefs: curr.me.prefs,
          channel: 'calendario',
          tag: `cal-${ev.id}`,
        });
      }
    };

    const timer = window.setInterval(checkLocalCalendar, 15_000);
    return () => window.clearInterval(timer);
  }, [token, notify]);

  // WebSocket Real-Time Engine
  useEffect(() => {
    if (!token) return;
    let unmounted = false;

    const connect = () => {
      if (unmounted || isNativeCapacitorLocalOrigin() || isStandaloneToken(token)) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(buildWsUrl(token));
      } catch {
        if (!unmounted) {
          reconnectTimerRef.current = window.setTimeout(connect, 5000);
        }
        return;
      }
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const { event, payload } = JSON.parse(ev.data) as { event: string; payload: unknown };
          setState((prev) => {
            if (!prev) return prev;
            switch (event) {
              case 'actualizar_alertas':
                return { ...prev, alertas: payload as BootstrapData['alertas'] };
              case 'actualizar_botones':
                return { ...prev, botones: payload as BootstrapData['botones'] };
              case 'actualizar_notas':
                return { ...prev, me: { ...prev.me, notas: payload as PostItNote[] } };
              case 'prefs_actualizadas':
                return { ...prev, me: { ...prev.me, prefs: payload as UserPreferences } };
              case 'usuario_actualizado': {
                const updatedUser = payload as PublicUser;
                const matchesMe =
                  (updatedUser.id && prev.me.id && updatedUser.id === prev.me.id) ||
                  updatedUser.nombre.trim().toLowerCase() === prev.me.nombre.trim().toLowerCase();
                const nextUsuarios = prev.usuarios.map((u) => {
                  const match =
                    (updatedUser.id && u.id && updatedUser.id === u.id) ||
                    u.nombre.trim().toLowerCase() === updatedUser.nombre.trim().toLowerCase();
                  return match
                    ? { ...u, id: updatedUser.id ?? u.id, foto: updatedUser.foto || '', role: updatedUser.role, correo: updatedUser.correo }
                    : u;
                });
                return {
                  ...prev,
                  me: matchesMe ? updatedUser : prev.me,
                  usuarios: nextUsuarios,
                };
              }
              case 'compania_actualizada': {
                const partial = payload as Partial<PublicCompany>;
                return { ...prev, company: { ...prev.company, ...partial } };
              }
              case 'personal_online':
                return { ...prev, onlineUsers: payload as string[] };
              case 'actualizar_breaks_global':
                return { ...prev, breaks: payload as BootstrapData['breaks'] };
              case 'actualizar_calendario':
                return { ...prev, tareasCal: payload as BootstrapData['tareasCal'] };
              case 'actualizar_almacen_global':
                return { ...prev, almacen: payload as BootstrapData['almacen'] };
              case 'actualizar_inventario':
                return { ...prev, inventario: payload as BootstrapData['inventario'] };
              case 'actualizar_clientes':
                return { ...prev, clientes: payload as BootstrapData['clientes'] };
              case 'actualizar_proveedores':
                return { ...prev, proveedores: payload as BootstrapData['proveedores'] };
              case 'actualizar_ventas':
                return { ...prev, ventas: payload as BootstrapData['ventas'] };
              case 'actualizar_caja':
                return { ...prev, caja: payload as BootstrapData['caja'] };
              case 'actualizar_cuentas_clientes':
                return { ...prev, cuentasClientes: payload as BootstrapData['cuentasClientes'] };
              case 'actualizar_cotizaciones':
                return { ...prev, cotizaciones: payload as BootstrapData['cotizaciones'] };
              case 'actualizar_compras':
                return { ...prev, compras: payload as BootstrapData['compras'] };
              case 'actualizar_mesas_restaurante':
                return { ...prev, mesasRestaurante: payload as BootstrapData['mesasRestaurante'] };
              case 'actualizar_pedidos_restaurante':
                return { ...prev, pedidosRestaurante: payload as BootstrapData['pedidosRestaurante'] };
              case 'actualizar_menu_dia':
                return { ...prev, menuDia: payload as BootstrapData['menuDia'] };
              case 'actualizar_menu_restaurante':
                return {
                  ...prev,
                  menuRestaurante: payload as BootstrapData['menuRestaurante'],
                };
              case 'actualizar_contabilidad':
                return { ...prev, contabilidad: payload as BootstrapData['contabilidad'] };
              case 'actualizar_cuentas_emp':
                return { ...prev, cuentasEmp: payload as BootstrapData['cuentasEmp'] };
              case 'actualizar_auditoria':
                return { ...prev, auditoria: payload as BootstrapData['auditoria'] };
              case 'actualizar_sesiones_log':
                return { ...prev, sesionesLog: payload as BootstrapData['sesionesLog'] };
              case 'actualizar_cyber':
                setCyberState(payload as CyberStatePayload);
                return prev;
              case 'actualizar_pos_settings':
                setLivePosSettings(payload as PosSettingsConfig);
                return prev;
              case 'actualizar_rutas':
                setLiveRoutes(Array.isArray(payload) ? (payload as DeliveryRouteRecord[]) : []);
                return prev;
              case 'fuerza_recarga_chat': {
                const info = (payload || {}) as { conversacion?: string };
                const conv = info.conversacion || 'GENERAL';
                setChatReloadSignal({ conv, ts: Date.now() });
                return {
                  ...prev,
                  chatSidebar: prev.chatSidebar.filter((m) =>
                    conv === 'GENERAL' ? m.destino !== 'GENERAL' : true
                  ),
                };
              }
              case 'actualizar_pos_productos_historial':
                setPosProductHistorySignal((n) => n + 1);
                return prev;
              case 'usuarios_chat_actualizados':
                return { ...prev, usuarios: payload as BootstrapData['usuarios'] };
              case 'sys_actualizado':
                return { ...prev, sys: payload as BootstrapData['sys'] };
              case 'actualizar_helpdesk':
                return { ...prev, helpdesk: payload as BootstrapData['helpdesk'] };
              case 'actualizar_gym': {
                const g = payload as {
                  members?: BootstrapData['gymMembers'];
                  promos?: BootstrapData['gymPromos'];
                  routines?: BootstrapData['gymRoutines'];
                  visits?: BootstrapData['gymVisits'];
                };
                return {
                  ...prev,
                  gymMembers: g.members ?? prev.gymMembers,
                  gymPromos: g.promos ?? prev.gymPromos,
                  gymRoutines: g.routines ?? prev.gymRoutines,
                  gymVisits: g.visits ?? prev.gymVisits,
                };
              }
              case 'recibir_mensaje_chat': {
                const msg = payload as ChatMessage;
                setIncomingChatMsgs((curr) => [...curr.slice(-40), msg]);
                const myName = prev.me.nombre;
                const isRelevant =
                  msg.destino === 'GENERAL' || msg.destino === myName || msg.emisor === myName;
                if (!isRelevant) return prev;
                const convo =
                  msg.destino === 'GENERAL'
                    ? 'GENERAL'
                    : msg.emisor === myName
                    ? msg.destino
                    : msg.emisor;
                const nextSidebar = [
                  ...prev.chatSidebar.filter((m) => {
                    const mc =
                      m.destino === 'GENERAL'
                        ? 'GENERAL'
                        : m.emisor === myName
                        ? m.destino
                        : m.emisor;
                    return mc !== convo;
                  }),
                  msg,
                ];
                const nextUnread = { ...prev.noLeidos };
                if (msg.emisor !== myName) {
                  nextUnread[convo] = (nextUnread[convo] || 0) + 1;
                }
                return { ...prev, chatSidebar: nextSidebar, noLeidos: nextUnread };
              }
              case 'chat_mensaje_actualizado': {
                const updated = payload as ChatMessage;
                return {
                  ...prev,
                  chatSidebar: prev.chatSidebar.map((m) => (m.id === updated.id ? updated : m)),
                };
              }
              case 'global_ui_updated':
                return { ...prev, globalUi: payload as GlobalUiConfig };
              default:
                return prev;
            }
          });

          const currPrefs = stateRef.current?.me?.prefs;
          const myName = currentUserNameRef.current;

          if (event === 'chat_mensaje_actualizado') {
            const updated = payload as ChatMessage;
            setIncomingChatMsgs((curr) => [...curr.slice(-40), updated]);
          } else if (event === 'chat_escribiendo') {
            const info = payload as { emisor: string; destino: string; typing: boolean };
            if (info?.emisor && info.emisor !== myName) {
              setIncomingTyping({ ...info, ts: Date.now() });
            }
          } else if (event === 'chat_leido') {
            const info = payload as { conversacion: string; lector: string };
            if (info?.conversacion) {
              setIncomingReadReceipt({ ...info, ts: Date.now() });
            }
          } else if (event === 'global_ui_updated') {
            notify(
              'Apariencia Global Actualizada',
              'El creador actualizó el dashboard o tema para todas las empresas.',
              'info'
            );
          } else if (event === 'chat_ia_creado') {
            const info = payload as { summary?: string; kind?: ToastItem['kind'] };
            if (info?.summary) {
              notify('Planificación IA', info.summary, info.kind || 'info');
            }
          } else if (event === 'chat_ia_aviso') {
            const info = payload as { message?: string };
            if (info?.message && !aiNoticeShownRef.current) {
              aiNoticeShownRef.current = true;
              notify('Chat IA', info.message, 'info');
            }
          } else if (event === 'backup_restaurado') {
            notify('Respaldo Restaurado', 'Los datos de la empresa se actualizaron desde un respaldo.', 'info');
            void loadBootstrap();
          } else if (event === 'recibir_alerta_sonido') {
            const al = payload as AlertItem;
            const destLower = (al.destinatarios || []).map((d) => d.toLowerCase());
            const isForMe =
              !myName ||
              destLower.includes('general') ||
              destLower.includes(myName.toLowerCase()) ||
              al.emisor.toLowerCase() === myName.toLowerCase();
            if (isForMe) {
              notify(`Alerta (${al.prioridad}) · ${al.emisor}`, al.asunto, 'alert');
              void dispatchSystemNotification({
                title: `Alerta (${al.prioridad}) · ${al.emisor}`,
                body: al.asunto,
                priority: al.prioridad,
                soundId: al.sonido,
                prefs: currPrefs,
                channel: 'alertas',
                tag: `alerta-${al.id}`,
              });
            }
          } else if (event === 'recibir_alerta_calendario') {
            const cal = payload as CalendarEvent;
            const assigned = (cal.usuarios_asignados || ['GENERAL']).map((u) => u.toLowerCase());
            const isForMe =
              !myName ||
              assigned.includes('general') ||
              assigned.includes(myName.toLowerCase()) ||
              cal.creado_por.toLowerCase() === myName.toLowerCase();
            if (isForMe) {
              const dedupKey = `cistek_cal_fired_${cal.id}_${cal.fecha_hora.slice(0, 16)}`;
              try {
                if (localStorage.getItem(dedupKey)) return;
                localStorage.setItem(dedupKey, '1');
              } catch {
                // Ignore storage issue
              }
              notify(`Calendario · ${cal.creado_por}`, cal.descripcion, 'calendar');
              void dispatchSystemNotification({
                title: `Calendario · ${cal.creado_por}`,
                body: cal.descripcion,
                priority: 'calendario',
                soundId: cal.sonido || DEFAULT_CALENDAR_SOUND_ID,
                prefs: currPrefs,
                channel: 'calendario',
                tag: `cal-${cal.id}`,
              });
            }
          } else if (event === 'recibir_alerta_restaurante') {
            const info = payload as { titulo?: string; mensaje?: string };
            const title = info.titulo || 'Cocina / Restaurante';
            const body = info.mensaje || 'Actualización de comanda en restaurante.';
            notify(title, body, 'restaurant');
            void dispatchSystemNotification({
              title,
              body,
              priority: 'Alta',
              soundId: 'campana_cocina',
              prefs: currPrefs,
              channel: 'alertas',
              tag: `rest-${Date.now()}`,
            });
          } else if (event === 'recibir_mensaje_chat') {
            const msg = payload as ChatMessage;
            const isRelevant =
              Boolean(myName) &&
              msg.emisor !== myName &&
              (msg.destino === 'GENERAL' || msg.destino === myName);
            if (isRelevant) {
              const preview = msg.tipo === 'audio' || msg.mensaje.includes('<audio') ? 'Nota de voz' : msg.mensaje;
              const title =
                msg.destino === 'GENERAL'
                  ? `Chat General · ${msg.emisor}`
                  : `Mensaje de ${msg.emisor}`;
              notify(title, preview, 'chat');
              void dispatchSystemNotification({
                title,
                body: preview,
                priority: 'chat',
                prefs: currPrefs,
                channel: 'chat',
                tag: `chat-${msg.emisor}`,
              });
            }
          } else if (event === 'sistema_actualizacion_disponible') {
            const upd = payload as LatestUpdatesResponse;
            if (upd && upd.latest) {
              setLatestUpdates((prev) => ({
                ...upd,
                canManage: prev?.canManage ?? upd.canManage,
              }));
              if (upd.triggeredRelease) {
                const rel = upd.triggeredRelease;
                void Promise.all([getClientRuntimeInfo(), loadInjectedUpdateKeys()]).then(
                  ([rt, keys]) => {
                    const key = getEffectiveUpdateKey(rel);
                    if (keys.has(key)) return;
                    const samePlatform = rel.platform === rt.platform;
                    if (!samePlatform) return;
                    const cmp = compareVersions(rel.version, rt.version);
                    const codeHigher =
                      rel.platform === 'android' && rel.versionCode > rt.versionCode;
                    const isNewer = cmp > 0 || (cmp === 0 && codeHigher);
                    if (!isNewer) return;
                    notify(
                      `Actualización v${rel.version} disponible`,
                      'Se descargará automáticamente y el sistema se reiniciará para aplicar los cambios.',
                      'info'
                    );
                  }
                );
              }
            }
          }
        } catch {
          // Ignore malformed ws frames
        }
      };

      ws.onopen = () => {
        setServerReachable(true);
        const companyId = lastCompanyIdRef.current;
        if (companyId && getOfflineQueue(companyId).length > 0 && navigator.onLine) {
          void syncPendingOperations();
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
          setServerReachable(false);
          reconnectTimerRef.current = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [token, notify, syncPendingOperations, loadBootstrap]);

  const handleAuthenticated = (newToken: string, comp: PublicCompany, _user: PublicUser) => {
    lastCompanyIdRef.current = comp.id;
    setAuthToken(newToken);
    setToken(newToken);
  };

  const handleUserOnlyLogout = () => {
    void apiRequest('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ motivo: 'Cierre de sesión de usuario' }),
    }).catch(() => {});
    wsRef.current?.close();
    setAuthToken(null);
    setToken(null);
    setState(null);
    setLivePosSettings(null);
    setLiveRoutes(null);
    setChatReloadSignal(null);
    setActiveModule('inicio');
  };

  const handleLogout = () => {
    void apiRequest('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ motivo: 'Cierre de sesión y empresa' }),
    }).catch(() => {});
    wsRef.current?.close();
    void logoutGoogle();
    try {
      localStorage.removeItem('cistek_remembered_company');
      sessionStorage.setItem('cistek_require_user_select', '1');
      localStorage.setItem('cistek_require_user_select', '1');
    } catch {
      // Ignore storage error
    }
    setAuthToken(null);
    setCompanyToken(null);
    setToken(null);
    setState(null);
    setCyberState(null);
    setLivePosSettings(null);
    setLiveRoutes(null);
    setChatReloadSignal(null);
    setActiveModule('inicio');
  };

  const handleToggleKioskLock = async () => {
    if (kioskLocked) {
      setKioskAdminUser('');
      setKioskAdminPass('');
      setKioskUnlockError('');
      setKioskUnlockOpen(true);
      return;
    }
    try {
      if (window.cistekDesktop?.setKioskLock) {
        const res = await window.cistekDesktop.setKioskLock(true);
        setKioskLocked(Boolean(res?.locked));
      } else {
        setKioskLocked(true);
        try {
          localStorage.setItem('cistek_kiosk_locked', '1');
        } catch {
          // Ignore
        }
        const docEl = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen().catch(() => {});
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          await docEl.webkitRequestFullscreen();
        }
      }
      notify(
        'Modo Kiosco Activado',
        'Pantalla bloqueada. Para salir o cambiar de ventana se requerirá clave de Administrador.'
      );
    } catch (err) {
      notify('Kiosco', (err as Error).message || 'No se pudo activar el bloqueo.');
    }
  };

  const handleUnlockKioskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kioskAdminUser.trim() || !kioskAdminPass.trim()) {
      setKioskUnlockError('Ingresa usuario/correo y contraseña de un Administrador.');
      return;
    }
    setKioskUnlockBusy(true);
    setKioskUnlockError('');
    try {
      const res = await apiRequest<{ ok: boolean; autorizadoPor: string }>(
        '/api/auth/verify-admin',
        {
          method: 'POST',
          body: JSON.stringify({
            usuario: kioskAdminUser.trim(),
            password: kioskAdminPass,
            accion: 'Desbloquear Modo Kiosco',
          }),
        }
      );
      if (window.cistekDesktop?.setKioskLock) {
        await window.cistekDesktop.setKioskLock(false);
      } else {
        try {
          localStorage.removeItem('cistek_kiosk_locked');
        } catch {
          // Ignore
        }
        const doc = document as Document & {
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      }
      setKioskLocked(false);
      setKioskUnlockOpen(false);
      setKioskAdminUser('');
      setKioskAdminPass('');
      notify('Kiosco Desbloqueado', `Autorizó: ${res.autorizadoPor}`);
    } catch (err) {
      setKioskUnlockError((err as Error).message || 'Credenciales inválidas.');
    } finally {
      setKioskUnlockBusy(false);
    }
  };

  const unreadTotal = useMemo(() => {
    if (!state) return 0;
    return Object.values(state.noLeidos || {}).reduce((s, n) => s + Number(n || 0), 0);
  }, [state]);

  const cyberLaunchParams = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search);
    const stationToken = sp.get('cyber_station')?.trim();
    const compId = sp.get('company')?.trim();
    if (stationToken && compId) {
      return { companyId: compId, stationToken, serverUrl: sp.get('server')?.trim() || undefined };
    }
    return null;
  }, []);

  if (cyberLaunchParams) {
    return (
      <CyberTerminalView
        companyId={cyberLaunchParams.companyId}
        stationToken={cyberLaunchParams.stationToken}
        serverBaseUrl={cyberLaunchParams.serverUrl}
      />
    );
  }

  if (!token) {
    return (
      <>
        {latestUpdates && (
          <div className="fixed left-3 right-3 top-3 z-50 mx-auto max-w-2xl">
            <UpdateBanner latestData={latestUpdates} onRefreshCheck={refreshLatestUpdates} preLogin />
          </div>
        )}
        <LoginScreen onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  if (loadingBoot || !state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">
        <div className="text-sm font-medium">Sincronizando módulos de tu empresa...</div>
      </div>
    );
  }

  const { company, me, sys } = state;
  const layoutMode = me.prefs?.layout || 'layout-left';
  const myBreak = state.breaks[me.nombre];

  const activeDashLayout = effectiveGlobalUi.dashboardLayout || 'clasico';
  const isTopMenuDash = activeDashLayout === 'ejecutivo' || activeDashLayout === 'compacto';
  const isChatDocked = Boolean(me.prefs?.chat_docked);
  const desktopLayoutClass = isTopMenuDash
    ? 'lg:flex-col'
    : layoutMode === 'layout-right'
    ? 'lg:flex-row-reverse'
    : layoutMode === 'layout-bottom'
    ? 'lg:flex-col-reverse'
    : 'lg:flex-row';

  const handleSavePrefs = async (newPrefs: UserPreferences) => {
    if (isStandaloneToken(token)) {
      const savedLocal = updateStandalonePrefs(newPrefs);
      setPreviewPrefs(null);
      setState((prev) => {
        if (!prev) return prev;
        const next = { ...prev, me: { ...prev.me, prefs: savedLocal } };
        saveStandaloneBootstrap(next);
        return next;
      });
      notify('Preferencias Guardadas', 'Tu tema y configuración quedaron guardados en este Android.');
      return;
    }
    const saved = await apiRequest<UserPreferences>('/api/preferences', {
      method: 'POST',
      body: JSON.stringify(newPrefs),
    });
    setPreviewPrefs(null);
    setState((prev) => (prev ? { ...prev, me: { ...prev.me, prefs: saved } } : prev));
    notify('Preferencias Guardadas', 'Tu tema y configuración quedaron guardados para todas tus sesiones.');
  };

  const handleToggleChatDocked = async () => {
    const nextDocked = !me.prefs?.chat_docked;
    const nextPrefs: UserPreferences = { ...(me.prefs || {}), chat_docked: nextDocked };
    setState((prev) => (prev ? { ...prev, me: { ...prev.me, prefs: nextPrefs } } : prev));
    if (nextDocked) setChatOpen(true);
    if (isStandaloneToken(token)) {
      updateStandalonePrefs(nextPrefs);
      return;
    }
    try {
      await apiRequest<UserPreferences>('/api/preferences', {
        method: 'POST',
        body: JSON.stringify(nextPrefs),
      });
    } catch {
      // Keep local preference active if offline
    }
  };

  const handleRequestNotifications = async () => {
    const result = await requestMobileNotificationAuthorization(false, me.prefs);
    setNotifPermission(result.permission);
    setWakeLockActive(result.wakeLockActive);
    if (result.permission === 'granted') {
      notify(
        'Notificaciones Activas',
        'Las notificaciones resaltarán en la pantalla de bloqueo sin mantener la app abierta.'
      );
    } else if (result.permission === 'denied') {
      notify(
        'Permiso Denegado',
        'Habilita las notificaciones en la configuración de Android o Windows.'
      );
    }
  };

  const handleToggleWakeLock = async () => {
    const next = await setScreenWakeLock(!wakeLockActive);
    setWakeLockActive(next);
    notify(
      next ? 'Pantalla Activa' : 'Pantalla Normal',
      next
        ? 'Se mantendrá activa para ver alertas al instante.'
        : 'Modo de suspensión normal restaurado.'
    );
  };

  const handleToggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      const activeEl = document.fullscreenElement || doc.webkitFullscreenElement;
      if (activeEl) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        setIsFullscreen(false);
      } else {
        if (root.requestFullscreen) {
          await root.requestFullscreen();
        } else if (root.webkitRequestFullscreen) {
          await root.webkitRequestFullscreen();
        } else {
          notify(
            'Pantalla Completa No Disponible',
            'Tu navegador o vista actual no permite activar pantalla completa.'
          );
          return;
        }
        setIsFullscreen(true);
      }
    } catch {
      notify(
        'No se pudo cambiar pantalla completa',
        'El dispositivo o ventana actual restringe el modo de pantalla completa.'
      );
    }
  };

  const getToastAccent = (kind?: ToastItem['kind']) => {
    switch (kind) {
      case 'alert':
        return {
          border: 'border-red-500/50 dark:border-red-500/40',
          iconBg: 'bg-red-600 text-white',
          Icon: BellRing,
        };
      case 'calendar':
        return {
          border: 'border-amber-500/50 dark:border-amber-500/40',
          iconBg: 'bg-amber-500 text-slate-950',
          Icon: CalendarClock,
        };
      case 'chat':
        return {
          border: 'border-blue-500/50 dark:border-blue-500/40',
          iconBg: 'bg-blue-600 text-white',
          Icon: MessageSquare,
        };
      case 'restaurant':
        return {
          border: 'border-emerald-500/50 dark:border-emerald-500/40',
          iconBg: 'bg-emerald-600 text-white',
          Icon: Utensils,
        };
      default:
        return {
          border: 'border-slate-200 dark:border-slate-800',
          iconBg: 'bg-slate-800 text-white dark:bg-slate-700',
          Icon: BellRing,
        };
    }
  };

  return (
    <UserDirectoryProvider
      companyId={company.id}
      users={[
        ...state.usuarios,
        { id: me.id, nombre: me.nombre, foto: me.foto || '', role: me.role },
      ]}
    >
    <div
      className={`cistek-app-shell flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 ${desktopLayoutClass}`}
      style={
        sys.fondo_estacional
          ? {
              backgroundImage: `url(${buildUploadUrl(company.id, sys.fondo_estacional)})`,
              backgroundSize: 'cover',
              backgroundAttachment: 'fixed',
            }
          : undefined
      }
    >
      <DailyBootSplash
        visible={showDailySplash}
        companyId={company.id}
        companyName={company.nombre}
        companyLogo={sys.logo}
        userName={me.nombre}
        userRole={me.role}
        userFoto={me.foto}
        onFinish={() => setShowDailySplash(false)}
      />
      <SidebarNav
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        company={company}
        user={me}
        sys={sys}
        unreadTotal={unreadTotal}
        notifPermission={notifPermission}
        wakeLockActive={wakeLockActive}
        isFullscreen={isFullscreen}
        dashboardLayout={activeDashLayout}
        seasonalTheme={effectiveSeasonalTheme}
        onRequestNotifications={handleRequestNotifications}
        onToggleWakeLock={handleToggleWakeLock}
        onToggleFullscreen={() => void handleToggleFullscreen()}
        onOpenChat={() => setChatOpen(true)}
        onOpenPreferences={() => setPrefsOpen(true)}
        onOpenBreak={() => setBreakModalOpen(true)}
        onOpenHelpdesk={() => setHelpdeskOpen(true)}
        onLogout={() => setExitModalOpen(true)}
        kioskLocked={kioskLocked}
        onToggleKioskLock={() => void handleToggleKioskLock()}
        canManageUpdates={canManageUpdates}
      />

      <div className={isTopMenuDash || layoutMode === 'layout-bottom' ? 'flex min-h-0 min-w-0 flex-1 overflow-hidden' : 'contents'}>
      <main className="cistek-main-canvas min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8">
        {effectiveSeasonalTheme && (
          <div
            className="mb-4 overflow-hidden rounded-xl border border-white/20 shadow-sm"
            style={{ background: effectiveSeasonalTheme.bannerGradient }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 bg-black/35 px-4 py-2 text-white backdrop-blur-[2px]">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wide sm:text-sm">
                <span className="text-base leading-none">{effectiveSeasonalTheme.emoji}</span>
                <span>{effectiveSeasonalTheme.saludo}</span>
              </div>
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/95">
                {effectiveSeasonalTheme.nombre} · {effectiveSeasonalTheme.fechas}
              </span>
            </div>
          </div>
        )}
        <UpdateBanner latestData={latestUpdates} onRefreshCheck={refreshLatestUpdates} />
        {(!isOnline || !serverReachable) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                {!isOnline
                  ? 'Sin conexión a internet — modo offline activo: puedes seguir operando (ventas, caja, notas, calendario y chat); todo se enviará automáticamente al volver la señal.'
                  : 'Servidor local temporalmente no disponible — tus cambios (ventas, notas, calendario y chat) se guardan en cola y se sincronizarán al reconectar.'}
              </span>
            </div>
            {pendingOfflineCount > 0 && (
              <span className="rounded-lg bg-amber-600 px-2.5 py-1 font-mono text-[11px] font-bold text-white tabular-nums">
                {pendingOfflineCount} pendiente(s)
              </span>
            )}
          </div>
        )}

        {isOnline && serverReachable && pendingOfflineCount > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 py-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <div className="flex items-center gap-2">
              <CloudUpload className="h-4 w-4 shrink-0" />
              <span>
                {pendingOfflineCount} movimiento(s) pendiente(s) por subir al servidor y a la nube de Google.
              </span>
            </div>
            <button
              type="button"
              disabled={syncingOffline}
              onClick={() => void syncPendingOperations()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
              <span>{syncingOffline ? 'Sincronizando...' : 'Sincronizar Ahora'}</span>
            </button>
          </div>
        )}

        {activeModule === 'inicio' && (
          <DashboardModule
            companyId={company.id}
            username={me.nombre}
            role={me.role}
            users={state.usuarios}
            onlineUsers={state.onlineUsers}
            alertas={state.alertas}
            botones={state.botones}
            notas={me.notas || []}
            tareasCal={state.tareasCal}
            prefs={me.prefs || {}}
            sys={sys}
            dashboardLayout={effectiveGlobalUi.dashboardLayout}
            onSelectModule={setActiveModule}
            onLocalAlertAdd={(al) =>
              setState((prev) => (prev ? { ...prev, alertas: [...prev.alertas, al] } : prev))
            }
            onLocalNoteAdd={(note) =>
              setState((prev) =>
                prev ? { ...prev, me: { ...prev.me, notas: [...(prev.me.notas || []), note] } } : prev
              )
            }
            notify={notify}
          />
        )}

        {activeModule === 'usuario' && (
          <UserPanelModule
            companyId={company.id}
            username={me.nombre}
            correo={me.correo}
            foto={me.foto}
            role={me.role}
            prefs={me.prefs || {}}
            alertas={state.alertas}
            cuentasEmp={state.cuentasEmp}
            breaks={state.breaks}
            onEmailLinked={(updatedUser) =>
              setState((prev) => (prev ? { ...prev, me: updatedUser } : prev))
            }
            onUserUpdated={(updatedUser) =>
              setState((prev) =>
                prev
                  ? {
                      ...prev,
                      me: updatedUser,
                      usuarios: prev.usuarios.map((u) =>
                        (updatedUser.id && u.id && updatedUser.id === u.id) ||
                        u.nombre.trim().toLowerCase() === updatedUser.nombre.trim().toLowerCase()
                          ? { ...u, id: updatedUser.id ?? u.id, foto: updatedUser.foto || '' }
                          : u
                      ),
                    }
                  : prev
              )
            }
            onSavePrefs={async (nextPrefs) => {
              const saved = await apiRequest<UserPreferences>('/api/user/prefs', {
                method: 'POST',
                body: JSON.stringify(nextPrefs),
              });
              setState((prev) =>
                prev ? { ...prev, me: { ...prev.me, prefs: saved } } : prev
              );
              notify('Apariencia Actualizada', 'Fuente y tamaño de letra guardados.');
            }}
            notify={notify}
          />
        )}

        {activeModule === 'archivos' && (
          <FilesModule
            companyId={company.id}
            username={me.nombre}
            role={me.role}
            folders={state.almacen}
            notify={notify}
          />
        )}

        {activeModule === 'calendario' && (
          <CalendarModule
            companyId={company.id}
            username={me.nombre}
            events={state.tareasCal}
            users={state.usuarios}
            prefs={me.prefs || {}}
            onSavePrefs={handleSavePrefs}
            onLocalEventAdd={(ev) =>
              setState((prev) => (prev ? { ...prev, tareasCal: [...prev.tareasCal, ev] } : prev))
            }
            notify={notify}
          />
        )}

        {activeModule === 'punto_venta' && (
          <PosModule
            company={company}
            username={me.nombre}
            role={me.role}
            modulos={me.modulos}
            usuarios={state.usuarios}
            inventario={state.inventario}
            clientes={state.clientes}
            proveedores={state.proveedores}
            ventas={state.ventas}
            caja={state.caja}
            cotizaciones={state.cotizaciones}
            compras={state.compras}
            cuentasClientes={state.cuentasClientes}
            cuentasEmp={state.cuentasEmp}
            livePosSettings={livePosSettings}
            liveRoutes={liveRoutes}
            productHistorySignal={posProductHistorySignal}
            onLocalBootstrapUpdate={(updater) =>
              setState((prev) => (prev ? updater(prev) : prev))
            }
            notify={notify}
          />
        )}

        {activeModule === 'restaurante' && (
          <RestaurantModule
            company={company}
            role={me.role}
            modulos={me.modulos}
            menuItems={state.menuRestaurante || []}
            mesas={state.mesasRestaurante}
            pedidos={state.pedidosRestaurante}
            menuDia={state.menuDia}
            notify={notify}
          />
        )}

        {activeModule === 'gimnasio' && (
          <GimnasioModule
            me={me}
            company={company}
            sys={sys}
            usuarios={state.usuarios}
            members={state.gymMembers || []}
            promos={state.gymPromos || []}
            routines={state.gymRoutines || []}
            visits={state.gymVisits || []}
            onRefresh={() => void loadBootstrap()}
            onNotify={(msg, kind) =>
              notify(kind === 'error' ? 'Gimnasio · Aviso' : 'Gimnasio', msg)
            }
            onOpenCoachChat={(targetUser) => {
              setActiveChat(targetUser);
              setChatOpen(true);
            }}
            onInstallPwa={() => void install()}
            canInstallPwa={isInstallable}
          />
        )}

        {activeModule === 'contabilidad' && (
          <AccountingModule
            role={me.role}
            modulos={me.modulos}
            users={state.usuarios}
            expenses={state.contabilidad}
            cuentasEmp={state.cuentasEmp}
            sesionesLog={state.sesionesLog || []}
            onlineUsers={state.onlineUsers}
            breaks={state.breaks}
            notify={notify}
          />
        )}

        {activeModule === 'admin' && (
          <AdminModule
            company={company}
            user={me}
            sys={sys}
            auditoria={state.auditoria}
            sesionesLog={state.sesionesLog || []}
            onlineUsers={state.onlineUsers}
            breaks={state.breaks}
            globalUi={effectiveGlobalUi}
            onGlobalUiUpdated={(cfg) =>
              setState((prev) => (prev ? { ...prev, globalUi: cfg } : prev))
            }
            onSavePrefs={handleSavePrefs}
            onCompanyUpdated={(partial) =>
              setState((prev) =>
                prev ? { ...prev, company: { ...prev.company, ...partial } } : prev
              )
            }
            notify={notify}
          />
        )}

        {activeModule === 'actualizaciones' && canManageUpdates && (
          <UpdatesModule
            notify={(title, msg, kind) => notify(title, msg, kind)}
            onRefreshLatest={refreshLatestUpdates}
          />
        )}

        {activeModule === 'cyber' && (
          <CyberModule
            companyId={company.id}
            companyName={company.nombre}
            userRole={me.role}
            hasPosAccess={Boolean(company.modulos?.punto_venta)}
            canConfigure={Boolean(
              me.role === 'admin' || me.role === 'creador' || me.modulos?.configuracion
            )}
            onSelectModule={setActiveModule}
            notify={(title, msg) => notify(title, msg)}
            externalState={cyberState}
          />
        )}

        {activeModule.startsWith('area:') && (() => {
          const areaId = activeModule.slice(5);
          const areaDef = (company.areas_personalizadas || []).find(
            (a) => a.activa && a.id === areaId
          );
          if (!areaDef) {
            return (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                Esta área personalizada no está activa para tu empresa.
              </div>
            );
          }
          if (
            areaDef.id === 'cyber' ||
            /cyber|ciber/i.test(areaDef.nombre || '')
          ) {
            return (
              <CyberModule
                companyId={company.id}
                companyName={company.nombre}
                userRole={me.role}
                hasPosAccess={Boolean(company.modulos?.punto_venta)}
                canConfigure={Boolean(
                  me.role === 'admin' || me.role === 'creador' || me.modulos?.configuracion
                )}
                onSelectModule={setActiveModule}
                notify={(title, msg) => notify(title, msg)}
                externalState={cyberState}
              />
            );
          }
          return (
            <ExtraAreaModule
              area={areaDef}
              companyId={company.id}
              companyName={company.nombre}
              hasPosAccess={Boolean(company.modulos?.punto_venta)}
              users={state.usuarios}
              onSelectModule={setActiveModule}
            />
          );
        })()}
      </main>

      {/* DOCKED ALWAYS-VISIBLE CHAT (Desktop lg+) */}
      {isChatDocked && (
        <div className="hidden lg:flex lg:shrink-0">
          <ChatPanel
            open
            docked
            dashboardLayout={activeDashLayout}
            chatStyle={effectivePrefs.chat_style || 'moderno'}
            companyId={company.id}
            currentUser={me.nombre}
            currentRole={me.role}
            users={state.usuarios}
            onlineUsers={state.onlineUsers}
            chatSidebar={state.chatSidebar}
            noLeidos={state.noLeidos}
            activeChat={activeChat || 'GENERAL'}
            chatFontSize={me.prefs?.chat_size || 13}
            incomingMessages={incomingChatMsgs}
            incomingTyping={incomingTyping}
            incomingReadReceipt={incomingReadReceipt}
            reloadSignal={chatReloadSignal}
            onToggleDock={() => void handleToggleChatDocked()}
            onSendTyping={(destino, typing) => {
              try {
                if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                  wsRef.current.send(JSON.stringify({ event: 'typing', destino, typing }));
                }
              } catch {
                // Ignore transient socket error
              }
            }}
            gymOnlyMode={Boolean(
              me.modulos?.gimnasio_cliente ||
                (me.role !== 'admin' &&
                  me.role !== 'creador' &&
                  me.modulos?.gimnasio_coach &&
                  !me.modulos?.punto_venta &&
                  !me.modulos?.restaurante &&
                  !me.modulos?.contabilidad) ||
                (company.id !== 'master' &&
                  (company.modulos?.gimnasio || company.renta?.gimnasio?.activa) &&
                  !company.modulos?.punto_venta &&
                  !company.modulos?.restaurante)
            )}
            onClose={() => void handleToggleChatDocked()}
            onSelectChat={setActiveChat}
            onClearUnread={(conv) =>
              setState((prev) =>
                prev ? { ...prev, noLeidos: { ...prev.noLeidos, [conv]: 0 } } : prev
              )
            }
            notify={notify}
          />
        </div>
      )}
      </div>

      {/* FLOATING TOOLS (PC & ANDROID) */}
      <div className="fixed bottom-20 right-4 z-40 flex flex-col gap-2.5 lg:bottom-5 lg:right-5 lg:gap-3">
        <button
          type="button"
          onClick={() => setCalcOpen((o) => !o)}
          aria-label="Abrir Calculadora"
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-lg hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 lg:h-[54px] lg:w-[54px] lg:rounded-full lg:border-0 lg:bg-purple-600 lg:text-white lg:hover:bg-purple-700 dark:lg:bg-purple-600 dark:lg:text-white"
        >
          <Calculator className="h-5 w-5 lg:h-6 lg:w-6" />
        </button>
        {!isChatDocked && (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-label="Abrir Mensajería"
            className="relative hidden h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg hover:bg-blue-700 lg:flex lg:h-[54px] lg:w-[54px] lg:rounded-full"
          >
            <MessageSquare className="h-5 w-5 lg:h-6 lg:w-6" />
            {unreadTotal > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white tabular-nums">
                {unreadTotal}
              </span>
            )}
          </button>
        )}
      </div>

      {/* VISIBLE PERSISTENT NOTIFICATION BANNER STACK (WINDOWS & ANDROID) */}
      <div className="pointer-events-none fixed right-4 top-16 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2.5 lg:top-4">
        {toasts.map((t) => {
          const { border, iconBg, Icon } = getToastAccent(t.kind);
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-2xl border bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:bg-slate-900/95 ${border}`}
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconBg}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {t.durationSec && t.durationSec > 0 ? `${t.durationSec}s` : 'Fija'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {t.message}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar notificación"
                onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* MODALS & DRAWERS */}
      <CalculatorModal open={calcOpen} onClose={() => setCalcOpen(false)} />

      <PreferencesModal
        open={prefsOpen}
        prefs={me.prefs || {}}
        company={company}
        username={me.nombre}
        role={me.role}
        globalUi={effectiveGlobalUi}
        onPreviewPrefs={(next) => setPreviewPrefs(next)}
        onSave={handleSavePrefs}
        onBackupRestored={() => void loadBootstrap()}
        notify={(title, msg) => notify(title, msg)}
        onClose={() => {
          setPreviewPrefs(null);
          setPrefsOpen(false);
        }}
      />

      <FirstRunTailscaleModal
        company={company}
        userRole={me.role}
        onNotify={(title, msg) => notify(title, msg)}
      />

      <HelpdeskModal
        open={helpdeskOpen}
        isMaster={company.id === 'master' && me.role === 'creador'}
        tickets={state.helpdesk}
        onClose={() => setHelpdeskOpen(false)}
        onTicketsUpdated={(tickets) => setState((prev) => (prev ? { ...prev, helpdesk: tickets } : prev))}
        onOpenChatWithUser={(u) => {
          setHelpdeskOpen(false);
          setActiveChat(u);
          setChatOpen(true);
        }}
        notify={notify}
      />

      <ChatPanel
        open={chatOpen && !isChatDocked}
        docked={false}
        dashboardLayout={activeDashLayout}
        chatStyle={effectivePrefs.chat_style || 'moderno'}
        companyId={company.id}
        currentUser={me.nombre}
        currentRole={me.role}
        users={state.usuarios}
        onlineUsers={state.onlineUsers}
        chatSidebar={state.chatSidebar}
        noLeidos={state.noLeidos}
        activeChat={activeChat}
        chatFontSize={me.prefs?.chat_size || 13}
        incomingMessages={incomingChatMsgs}
        incomingTyping={incomingTyping}
        incomingReadReceipt={incomingReadReceipt}
        reloadSignal={chatReloadSignal}
        onToggleDock={() => void handleToggleChatDocked()}
        onSendTyping={(destino, typing) => {
          try {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ event: 'typing', destino, typing }));
            }
          } catch {
            // Ignore transient socket error
          }
        }}
        gymOnlyMode={Boolean(
          me.modulos?.gimnasio_cliente ||
            (me.role !== 'admin' &&
              me.role !== 'creador' &&
              me.modulos?.gimnasio_coach &&
              !me.modulos?.punto_venta &&
              !me.modulos?.restaurante &&
              !me.modulos?.contabilidad) ||
            (company.id !== 'master' &&
              (company.modulos?.gimnasio || company.renta?.gimnasio?.activa) &&
              !company.modulos?.punto_venta &&
              !company.modulos?.restaurante)
        )}
        onClose={() => setChatOpen(false)}
        onSelectChat={setActiveChat}
        onClearUnread={(conv) =>
          setState((prev) =>
            prev ? { ...prev, noLeidos: { ...prev.noLeidos, [conv]: 0 } } : prev
          )
        }
        notify={notify}
      />

      {breakModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-600">
                <Coffee className="h-5 w-5" />
                <h3 className="font-bold text-slate-900 dark:text-white">Control de Break</h3>
              </div>
              <button type="button" onClick={() => setBreakModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {myBreak ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  En pausa por <strong>{myBreak.motivo}</strong> desde las {myBreak.hora_salida}.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/breaks/end', { method: 'POST' });
                    setBreakModalOpen(false);
                    notify('Turno Reanudado', 'Has regresado de tu break.');
                  }}
                  className="min-h-[44px] w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Registrar Regreso a Turno
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <select
                  value={breakReason}
                  onChange={(e) => setBreakReason(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="Salida a Comer">Salida a Comer</option>
                  <option value="Descanso Corto">Descanso Corto (15 min)</option>
                  <option value="Diligencia Externa">Diligencia Externa</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/breaks/start', {
                      method: 'POST',
                      body: JSON.stringify({ motivo: breakReason }),
                    });
                    setBreakModalOpen(false);
                    notify('Break Iniciado', `Motivo: ${breakReason}`);
                  }}
                  className="min-h-[44px] w-full rounded-xl bg-amber-600 text-sm font-semibold text-white hover:bg-amber-700"
                >
                  Iniciar Break
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <ExitMenuModal
        open={exitModalOpen}
        userName={me.nombre}
        userRole={me.role}
        companyName={company.nombre}
        myBreak={myBreak}
        kioskLocked={kioskLocked}
        onClose={() => setExitModalOpen(false)}
        onUserLogout={handleUserOnlyLogout}
        onCompanyLogout={handleLogout}
        onRequestToggleKiosk={() => void handleToggleKioskLock()}
        notify={(title, msg) => notify(title, msg)}
      />

      {kioskUnlockOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleUnlockKioskSubmit(e)}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
                <Lock className="h-5 w-5" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Desbloquear Modo Kiosco
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setKioskUnlockOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-[11px] text-indigo-800 dark:text-indigo-200">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Ingresa cuenta y contraseña de un Administrador o Creador para liberar la pantalla.</span>
            </div>
            {kioskUnlockError && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {kioskUnlockError}
              </div>
            )}
            <input
              type="text"
              autoComplete="off"
              value={kioskAdminUser}
              onChange={(e) => setKioskAdminUser(e.target.value)}
              placeholder="Usuario o correo de Administrador"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={kioskAdminPass}
              onChange={(e) => setKioskAdminPass(e.target.value)}
              placeholder="Contraseña de Administrador"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setKioskUnlockOpen(false)}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={kioskUnlockBusy}
                className="min-h-[42px] flex-1 rounded-xl bg-indigo-600 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {kioskUnlockBusy ? 'Verificando...' : 'Desbloquear'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    </UserDirectoryProvider>
  );
}
