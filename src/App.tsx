import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, CloudUpload, Coffee, MessageSquare, RefreshCw, WifiOff, X } from 'lucide-react';
import { apiRequest, buildUploadUrl, getAuthToken, setAuthToken, setCompanyToken } from './lib/api';
import { logoutGoogle } from './lib/googleAuth';
import {
  DEFAULT_NOTIFICATION_DURATION_SECONDS,
  dispatchSystemNotification,
  getNotificationPermissionState,
  requestMobileNotificationAuthorization,
  setScreenWakeLock,
} from './lib/notifications';
import { DEFAULT_SOUND_BY_CATEGORY } from './lib/soundCatalog';
import {
  flushOfflineQueue,
  getOfflineQueue,
  isOfflineNetworkError,
  loadBootstrapCache,
  saveBootstrapCache,
} from './lib/offlineSync';
import { useOnlineStatus } from './lib/usePWAInstall';
import { CalculatorModal } from './components/CalculatorModal';
import { ChatPanel } from './components/ChatPanel';
import { HelpdeskModal } from './components/HelpdeskModal';
import { LoginScreen } from './components/LoginScreen';
import { PreferencesModal } from './components/PreferencesModal';
import { SidebarNav } from './components/SidebarNav';
import { AccountingModule } from './modules/AccountingModule';
import { AdminModule } from './modules/AdminModule';
import { CalendarModule } from './modules/CalendarModule';
import { DashboardModule } from './modules/DashboardModule';
import { FilesModule } from './modules/FilesModule';
import { PosModule } from './modules/PosModule';
import { RestaurantModule } from './modules/RestaurantModule';
import { UserPanelModule } from './modules/UserPanelModule';
import type {
  AlertItem,
  BootstrapData,
  ChatMessage,
  ModuleKey,
  PostItNote,
  PublicCompany,
  PublicUser,
  UserPreferences,
} from './types/erp';

interface ToastItem {
  id: string;
  title: string;
  message: string;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [state, setState] = useState<BootstrapData | null>(null);
  const [loadingBoot, setLoadingBoot] = useState(false);

  const [activeModule, setActiveModule] = useState<ModuleKey>('inicio');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Global Overlays
  const [chatOpen, setChatOpen] = useState(false);
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [incomingChatMsgs, setIncomingChatMsgs] = useState<ChatMessage[]>([]);
  const [calcOpen, setCalcOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [helpdeskOpen, setHelpdeskOpen] = useState(false);
  const [breakModalOpen, setBreakModalOpen] = useState(false);
  const [breakReason, setBreakReason] = useState('Salida a Comer');
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const currentUserNameRef = useRef<string | undefined>(undefined);
  const currentUserIdRef = useRef<string | undefined>(undefined);
  const currentPrefsRef = useRef<UserPreferences>({});
  const firedCalendarIdsRef = useRef<Set<string>>(new Set());
  const lastCompanyIdRef = useRef<string | null>(null);
  const prevOnlineRef = useRef<boolean>(isOnline);

  const notify = useCallback((title: string, message: string, durationOverrideSec?: number) => {
    const id = `${Date.now()}_${Math.random()}`;
    const durationSec = Math.max(
      3,
      Math.min(
        60,
        Number(
          durationOverrideSec ||
            currentPrefsRef.current?.notif_duration ||
            DEFAULT_NOTIFICATION_DURATION_SECONDS
        )
      )
    );
    setToasts((prev) => [...prev.slice(-4), { id, title, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationSec * 1000);
  }, []);

  // Apply light/dark theme to <html>
  const currentTheme = state?.me?.prefs?.tema || 'dark';
  useEffect(() => {
    currentUserNameRef.current = state?.me?.nombre;
    currentUserIdRef.current = state?.me?.id;
    currentPrefsRef.current = state?.me?.prefs || {};
    if (state?.company?.id) {
      lastCompanyIdRef.current = state.company.id;
      saveBootstrapCache(state.company.id, state);
      setPendingOfflineCount(getOfflineQueue(state.company.id).length);
    }
  }, [state]);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', currentTheme !== 'light');
  }, [currentTheme]);

  // Guard activeModule against unrented/expired paid activities (Tienda/POS vs Restaurante)
  useEffect(() => {
    const c = state?.company;
    if (!c || c.id === 'master') return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const checkRenta = (key: 'punto_venta' | 'restaurante') => {
      const sub = c.rentas?.[key];
      if (sub) return sub.activo && (!sub.vencimiento || sub.vencimiento >= todayStr);
      return Boolean(c.modulos?.[key]);
    };
    if (activeModule === 'punto_venta' && !checkRenta('punto_venta')) {
      setActiveModule('inicio');
    } else if (activeModule === 'restaurante' && !checkRenta('restaurante')) {
      setActiveModule('inicio');
    }
  }, [state?.company, activeModule]);

  // Global Calendar Alert Scheduler (triggers sound + vibration + lock-screen notification)
  useEffect(() => {
    if (!state?.tareasCal || !state?.me?.id) return;
    const storageKey = `cistek_cal_fired_${state.company.id}_${state.me.id}`;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]') as string[];
      if (Array.isArray(saved)) {
        saved.forEach((id) => firedCalendarIdsRef.current.add(id));
      }
    } catch {
      // Ignore
    }

    const checkDueEvents = () => {
      const now = new Date();
      const nowMs = now.getTime();
      const prefs = currentPrefsRef.current || {};
      const durationSec = prefs.notif_duration || DEFAULT_NOTIFICATION_DURATION_SECONDS;
      const myName = currentUserNameRef.current || '';
      let changed = false;

      for (const ev of state.tareasCal) {
        if (ev.completada) continue;
        const fireKey = `${ev.id}_${ev.fecha_hora}`;
        if (firedCalendarIdsRef.current.has(fireKey)) continue;

        const assigned = ev.usuarios_asignados || ['GENERAL'];
        const isForMe =
          assigned.includes('GENERAL') ||
          assigned.some((u) => u.toLowerCase() === myName.toLowerCase());
        if (!isForMe) continue;

        // Parse 'YYYY-MM-DD HH:MM' as local time
        const parsedMs = new Date(ev.fecha_hora.replace(' ', 'T')).getTime();
        if (Number.isNaN(parsedMs)) continue;

        // Trigger when due (up to 15 min grace window so freshly opened devices still ring)
        if (nowMs >= parsedMs && nowMs - parsedMs <= 15 * 60 * 1000) {
          firedCalendarIdsRef.current.add(fireKey);
          changed = true;
          notify(`Calendario · ${ev.fecha_hora.slice(11, 16) || 'Ahora'}`, ev.descripcion, durationSec);
          void dispatchSystemNotification({
            title: `Recordatorio de Calendario`,
            body: `${ev.descripcion} (${ev.fecha_hora})`,
            priority: 'calendar',
            soundId: prefs.sound_calendar || DEFAULT_SOUND_BY_CATEGORY.calendar,
            userId: currentUserIdRef.current,
            durationSeconds: durationSec,
            tag: `calendar-${ev.id}`,
          });
        }
      }

      if (changed) {
        try {
          const list = Array.from(firedCalendarIdsRef.current).slice(-200);
          localStorage.setItem(storageKey, JSON.stringify(list));
        } catch {
          // Ignore
        }
      }
    };

    checkDueEvents();
    const timer = window.setInterval(checkDueEvents, 15000);
    return () => window.clearInterval(timer);
  }, [state?.tareasCal, state?.company?.id, state?.me?.id, notify]);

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
    try {
      const boot = await apiRequest<BootstrapData>('/api/bootstrap');
      saveBootstrapCache(boot.company.id, boot);
      lastCompanyIdRef.current = boot.company.id;
      setPendingOfflineCount(getOfflineQueue(boot.company.id).length);
      setState(boot);
    } catch (err) {
      let cached: BootstrapData | null = null;
      if (isOfflineNetworkError(err)) {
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
    if (token && isOnline && (becameOnline || pendingOfflineCount > 0) && state?.company?.id) {
      void syncPendingOperations();
    }
  }, [isOnline, token, state?.company?.id, pendingOfflineCount, syncPendingOperations]);

  // WebSocket Real-Time Engine
  useEffect(() => {
    if (!token) return;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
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
              case 'actualizar_contabilidad':
                return { ...prev, contabilidad: payload as BootstrapData['contabilidad'] };
              case 'actualizar_cuentas_emp':
                return { ...prev, cuentasEmp: payload as BootstrapData['cuentasEmp'] };
              case 'actualizar_auditoria':
                return { ...prev, auditoria: payload as BootstrapData['auditoria'] };
              case 'usuarios_chat_actualizados':
                return { ...prev, usuarios: payload as BootstrapData['usuarios'] };
              case 'sys_actualizado':
                return { ...prev, sys: payload as BootstrapData['sys'] };
              case 'actualizar_helpdesk':
                return { ...prev, helpdesk: payload as BootstrapData['helpdesk'] };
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
              default:
                return prev;
            }
          });

          if (event === 'recibir_alerta_sonido') {
            const al = payload as AlertItem;
            const prefs = currentPrefsRef.current || {};
            const durationSec = prefs.notif_duration || DEFAULT_NOTIFICATION_DURATION_SECONDS;
            const chosenSound =
              al.sonido && al.sonido !== 'default'
                ? al.sonido
                : al.prioridad === 'Alta'
                ? prefs.sound_urgent || DEFAULT_SOUND_BY_CATEGORY.urgent
                : prefs.sound_alert || DEFAULT_SOUND_BY_CATEGORY.alert;
            notify(`Alerta (${al.prioridad})`, `${al.emisor}: ${al.asunto}`, durationSec);
            void dispatchSystemNotification({
              title: `Alerta (${al.prioridad}) · ${al.emisor}`,
              body: al.asunto,
              priority: al.prioridad,
              soundId: chosenSound,
              userId: currentUserIdRef.current,
              durationSeconds: durationSec,
              tag: `alerta-${al.id}`,
            });
          } else if (event === 'alerta_calendario') {
            const ev = payload as { id: string; descripcion: string; fecha_hora: string; creado_por?: string };
            const prefs = currentPrefsRef.current || {};
            const durationSec = prefs.notif_duration || DEFAULT_NOTIFICATION_DURATION_SECONDS;
            notify('Agenda · Nuevo Evento', `${ev.descripcion} (${ev.fecha_hora})`, durationSec);
            void dispatchSystemNotification({
              title: ev.creado_por ? `Calendario · ${ev.creado_por}` : 'Evento de Calendario',
              body: `${ev.descripcion} — ${ev.fecha_hora}`,
              priority: 'calendar',
              soundId: prefs.sound_calendar || DEFAULT_SOUND_BY_CATEGORY.calendar,
              userId: currentUserIdRef.current,
              durationSeconds: durationSec,
              tag: `cal-new-${ev.id}`,
            });
          } else if (event === 'recibir_mensaje_chat') {
            const msg = payload as ChatMessage;
            const myName = currentUserNameRef.current;
            if (myName && msg.emisor !== myName) {
              const prefs = currentPrefsRef.current || {};
              const durationSec = prefs.notif_duration || DEFAULT_NOTIFICATION_DURATION_SECONDS;
              const preview = msg.mensaje.includes('<audio') ? 'Nota de voz' : msg.mensaje;
              const title =
                msg.destino === 'GENERAL'
                  ? `Chat General · ${msg.emisor}`
                  : `Mensaje de ${msg.emisor}`;
              notify(title, preview, durationSec);
              void dispatchSystemNotification({
                title,
                body: preview,
                priority: 'chat',
                soundId: prefs.sound_chat || DEFAULT_SOUND_BY_CATEGORY.chat,
                userId: currentUserIdRef.current,
                durationSeconds: durationSec,
                tag: msg.destino === 'GENERAL' ? 'chat-general' : `chat-${msg.emisor}`,
              });
            }
          }
        } catch {
          // Ignore malformed ws frames
        }
      };

      ws.onopen = () => {
        const companyId = lastCompanyIdRef.current;
        if (companyId && getOfflineQueue(companyId).length > 0 && navigator.onLine) {
          void syncPendingOperations();
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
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
  }, [token, notify, syncPendingOperations]);

  const handleAuthenticated = (newToken: string, comp: PublicCompany, _user: PublicUser) => {
    lastCompanyIdRef.current = comp.id;
    setAuthToken(newToken);
    setToken(newToken);
  };

  const handleLogout = () => {
    wsRef.current?.close();
    void logoutGoogle();
    setAuthToken(null);
    setCompanyToken(null);
    setToken(null);
    setState(null);
    setActiveModule('inicio');
  };

  const unreadTotal = useMemo(() => {
    if (!state) return 0;
    return Object.values(state.noLeidos || {}).reduce((s, n) => s + Number(n || 0), 0);
  }, [state]);

  if (!token) {
    return <LoginScreen onAuthenticated={handleAuthenticated} />;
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

  const desktopLayoutClass =
    layoutMode === 'layout-right'
      ? 'lg:flex-row-reverse'
      : layoutMode === 'layout-bottom'
      ? 'lg:flex-col-reverse'
      : 'lg:flex-row';

  const handleSavePrefs = async (newPrefs: UserPreferences) => {
    const saved = await apiRequest<UserPreferences>('/api/preferences', {
      method: 'POST',
      body: JSON.stringify(newPrefs),
    });
    setState((prev) => (prev ? { ...prev, me: { ...prev.me, prefs: saved } } : prev));
    notify('Preferencias Guardadas', 'Apariencia actualizada.');
  };

  const handleRequestNotifications = async () => {
    const result = await requestMobileNotificationAuthorization(true);
    setNotifPermission(result.permission);
    setWakeLockActive(result.wakeLockActive);
    if (result.permission === 'granted') {
      notify(
        'Notificaciones Activas',
        'El celular vibrará y mostrará alertas en la pantalla bloqueada.'
      );
    } else if (result.permission === 'denied') {
      notify(
        'Permiso Denegado',
        'Habilita las notificaciones en la configuración de Android o del navegador.'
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

  return (
    <div
      className={`flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 ${desktopLayoutClass}`}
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
      <SidebarNav
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        company={company}
        user={me}
        sys={sys}
        unreadTotal={unreadTotal}
        notifPermission={notifPermission}
        wakeLockActive={wakeLockActive}
        onRequestNotifications={handleRequestNotifications}
        onToggleWakeLock={handleToggleWakeLock}
        onOpenChat={() => setChatOpen(true)}
        onOpenPreferences={() => setPrefsOpen(true)}
        onOpenBreak={() => setBreakModalOpen(true)}
        onOpenHelpdesk={() => setHelpdeskOpen(true)}
        onLogout={handleLogout}
      />

      <main className="min-w-0 flex-1 overflow-y-auto px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8">
        {!isOnline && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Sin conexión a internet — modo offline activo: puedes seguir cobrando tickets, caja y abonos; se sincronizarán automáticamente al volver la señal.
              </span>
            </div>
            {pendingOfflineCount > 0 && (
              <span className="rounded-lg bg-amber-600 px-2.5 py-1 font-mono text-[11px] font-bold text-white tabular-nums">
                {pendingOfflineCount} pendiente(s)
              </span>
            )}
          </div>
        )}

        {isOnline && pendingOfflineCount > 0 && (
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
            alertas={state.alertas}
            botones={state.botones}
            notas={me.notas || []}
            prefs={me.prefs || {}}
            onLocalAlertAdd={(al) =>
              setState((prev) => (prev ? { ...prev, alertas: [...prev.alertas, al] } : prev))
            }
            notify={notify}
          />
        )}

        {activeModule === 'usuario' && (
          <UserPanelModule
            username={me.nombre}
            role={me.role}
            alertas={state.alertas}
            cuentasEmp={state.cuentasEmp}
            breaks={state.breaks}
            notify={notify}
          />
        )}

        {activeModule === 'archivos' && (
          <FilesModule
            companyId={company.id}
            role={me.role}
            folders={state.almacen}
            notify={notify}
          />
        )}

        {activeModule === 'calendario' && (
          <CalendarModule
            userId={me.id}
            prefs={me.prefs || {}}
            events={state.tareasCal}
            notify={notify}
          />
        )}

        {activeModule === 'punto_venta' && (
          <PosModule
            company={company}
            username={me.nombre}
            role={me.role}
            modulos={me.modulos}
            inventario={state.inventario}
            clientes={state.clientes}
            proveedores={state.proveedores}
            ventas={state.ventas}
            caja={state.caja}
            cotizaciones={state.cotizaciones}
            compras={state.compras}
            cuentasClientes={state.cuentasClientes}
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
            inventario={state.inventario}
            mesas={state.mesasRestaurante}
            pedidos={state.pedidosRestaurante}
            menuDia={state.menuDia}
            notify={notify}
          />
        )}

        {activeModule === 'contabilidad' && (
          <AccountingModule
            users={state.usuarios}
            expenses={state.contabilidad}
            cuentasEmp={state.cuentasEmp}
            notify={notify}
          />
        )}

        {activeModule === 'admin' && (
          <AdminModule
            company={company}
            user={me}
            sys={sys}
            auditoria={state.auditoria}
            onCompanyUpdated={(partial) =>
              setState((prev) =>
                prev ? { ...prev, company: { ...prev.company, ...partial } } : prev
              )
            }
            notify={notify}
          />
        )}
      </main>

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
      </div>

      {/* TOAST STACK */}
      <div className="pointer-events-none fixed right-4 top-16 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 lg:top-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</div>
              <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{t.message}</div>
            </div>
            <button
              type="button"
              onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {/* MODALS & DRAWERS */}
      <CalculatorModal open={calcOpen} onClose={() => setCalcOpen(false)} />

      <PreferencesModal
        open={prefsOpen}
        userId={me.id}
        prefs={me.prefs || {}}
        onSave={handleSavePrefs}
        onClose={() => setPrefsOpen(false)}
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
        open={chatOpen}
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
    </div>
  );
}
