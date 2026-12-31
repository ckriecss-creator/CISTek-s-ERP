import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  Cloud,
  CloudDownload,
  Coffee,
  Dumbbell,
  FolderOpen,
  Gamepad2,
  Headset,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  Monitor,
  Paintbrush,
  Settings,
  ShoppingCart,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserCircle,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import type { SeasonalThemeDef } from '../lib/themes';
import type {
  DashboardLayoutId,
  ModuleKey,
  PublicCompany,
  PublicUser,
  SystemConfig,
} from '../types/erp';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogoBubbles } from './BrandLogoBubbles';
import { UserAvatar } from './UserAvatar';
import { getBundledAppVersion } from '../lib/updater';
import { isNativeAndroid } from '../lib/notifications';

interface NavItemDef {
  key: ModuleKey;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  visible: boolean;
  pcColorClass: string;
}

interface SidebarNavProps {
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  company: PublicCompany;
  user: PublicUser;
  sys: SystemConfig;
  unreadTotal: number;
  notifPermission: NotificationPermission | 'unsupported';
  wakeLockActive: boolean;
  isFullscreen?: boolean;
  dashboardLayout?: DashboardLayoutId;
  seasonalTheme?: SeasonalThemeDef | null;
  onRequestNotifications: () => void;
  onToggleWakeLock: () => void;
  onToggleFullscreen: () => void;
  onOpenChat: () => void;
  onOpenPreferences: () => void;
  onOpenBreak: () => void;
  onOpenHelpdesk: () => void;
  onLogout: () => void;
  kioskLocked?: boolean;
  onToggleKioskLock?: () => void;
  canManageUpdates?: boolean;
}

const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeModule,
  onSelectModule,
  company,
  user,
  sys,
  unreadTotal,
  notifPermission,
  wakeLockActive,
  isFullscreen = false,
  dashboardLayout = 'clasico',
  seasonalTheme = null,
  onRequestNotifications,
  onToggleWakeLock,
  onToggleFullscreen,
  onOpenChat,
  onOpenPreferences,
  onOpenBreak,
  onOpenHelpdesk,
  onLogout,
  kioskLocked = false,
  onToggleKioskLock,
  canManageUpdates = false,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [weatherTemp, setWeatherTemp] = useState('--°C');

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    fetch('https://api.open-meteo.com/v1/forecast?latitude=18.8942&longitude=-96.9353&current_weather=true')
      .then((r) => r.json())
      .then((d) => {
        if (d?.current_weather?.temperature !== undefined) {
          setWeatherTemp(`${Math.round(d.current_weather.temperature)} °C`);
        }
      })
      .catch(() => {});
  }, []);

  const isAdmin = user.role === 'admin' || user.role === 'creador';
  const cMods = company.modulos || {
    archivos: true,
    punto_venta: true,
    restaurante: true,
    contabilidad: true,
    configuracion: true,
  };
  const uMods = user.modulos || {
    archivos: true,
    punto_venta: true,
    restaurante: true,
    contabilidad: false,
    configuracion: false,
    ventas: true,
    inventario_compras: false,
  };

  const isGymCompany = Boolean(
    company.id === 'master' || cMods.gimnasio || company.renta?.gimnasio?.activa
  );

  const isPureGymMember = Boolean(
    isGymCompany &&
      !isAdmin &&
      uMods.gimnasio_cliente &&
      !uMods.gimnasio_coach &&
      !uMods.ventas &&
      !uMods.inventario_compras &&
      !uMods.restaurante_meseros &&
      !uMods.restaurante_cocina
  );

  const hasPosAccess =
    !isPureGymMember &&
    cMods.punto_venta &&
    (isAdmin ||
      user.role === 'usuario/ventas' ||
      uMods.punto_venta ||
      uMods.ventas ||
      uMods.inventario_compras);

  const hasRestAccess =
    !isPureGymMember &&
    cMods.restaurante &&
    (isAdmin ||
      uMods.restaurante ||
      uMods.restaurante_meseros ||
      uMods.restaurante_cocina ||
      uMods.restaurante_caja);

  const hasGymAccess =
    isGymCompany &&
    (isAdmin ||
      Boolean(uMods.gimnasio) ||
      Boolean(uMods.gimnasio_coach) ||
      Boolean(uMods.gimnasio_cliente));

  const canFullAccounting = isAdmin ? cMods.contabilidad : Boolean(!isPureGymMember && uMods.contabilidad);
  const canSessionsOnly = Boolean(!canFullAccounting && !isPureGymMember && uMods.auditoria_sesiones);
  const hasAccountingAccess = canFullAccounting || canSessionsOnly;

  const hasCyberCustomArea = (company.areas_personalizadas || []).some(
    (a) => a.activa && (a.id === 'cyber' || /cyber|ciber/i.test(a.nombre || ''))
  );
  const hasCyberAccess =
    !isPureGymMember &&
    (isAdmin ||
      Boolean(hasPosAccess) ||
      Boolean(uMods.configuracion) ||
      Boolean(uMods.extra_modulos?.cyber) ||
      hasCyberCustomArea);

  const rawNavItems: NavItemDef[] = [
    {
      key: 'inicio',
      label: 'Dashboard Operativo',
      shortLabel: 'Inicio',
      icon: LayoutDashboard,
      visible: !isPureGymMember,
      pcColorClass: 'text-slate-700 dark:text-slate-300',
    },
    {
      key: 'gimnasio',
      label: isPureGymMember ? 'Mi Gimnasio y Rutinas' : 'Gimnasio & Socios',
      shortLabel: 'Gimnasio',
      icon: Dumbbell,
      visible: hasGymAccess,
      pcColorClass: 'text-cyan-700 dark:text-cyan-400',
    },
    {
      key: 'usuario',
      label: 'Mi Panel Usuario',
      shortLabel: 'Mi Panel',
      icon: UserCircle,
      visible: true,
      pcColorClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      key: 'archivos',
      label: 'Almacén Archivos',
      shortLabel: 'Archivos',
      icon: FolderOpen,
      visible: !isPureGymMember && cMods.archivos && (uMods.archivos || isAdmin),
      pcColorClass: 'text-orange-700 dark:text-orange-400',
    },
    {
      key: 'punto_venta',
      label: 'Punto de Venta',
      shortLabel: 'Ventas',
      icon: ShoppingCart,
      visible: Boolean(hasPosAccess),
      pcColorClass: 'text-sky-700 dark:text-sky-400',
    },
    {
      key: 'cyber',
      label: 'Cyber / PCs',
      shortLabel: 'Cyber',
      icon: Monitor,
      visible: hasCyberAccess,
      pcColorClass: 'text-indigo-700 dark:text-indigo-400',
    },
    {
      key: 'restaurante',
      label: 'Restaurante & Menú',
      shortLabel: 'Cocina',
      icon: Utensils,
      visible: Boolean(hasRestAccess),
      pcColorClass: 'text-red-700 dark:text-red-400',
    },
    {
      key: 'calendario',
      label: 'Calendario',
      shortLabel: 'Agenda',
      icon: Calendar,
      visible: true,
      pcColorClass: 'text-slate-700 dark:text-slate-300',
    },
    {
      key: 'contabilidad',
      label: canSessionsOnly ? 'Sesiones y Salidas' : 'Contabilidad',
      shortLabel: canSessionsOnly ? 'Sesiones' : 'Contab.',
      icon: BookOpen,
      visible: hasAccountingAccess,
      pcColorClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      key: 'admin',
      label: 'Configuración',
      shortLabel: 'Admin',
      icon: Settings,
      visible: isAdmin && cMods.configuracion,
      pcColorClass: 'text-green-700 dark:text-green-400',
    },
    {
      key: 'actualizaciones',
      label: 'Actualizaciones',
      shortLabel: 'Updates',
      icon: CloudDownload,
      visible: canManageUpdates,
      pcColorClass: 'text-sky-700 dark:text-sky-400',
    },
    ...(company.areas_personalizadas || [])
      .filter(
        (a) =>
          a.activa &&
          a.id &&
          a.nombre &&
          a.id !== 'cyber' &&
          !/cyber|ciber/i.test(a.nombre)
      )
      .map<NavItemDef>((a) => {
        const iconComp =
          a.icon === 'monitor'
            ? Monitor
            : a.icon === 'gamepad'
            ? Gamepad2
            : a.icon === 'wrench'
            ? Wrench
            : a.icon === 'sparkles'
            ? Sparkles
            : Layers;
        return {
          key: `area:${a.id}`,
          label: a.nombre,
          shortLabel: a.nombre.split(/[\/ ]/)[0] || a.nombre,
          icon: iconComp,
          visible: isAdmin || Boolean(uMods.extra_modulos?.[a.id]),
          pcColorClass: 'text-indigo-700 dark:text-indigo-400',
        };
      }),
  ];
  const navItems = rawNavItems.filter((item) => item.visible);
  const mobilePrimaryTabs = navItems.slice(0, 4);

  const handleSelect = (k: ModuleKey) => {
    onSelectModule(k);
    setMobileDrawerOpen(false);
  };

  const is24h = user.prefs?.formato_hora === '24';
  const rawHour = now.getHours();
  const displayHour = is24h ? rawHour : rawHour % 12 || 12;
  const ampm = is24h ? '' : rawHour >= 12 ? 'PM' : 'AM';
  const timeStr = `${String(displayHour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const dateStr = `${DAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`;

  const layoutMode = user.prefs?.layout || 'layout-left';
  const isTopBarDash = dashboardLayout === 'ejecutivo' || dashboardLayout === 'compacto';
  const isBottomDesktop = !isTopBarDash && layoutMode === 'layout-bottom';
  const isCompactRail = dashboardLayout === 'comando' || collapsed;
  const isFloatingBento = dashboardLayout === 'tarjetas';
  const isOperativoDash = dashboardLayout === 'operativo';
  const isAnaliticoDash = dashboardLayout === 'analitico';

  const activeSectionTitle =
    activeModule === 'inicio'
      ? 'Dashboard'
      : navItems.find((i) => i.key === activeModule)?.shortLabel ||
        navItems.find((i) => i.key === activeModule)?.label ||
        company.nombre;

  const seasonalStripeEl = seasonalTheme ? (
    <div
      className="h-1 w-full shrink-0"
      style={{ background: seasonalTheme.bannerGradient }}
      aria-hidden="true"
    />
  ) : null;

  const renderDesktopNavBtn = (
    key: ModuleKey,
    label: string,
    Icon: React.FC<{ className?: string }>,
    colorClass: string
  ) => {
    const active = activeModule === key;
    const shapeCls = isFloatingBento
      ? 'rounded-2xl'
      : isOperativoDash
      ? 'min-h-[44px] rounded-xl text-sm'
      : isAnaliticoDash
      ? 'rounded-r-lg rounded-l-none border-l-4'
      : 'rounded-lg';
    const activeCls = isAnaliticoDash
      ? active
        ? 'border-blue-600 bg-blue-500/15 text-blue-700 dark:text-blue-400'
        : `border-transparent ${colorClass} hover:bg-blue-500/10`
      : active
      ? 'bg-blue-600 text-white shadow-sm'
      : `${colorClass} hover:bg-blue-600 hover:text-white`;
    return (
      <button
        key={key}
        type="button"
        title={label}
        onClick={() => handleSelect(key)}
        className={`mx-2 flex min-h-[36px] w-[calc(100%-1rem)] items-center gap-3 px-3.5 py-1.5 text-[13px] font-bold transition-all ${
          isCompactRail ? 'justify-center px-0' : ''
        } ${shapeCls} ${activeCls}`}
      >
        <Icon className={isOperativoDash ? 'h-5 w-5 shrink-0' : 'h-4 w-4 shrink-0'} />
        {!isCompactRail && <span className="truncate">{label}</span>}
      </button>
    );
  };

  return (
    <>
      {/* ==================================================
          MOBILE TOP BAR (Android/Smartphone) — THEMED
          ================================================== */}
      <header className="cistek-bubble-header sticky top-0 z-30 flex flex-col shadow-md lg:hidden">
        {seasonalStripeEl}
        <div className="flex h-15 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Abrir menú"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/15"
            >
              <Menu className="h-6 w-6" />
            </button>
            <BrandLogoBubbles
              companyId={company.id}
              companyName={company.nombre}
              companyLogo={sys.logo}
              size="md"
              layout="row"
              surface="accent"
              onClick={() => handleSelect('inicio')}
              title={`${company.nombre} · CISTek ERP`}
            />
            <span className="truncate text-base font-bold tracking-tight text-white">
              {activeSectionTitle}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRequestNotifications}
              aria-label="Activar notificaciones y vibración"
              title={
                notifPermission === 'granted'
                  ? 'Notificaciones de pantalla bloqueada activas'
                  : 'Activar notificaciones y vibración'
              }
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                notifPermission === 'granted'
                  ? 'border-white/35 bg-white/20 text-white'
                  : 'border-amber-200/70 bg-amber-400/25 text-white'
              }`}
            >
              {notifPermission === 'granted' ? (
                <BellRing className="h-5 w-5" />
              ) : (
                <Bell className="h-5 w-5" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (POS táctil)'}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                isFullscreen
                  ? 'border-white/50 bg-white/25 text-white'
                  : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
            </button>
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenChat}
              aria-label="Abrir chat"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white hover:bg-white/30"
            >
              <MessageSquare className="h-5 w-5" />
              {unreadTotal > 0 && (
                <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white tabular-nums shadow-xs">
                  {unreadTotal}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MOBILE DRAWER OVERLAY */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="cistek-panel-menu relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 dark:border-white/10">
            {seasonalStripeEl}
            <div className="cistek-bubble-header flex items-center justify-between gap-2 px-4 py-3.5 shadow-xs">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandLogoBubbles
                  companyId={company.id}
                  companyName={company.nombre}
                  companyLogo={sys.logo}
                  size="sm"
                  layout="row"
                  surface="accent"
                />
                <UserAvatar
                  name={user.nombre}
                  userId={user.id}
                  foto={user.foto}
                  companyId={company.id}
                  size="md"
                  className="ring-2 ring-white/50"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">
                    {user.nombre}
                  </div>
                  <div className="truncate text-[11px] text-white/80">
                    {user.role} · {company.nombre}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/90 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="cistek-nav-scroll flex-1 space-y-1 overflow-y-auto p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelect(item.key)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="my-2 border-t border-slate-200 dark:border-slate-800" />

              <button
                type="button"
                onClick={onRequestNotifications}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-medium text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
              >
                <span className="flex items-center gap-3">
                  <BellRing className="h-5 w-5 shrink-0" />
                  <span>Alertas Pantalla Bloqueada</span>
                </span>
                <span className="text-[11px] font-bold">
                  {notifPermission === 'granted' ? 'Activo' : 'Activar'}
                </span>
              </button>

              {!isNativeAndroid() && (
                <button
                  type="button"
                  onClick={onToggleWakeLock}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30"
                >
                  <span className="flex items-center gap-3">
                    <ShieldCheck className="h-5 w-5 shrink-0" />
                    <span>Mantener Pantalla Alerta</span>
                  </span>
                  <span className="text-[11px] font-bold">{wakeLockActive ? 'ON' : 'OFF'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onToggleFullscreen();
                }}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-medium text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/30"
              >
                <span className="flex items-center gap-3">
                  {isFullscreen ? (
                    <Minimize2 className="h-5 w-5 shrink-0" />
                  ) : (
                    <Maximize2 className="h-5 w-5 shrink-0" />
                  )}
                  <span>Pantalla Completa</span>
                </span>
                <span className="text-[11px] font-bold">{isFullscreen ? 'ON' : 'OFF'}</span>
              </button>

              {onToggleKioskLock && (isAdmin || kioskLocked) && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onToggleKioskLock();
                  }}
                  className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-medium ${
                    kioskLocked
                      ? 'text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30'
                      : 'text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/30'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {kioskLocked ? <Unlock className="h-5 w-5 shrink-0" /> : <Lock className="h-5 w-5 shrink-0" />}
                    <span>{kioskLocked ? 'Desbloquear Kiosco' : 'Bloquear Kiosco POS'}</span>
                  </span>
                  <span className="text-[11px] font-bold">{kioskLocked ? 'LOCK' : 'OFF'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenPreferences();
                }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Paintbrush className="h-5 w-5 shrink-0" />
                <span>Personalizar UI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenBreak();
                }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30"
              >
                <Coffee className="h-5 w-5 shrink-0" />
                <span>Tomar Break</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenHelpdesk();
                }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-teal-600 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/30"
              >
                <Headset className="h-5 w-5 shrink-0" />
                <span>{company.id === 'master' ? 'Bandeja HelpDesk' : 'Soporte CISTek'}</span>
              </button>
            </nav>

            <div className="space-y-1.5 border-t border-slate-200 p-3 dark:border-slate-800">
              <button
                type="button"
                onClick={onLogout}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-sm font-semibold text-white hover:bg-red-700"
              >
                <LogOut className="h-4 w-4" />
                <span>Cerrar Turno</span>
              </button>
              <div className="text-center font-mono text-[10px] text-slate-400 dark:text-slate-500">
                CISTek ERP · v{getBundledAppVersion()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM TAB BAR (Thumb-Zone Ergonomics) */}
      <nav className="cistek-panel-menu fixed bottom-0 left-0 right-0 z-30 grid h-16 grid-cols-5 border-t border-slate-200 pb-safe backdrop-blur-md dark:border-white/10 lg:hidden">
        {mobilePrimaryTabs.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelect(item.key)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="max-w-[60px] truncate">{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-5 w-5" />
          <span>Más</span>
        </button>
      </nav>

      {/* ==================================================
          PC DESKTOP MENU PANEL — ADAPTED TO DASHBOARD & THEME
          ================================================== */}
      {isTopBarDash ? (
        <header className="cistek-panel-menu sticky top-0 z-30 hidden w-full shrink-0 flex-col border-b border-slate-200 shadow-xs dark:border-white/10 lg:flex">
          {seasonalStripeEl}
          {/* Row 1: Brand + Right Utility Controls */}
          <div
            className={`flex items-center justify-between gap-3 px-4 ${
              dashboardLayout === 'compacto' ? 'h-11' : 'h-14'
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <BrandLogoBubbles
                companyId={company.id}
                companyName={company.nombre}
                companyLogo={sys.logo}
                size={dashboardLayout === 'compacto' ? 'sm' : 'md'}
                layout="row"
                surface="panel"
                onClick={() => handleSelect('inicio')}
                title={`${company.nombre} · CISTek ERP`}
              />
              <div className="flex items-center gap-2">
                <UserAvatar
                  name={user.nombre}
                  userId={user.id}
                  foto={user.foto}
                  companyId={company.id}
                  size={dashboardLayout === 'compacto' ? 'sm' : 'md'}
                />
                <div className="min-w-0 leading-tight">
                  <div className="max-w-[300px] truncate text-sm font-extrabold text-slate-900 dark:text-white xl:max-w-[440px]">
                    {activeModule === 'inicio' ? company.nombre : `${company.nombre} · ${activeSectionTitle}`}
                  </div>
                  {dashboardLayout !== 'compacto' && (
                    <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      {user.nombre} · {user.role}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Utility Controls */}
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'}
                title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (POS táctil)'}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  isFullscreen
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                    : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-400'
                }`}
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              {onToggleKioskLock && (isAdmin || kioskLocked) && (
                <button
                  type="button"
                  onClick={onToggleKioskLock}
                  title={kioskLocked ? 'Desbloquear Pantalla (Modo Kiosco)' : 'Bloquear Pantalla (Modo Kiosco)'}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                    kioskLocked
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                      : 'text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-400'
                  }`}
                >
                  {kioskLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenPreferences}
                title="Temas, Fuentes y Preferencias"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-purple-700 hover:bg-purple-500/10 dark:text-purple-400"
              >
                <Paintbrush className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenHelpdesk}
                title="Soporte HelpDesk"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-teal-700 hover:bg-teal-500/10 dark:text-teal-400"
              >
                <Headset className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenBreak}
                title="Tomar Break"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
              >
                <Coffee className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Cerrar Sesión"
                className={`flex items-center gap-1.5 rounded-xl bg-red-600 font-bold text-white hover:bg-red-700 ${
                  dashboardLayout === 'compacto' ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-3 text-xs'
                }`}
              >
                <LogOut className="h-3.5 w-3.5" />
                {dashboardLayout !== 'compacto' && <span>Salida</span>}
              </button>
            </div>
          </div>

          {/* Row 2: Full-width Always-Visible Navigation Ribbon (wraps cleanly, zero clipping, zero scrollbar) */}
          <nav
            aria-label="Menú principal"
            className={`flex w-full flex-wrap items-center justify-center gap-1 border-t border-slate-200/80 dark:border-white/10 ${
              dashboardLayout === 'compacto' ? 'px-2.5 py-1' : 'px-3 py-1.5'
            }`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeModule === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelect(item.key)}
                  title={item.label}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap font-bold transition-all ${
                    dashboardLayout === 'compacto'
                      ? 'min-h-[30px] rounded-lg px-2.5 py-1 text-[11px]'
                      : 'min-h-[34px] rounded-xl px-3 py-1.5 text-xs'
                  } ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-blue-500/10 hover:text-blue-700 dark:text-slate-200 dark:hover:text-white'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : item.pcColorClass}`} />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </header>
      ) : isBottomDesktop ? (
        <aside className="cistek-panel-menu hidden w-full shrink-0 flex-col border-t border-slate-200 dark:border-white/10 lg:flex">
          {seasonalStripeEl}
          <div className="flex min-h-[60px] w-full items-center justify-between gap-3 px-3 py-1.5">
            <nav aria-label="Menú principal" className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={item.label}
                    onClick={() => handleSelect(item.key)}
                    className={`flex min-h-[42px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 py-1 text-[10px] font-bold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-xs'
                        : `${item.pcColorClass} hover:bg-blue-600 hover:text-white`
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.shortLabel}</span>
                  </button>
                );
              })}
            </nav>
            <div className="flex shrink-0 items-center gap-1.5">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'}
                title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (POS táctil)'}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  isFullscreen
                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-400'
                    : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-400 dark:hover:bg-slate-800'
                }`}
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              {onToggleKioskLock && (isAdmin || kioskLocked) && (
                <button
                  type="button"
                  onClick={onToggleKioskLock}
                  title={kioskLocked ? 'Desbloquear Pantalla (Modo Kiosco)' : 'Bloquear Pantalla (Modo Kiosco)'}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                    kioskLocked
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                      : 'text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {kioskLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenPreferences}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-purple-700 hover:bg-purple-500/10 dark:text-purple-400 dark:hover:bg-slate-800"
                title="Personalizar UI"
              >
                <Paintbrush className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenHelpdesk}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-teal-700 hover:bg-teal-500/10 dark:text-teal-400 dark:hover:bg-slate-800"
                title="Soporte HelpDesk"
              >
                <Headset className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenBreak}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-500/10 dark:text-amber-400 dark:hover:bg-slate-800"
                title="Tomar Break"
              >
                <Coffee className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
              >
                <LogOut className="h-4 w-4" />
                <span>Salida</span>
              </button>
            </div>
          </div>
        </aside>
      ) : (
        <aside
          className={`cistek-panel-menu relative hidden shrink-0 flex-col overflow-hidden border-slate-200 transition-all duration-300 dark:border-white/10 lg:flex ${
            isFloatingBento
              ? 'm-3 h-[calc(100%-1.5rem)] rounded-3xl border shadow-lg'
              : `h-full ${layoutMode === 'layout-right' ? 'border-l' : 'border-r'}`
          } ${
            dashboardLayout === 'comando'
              ? 'w-[84px]'
              : collapsed
              ? 'w-20'
              : isAnaliticoDash
              ? 'w-[260px]'
              : 'w-[250px]'
          }`}
        >
          {seasonalStripeEl}
          {/* Classic edge collapse bar */}
          {dashboardLayout !== 'comando' && (
            <div
              onClick={() => setCollapsed((c) => !c)}
              title="Contraer/Expandir Menú"
              className={`absolute top-0 z-20 h-full w-1.5 cursor-pointer bg-slate-400/15 opacity-0 transition-all hover:bg-blue-500 hover:opacity-100 ${
                layoutMode === 'layout-right' ? 'left-0' : 'right-0'
              }`}
            />
          )}

          {/* .nav-top */}
          <div className="shrink-0 border-b border-slate-200 px-3 pt-3 pb-2.5 dark:border-white/10">
            <div className="mb-2 flex min-h-[44px] flex-col items-center justify-center gap-1.5">
              <BrandLogoBubbles
                companyId={company.id}
                companyName={company.nombre}
                companyLogo={sys.logo}
                size={isCompactRail ? 'sm' : 'md'}
                layout={isCompactRail ? 'stacked' : 'row'}
                surface="panel"
                onClick={() => setCollapsed((c) => !c)}
                title={`${company.nombre} · CISTek ERP`}
              />
              {!isCompactRail && (
                <span className="max-w-full truncate text-xs font-extrabold tracking-tight text-slate-800 dark:text-slate-100">
                  {company.nombre}
                </span>
              )}
            </div>

            {dashboardLayout === 'comando' && (
              <div className="mb-1 flex items-center justify-center">
                <span className="inline-flex h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" title="En Vivo" />
              </div>
            )}

            {/* Compact sidebar clock shown when not on Inicio & not collapsed */}
            {activeModule !== 'inicio' && !isCompactRail && (
              <div className="mb-2 rounded-lg border border-slate-200 bg-slate-100/70 px-2 py-1.5 text-center dark:border-white/10 dark:bg-white/5">
                <div className="text-[10px] font-medium uppercase text-slate-600 dark:text-slate-400">
                  {dateStr}
                </div>
                <div className="flex items-center justify-center gap-2">
                  <div className="font-mono text-base font-bold tracking-wider text-slate-900 tabular-nums dark:text-white">
                    {timeStr}
                    {ampm && (
                      <small className="ml-0.5 text-[10px] font-normal text-slate-600 dark:text-slate-400">
                        {ampm}
                      </small>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-400">
                    <Cloud className="h-3 w-3" />
                    <span className="tabular-nums">{weatherTemp}</span>
                  </div>
                </div>
              </div>
            )}

            {/* User info box */}
            {!isCompactRail && (
              <div className="flex items-center justify-center gap-2 text-left">
                <UserAvatar
                  name={user.nombre}
                  userId={user.id}
                  foto={user.foto}
                  companyId={company.id}
                  size="lg"
                  className="border-2 border-[var(--cistek-accent)]"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-amber-700 dark:text-yellow-400">
                    {user.nombre}
                  </div>
                  <small className="block truncate text-[10px] font-medium uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    {user.role}
                  </small>
                </div>
              </div>
            )}
          </div>

          {/* .nav-scroll */}
          <nav aria-label="Menú principal" className="cistek-nav-scroll flex-1 space-y-0.5 overflow-y-auto py-2">
            {!isPureGymMember &&
              renderDesktopNavBtn('inicio', 'Dashboard Operativo', LayoutDashboard, 'text-slate-700 dark:text-slate-300')}
            {hasGymAccess &&
              renderDesktopNavBtn(
                'gimnasio',
                isPureGymMember ? 'Mi Gimnasio y Rutinas' : 'Gimnasio & Socios',
                Dumbbell,
                'text-cyan-700 dark:text-cyan-400'
              )}
            {renderDesktopNavBtn('usuario', 'Mi Panel Usuario', UserCircle, 'text-amber-700 dark:text-yellow-400')}

            <button
              type="button"
              title="Personalizar UI"
              onClick={onOpenPreferences}
              className={`mx-2 flex min-h-[36px] w-[calc(100%-1rem)] items-center gap-3 px-3.5 py-1.5 text-[13px] font-bold text-purple-700 transition-colors hover:bg-blue-600 hover:text-white dark:text-purple-400 ${
                isFloatingBento ? 'rounded-2xl' : isAnaliticoDash ? 'rounded-r-lg rounded-l-none border-l-4 border-transparent' : 'rounded-lg'
              } ${isCompactRail ? 'justify-center px-0' : ''}`}
            >
              <Paintbrush className="h-4 w-4 shrink-0" />
              {!isCompactRail && <span className="truncate">Personalizar UI</span>}
            </button>

            <div className="my-1.5 border-b border-slate-200 dark:border-white/10" />

            {navItems
              .filter((i) => !['inicio', 'gimnasio', 'usuario', 'contabilidad', 'admin', 'actualizaciones'].includes(i.key))
              .map((item) => renderDesktopNavBtn(item.key, item.label, item.icon, item.pcColorClass))}

            {(hasAccountingAccess || (isAdmin && cMods.configuracion) || canManageUpdates) && (
              <>
                <div className="my-1.5 border-b border-slate-200 dark:border-white/10" />
                {hasAccountingAccess &&
                  renderDesktopNavBtn(
                    'contabilidad',
                    canSessionsOnly ? 'Sesiones y Salidas' : 'Contabilidad',
                    BookOpen,
                    'text-emerald-700 dark:text-emerald-400'
                  )}
                {isAdmin && cMods.configuracion &&
                  renderDesktopNavBtn('admin', 'Configuración', Settings, 'text-green-700 dark:text-green-400')}
                {canManageUpdates &&
                  renderDesktopNavBtn('actualizaciones', 'Actualizaciones', CloudDownload, 'text-sky-700 dark:text-sky-400')}
              </>
            )}

            <div className="my-1.5 border-b border-slate-200 dark:border-white/10" />

            <button
              type="button"
              title="Soporte HelpDesk"
              onClick={onOpenHelpdesk}
              className={`mx-2 flex min-h-[36px] w-[calc(100%-1rem)] items-center gap-3 px-3.5 py-1.5 text-[13px] font-bold text-teal-700 transition-colors hover:bg-blue-600 hover:text-white dark:text-teal-400 ${
                isFloatingBento ? 'rounded-2xl' : isAnaliticoDash ? 'rounded-r-lg rounded-l-none border-l-4 border-transparent' : 'rounded-lg'
              } ${isCompactRail ? 'justify-center px-0' : ''}`}
            >
              <Headset className="h-4 w-4 shrink-0" />
              {!isCompactRail && (
                <span className="truncate">
                  {company.id === 'master' ? 'Bandeja HelpDesk' : 'Soporte CISTek'}
                </span>
              )}
            </button>
          </nav>

          {/* .nav-footer (compact to maximize visible menu items) */}
          <div className="shrink-0 space-y-1.5 border-t border-slate-200 p-2.5 dark:border-white/10">
            {!isCompactRail && <PWAInstallButton />}
            {isCompactRail ? (
              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'}
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (POS táctil)'}
                  onClick={onToggleFullscreen}
                  className={`flex h-9 w-9 items-center justify-center transition-colors ${
                    isFullscreen
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                      : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-400'
                  } ${isFloatingBento ? 'rounded-2xl' : 'rounded-lg'}`}
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                {onToggleKioskLock && (isAdmin || kioskLocked) && (
                  <button
                    type="button"
                    title={kioskLocked ? 'Desbloquear Pantalla (Modo Kiosco)' : 'Bloquear Pantalla (Modo Kiosco)'}
                    onClick={onToggleKioskLock}
                    className={`flex h-9 w-9 items-center justify-center transition-colors ${
                      kioskLocked
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-400'
                    } ${isFloatingBento ? 'rounded-2xl' : 'rounded-lg'}`}
                  >
                    {kioskLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                  </button>
                )}
                <button
                  type="button"
                  title="Tomar Break"
                  onClick={onOpenBreak}
                  className={`flex h-9 w-9 items-center justify-center text-amber-700 transition-colors hover:bg-amber-500/10 dark:text-amber-400 ${
                    isFloatingBento ? 'rounded-2xl' : 'rounded-lg'
                  }`}
                >
                  <Coffee className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div
                className={`grid gap-1 ${
                  onToggleKioskLock && (isAdmin || kioskLocked) ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                <button
                  type="button"
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'}
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (POS táctil)'}
                  onClick={onToggleFullscreen}
                  className={`flex min-h-[34px] items-center justify-center gap-1 px-1.5 text-[11px] font-bold transition-colors ${
                    isFullscreen
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                      : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-400'
                  } ${isFloatingBento ? 'rounded-xl' : 'rounded-lg'}`}
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5 shrink-0" /> : <Maximize2 className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{isFullscreen ? 'Salir' : 'Pantalla'}</span>
                </button>
                {onToggleKioskLock && (isAdmin || kioskLocked) && (
                  <button
                    type="button"
                    title={kioskLocked ? 'Desbloquear Pantalla (Modo Kiosco)' : 'Bloquear Pantalla (Modo Kiosco)'}
                    onClick={onToggleKioskLock}
                    className={`flex min-h-[34px] items-center justify-center gap-1 px-1.5 text-[11px] font-bold transition-colors ${
                      kioskLocked
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-400'
                    } ${isFloatingBento ? 'rounded-xl' : 'rounded-lg'}`}
                  >
                    {kioskLocked ? <Lock className="h-3.5 w-3.5 shrink-0" /> : <Unlock className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">Kiosco</span>
                  </button>
                )}
                <button
                  type="button"
                  title="Tomar Break"
                  onClick={onOpenBreak}
                  className={`flex min-h-[34px] items-center justify-center gap-1 px-1.5 text-[11px] font-bold text-amber-700 transition-colors hover:bg-amber-500/10 dark:text-amber-400 ${
                    isFloatingBento ? 'rounded-xl' : 'rounded-lg'
                  }`}
                >
                  <Coffee className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Break</span>
                </button>
              </div>
            )}
            <button
              type="button"
              title="Cerrar Sesión"
              onClick={onLogout}
              className={`flex min-h-[38px] w-full items-center justify-center gap-2 bg-red-600 px-3 text-xs font-bold text-white transition-colors hover:bg-red-700 ${
                isFloatingBento ? 'rounded-2xl' : 'rounded-lg'
              }`}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!isCompactRail && <span>Salida</span>}
            </button>
            <div
              title={`Versión actual: v${getBundledAppVersion()}`}
              className="text-center font-mono text-[10px] leading-none tracking-wide text-slate-500 dark:text-slate-500"
            >
              {isCompactRail ? `v${getBundledAppVersion().split('.').slice(0, 2).join('.')}` : `v${getBundledAppVersion()}`}
            </div>
          </div>
        </aside>
      )}
    </>
  );
};
