import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  Dumbbell,
  Edit3,
  Gamepad2,
  KeyRound,
  Layers,
  Mail,
  Monitor,
  Palette,
  PauseCircle,
  Plus,
  Shield,
  Store,
  Trash2,
  Unlink,
  Upload,
  UserPlus,
  Users,
  UserX,
  Utensils,
  Volume2,
  Wrench,
} from 'lucide-react';
import { apiRequest, buildUploadUrl, uploadFile } from '../lib/api';
import { syncSubscriptionToCloud } from '../lib/cloudMirror';
import {
  PRESET_EXTRA_AREAS,
  getActiveAreasSummary,
  slugifyAreaId,
} from '../lib/businessAreas';
import { TailscaleConfigSection } from '../components/TailscaleConfigSection';
import { ServerPromoteSection } from '../components/ServerPromoteSection';
import { SessionAuditPanel } from '../components/SessionAuditPanel';
import { UserAvatar } from '../components/UserAvatar';
import {
  DEFAULT_ALERT_SOUND_ID,
  DEFAULT_CALENDAR_SOUND_ID,
  DEFAULT_CHAT_SOUND_ID,
  DEFAULT_NOTIF_DURATION_SEC,
  SOUND_CATALOG,
  playCatalogSound,
  readAudioFileAsDataUrl,
} from '../lib/soundCatalog';
import {
  COLOR_THEMES,
  DASHBOARD_PRESETS,
  DEFAULT_GLOBAL_UI,
  SEASONAL_THEMES,
  detectMexicoHolidayTheme,
} from '../lib/themes';
import type {
  AuditEntry,
  BreakStatus,
  ColorThemeId,
  CompanyRentConfig,
  CustomAreaDef,
  CustomSoundEntry,
  DashboardLayoutId,
  GlobalUiConfig,
  ModulePermissions,
  PublicCompany,
  PublicUser,
  RentActivityMode,
  SeasonalThemeId,
  SessionLogEntry,
  SystemConfig,
  UserPreferences,
  UserRole,
} from '../types/erp';

interface AdminModuleProps {
  company: PublicCompany;
  user: PublicUser;
  sys: SystemConfig;
  auditoria: AuditEntry[];
  sesionesLog?: SessionLogEntry[];
  onlineUsers?: string[];
  breaks?: Record<string, BreakStatus>;
  globalUi?: GlobalUiConfig;
  onGlobalUiUpdated?: (cfg: GlobalUiConfig) => void;
  onSavePrefs?: (prefs: UserPreferences) => Promise<void>;
  onCompanyUpdated: (partial: Partial<PublicCompany>) => void;
  notify: (title: string, msg: string) => void;
}

const DEFAULT_MODS: ModulePermissions = {
  archivos: true,
  punto_venta: true,
  restaurante: true,
  gimnasio: false,
  contabilidad: false,
  configuracion: false,
  auditoria_sesiones: false,
  ventas: true,
  inventario_compras: false,
  restaurante_meseros: true,
  restaurante_cocina: false,
  restaurante_caja: true,
  gimnasio_coach: false,
  gimnasio_cliente: false,
};

export const AdminModule: React.FC<AdminModuleProps> = ({
  company,
  user,
  sys,
  auditoria,
  sesionesLog = [],
  onlineUsers = [],
  breaks = {},
  globalUi,
  onGlobalUiUpdated,
  onSavePrefs,
  onCompanyUpdated,
  notify,
}) => {
  const isMasterCreator = company.id === 'master' && user.role === 'creador';
  const isCkriecsSuperAdmin =
    isMasterCreator &&
    ['ckriecss@gmail.com', 'ckriecs@gmail.com'].includes(user.correo?.trim().toLowerCase() || '');

  const allowPos = Boolean(company.modulos?.punto_venta);
  const allowRest = Boolean(company.modulos?.restaurante);
  const allowGym = Boolean(company.modulos?.gimnasio || company.renta?.gimnasio?.activa);
  const activeCompanyExtraAreas = (company.areas_personalizadas || []).filter(
    (a) => a.activa && a.id && a.nombre
  );
  const companyRentMode: RentActivityMode =
    company.renta?.modo ||
    (allowPos && allowRest && allowGym
      ? 'personalizada'
      : allowPos && allowRest
      ? 'ambas'
      : allowGym && !allowPos && !allowRest
      ? 'gimnasio'
      : allowRest
      ? 'restaurante'
      : 'tienda');

  // Users CRUD
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [uEditId, setUEditId] = useState('');
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<UserRole>('usuario/ventas');
  const [uPhone, setUPhone] = useState('');
  const [uAddress, setUAddress] = useState('');
  const [uMods, setUMods] = useState<ModulePermissions>(() => ({
    ...DEFAULT_MODS,
    punto_venta: allowPos,
    ventas: allowPos,
    inventario_compras: false,
    restaurante: allowRest,
    restaurante_meseros: allowRest,
    restaurante_cocina: false,
    restaurante_caja: allowRest,
    gimnasio: allowGym,
    gimnasio_coach: allowGym,
    gimnasio_cliente: false,
  }));

  // Notification Duration & 20-Sound Catalog Configuration
  const [notifDuration, setNotifDuration] = useState<number>(
    user.prefs?.notif_duration ?? DEFAULT_NOTIF_DURATION_SEC
  );
  const [alertSound, setAlertSound] = useState<string>(
    user.prefs?.alert_sound || DEFAULT_ALERT_SOUND_ID
  );
  const [calendarSound, setCalendarSound] = useState<string>(
    user.prefs?.calendar_sound || DEFAULT_CALENDAR_SOUND_ID
  );
  const [chatSound, setChatSound] = useState<string>(
    user.prefs?.chat_sound || DEFAULT_CHAT_SOUND_ID
  );
  const [customSounds, setCustomSounds] = useState<Record<string, CustomSoundEntry>>(
    user.prefs?.custom_sounds || {}
  );
  const [dashboardFinalizedMode, setDashboardFinalizedMode] = useState<'auto' | 'manual'>(
    sys.dashboard_finalized_mode || 'auto'
  );
  const [dashboardFinalizedRetentionMinutes, setDashboardFinalizedRetentionMinutes] =
    useState<number>(sys.dashboard_finalized_retention_minutes ?? 1440);
  const [tasksEnableProgressPct, setTasksEnableProgressPct] = useState<boolean>(
    sys.tasks_enable_progress_pct !== false
  );
  const [savingSounds, setSavingSounds] = useState(false);

  useEffect(() => {
    setDashboardFinalizedMode(sys.dashboard_finalized_mode || 'auto');
    setDashboardFinalizedRetentionMinutes(sys.dashboard_finalized_retention_minutes ?? 1440);
    setTasksEnableProgressPct(sys.tasks_enable_progress_pct !== false);
  }, [
    sys.dashboard_finalized_mode,
    sys.dashboard_finalized_retention_minutes,
    sys.tasks_enable_progress_pct,
  ]);

  // Branding & Sys Config
  const [colorBg, setColorBg] = useState(sys.color_bg || '#0f172a');
  const [colorPanel, setColorPanel] = useState(sys.color_panel || '#1e293b');
  const [colorAccent, setColorAccent] = useState(sys.color_accent || '#2563eb');
  const [cleanHour, setCleanHour] = useState(sys.hora_limpieza || '23:59');

  // Internal renewal key
  const [renewKey, setRenewKey] = useState('');

  // Master SuperAdmin: Keys & Companies & Subscriptions
  const [masterCompanies, setMasterCompanies] = useState<PublicCompany[]>([]);
  const [customSubDays, setCustomSubDays] = useState<Record<string, string>>({});
  const [customSubDate, setCustomSubDate] = useState<Record<string, string>>({});
  const [keyEmail, setKeyEmail] = useState('');
  const [keyMonths, setKeyMonths] = useState('1');
  const [generatedKey, setGeneratedKey] = useState('');

  // Master Creator Global UI (7 Dashboards, 10 Color Themes, Mexico Holiday Themes)
  const effectiveInitUi = globalUi || DEFAULT_GLOBAL_UI;
  const [uiDashLayout, setUiDashLayout] = useState<DashboardLayoutId>(effectiveInitUi.dashboardLayout);
  const [uiGlobalColor, setUiGlobalColor] = useState<'' | ColorThemeId>(
    effectiveInitUi.globalColorTheme || ''
  );
  const [uiForceColor, setUiForceColor] = useState<boolean>(
    Boolean(effectiveInitUi.forceGlobalColorTheme)
  );
  const [uiSeasonalMode, setUiSeasonalMode] = useState<SeasonalThemeId>(effectiveInitUi.seasonalMode);
  const [savingGlobalUi, setSavingGlobalUi] = useState(false);

  useEffect(() => {
    if (!globalUi) return;
    setUiDashLayout(globalUi.dashboardLayout);
    setUiGlobalColor(globalUi.globalColorTheme || '');
    setUiForceColor(Boolean(globalUi.forceGlobalColorTheme));
    setUiSeasonalMode(globalUi.seasonalMode);
  }, [globalUi]);

  const handleSaveGlobalUi = async () => {
    setSavingGlobalUi(true);
    try {
      const updated = await apiRequest<GlobalUiConfig>('/api/master/global-ui', {
        method: 'POST',
        body: JSON.stringify({
          dashboardLayout: uiDashLayout,
          globalColorTheme: uiGlobalColor,
          forceGlobalColorTheme: uiForceColor && Boolean(uiGlobalColor),
          seasonalMode: uiSeasonalMode,
        }),
      });
      onGlobalUiUpdated?.(updated);
      notify(
        'Apariencia Global Aplicada',
        'El dashboard y tema se sincronizaron en todas las empresas y dispositivos conectados.'
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    } finally {
      setSavingGlobalUi(false);
    }
  };

  const detectedHolidayId = detectMexicoHolidayTheme();
  const detectedHolidayName =
    SEASONAL_THEMES.find((s) => s.id === detectedHolidayId)?.nombre || 'Ninguna hoy';

  const [compEditId, setCompEditId] = useState('');
  const [compName, setCompName] = useState('');
  const [compRfc, setCompRfc] = useState('');
  const [compEmail, setCompEmail] = useState('');
  const [compPass, setCompPass] = useState('');
  const [compStorageMb, setCompStorageMb] = useState('500');
  const [compExpiry, setCompExpiry] = useState('2027-12-31');
  const [compRentMode, setCompRentMode] = useState<RentActivityMode>('ambas');
  const [compTiendaMonto, setCompTiendaMonto] = useState('499');
  const [compTiendaPagado, setCompTiendaPagado] = useState(true);
  const [compRestMonto, setCompRestMonto] = useState('499');
  const [compRestPagado, setCompRestPagado] = useState(true);
  const [compGymActiva, setCompGymActiva] = useState(false);
  const [compGymMonto, setCompGymMonto] = useState('499');
  const [compGymPagado, setCompGymPagado] = useState(true);
  const [compMods, setCompMods] = useState<ModulePermissions>({
    archivos: true,
    punto_venta: true,
    restaurante: true,
    gimnasio: false,
    contabilidad: true,
    configuracion: true,
  });
  const [compExtraAreas, setCompExtraAreas] = useState<CustomAreaDef[]>([]);
  const [newExtraName, setNewExtraName] = useState('');
  const [newExtraMonto, setNewExtraMonto] = useState('299');
  const [newExtraIcon, setNewExtraIcon] = useState<CustomAreaDef['icon']>('monitor');

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');

  const loadAdminData = async () => {
    try {
      const list = await apiRequest<PublicUser[]>('/api/admin/users');
      setUsersList(list);
      if (isMasterCreator) {
        const comps = await apiRequest<PublicCompany[]>('/api/master/companies');
        setMasterCompanies(comps);
      }
    } catch {
      // Ignore initial load error
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const resetUserForm = () => {
    setUEditId('');
    setUName('');
    setUEmail('');
    setUPass('');
    setURole(allowPos ? 'usuario/ventas' : 'user');
    setUPhone('');
    setUAddress('');
    setUMods({
      ...DEFAULT_MODS,
      punto_venta: allowPos,
      ventas: allowPos,
      inventario_compras: false,
      restaurante: allowRest,
      restaurante_meseros: allowRest,
      restaurante_cocina: false,
      restaurante_caja: allowRest,
      gimnasio: allowGym,
      gimnasio_coach: allowGym,
      gimnasio_cliente: false,
    });
  };

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<PublicUser[]>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          idOriginal: uEditId || undefined,
          nombre: uName,
          correo: uEmail,
          password: uPass || undefined,
          role: uRole,
          telefono: uPhone,
          direccion: uAddress,
          modulos: uMods,
        }),
      });
      setUsersList(updated);
      resetUserForm();
      notify('Personal Actualizado', 'Usuario y permisos guardados correctamente.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const up = await uploadFile(file);
      await apiRequest('/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({ logo: up.filename }),
      });
      notify('Logo Actualizado', 'Se actualizó el logotipo corporativo.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleUploadSeasonal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const up = await uploadFile(file);
      await apiRequest('/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({ fondo_estacional: up.filename }),
      });
      notify('Fondo Estacional', 'Fondo actualizado para la empresa.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const saveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({
          color_bg: colorBg,
          color_panel: colorPanel,
          color_accent: colorAccent,
          hora_limpieza: cleanHour,
        }),
      });
      notify('Configuración Guardada', 'Preferencias del sistema actualizadas.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const submitInternalRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ vencimiento: string }>('/api/admin/renew-internal', {
        method: 'POST',
        body: JSON.stringify({ key: renewKey }),
      });
      onCompanyUpdated({ vencimiento: res.vencimiento });
      setRenewKey('');
      notify('Licencia Renovada', `Nueva vigencia hasta ${res.vencimiento}`);
    } catch (err) {
      notify('Error de Licencia', (err as Error).message);
    }
  };

  const generateMasterKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ key: string }>('/api/master/generate-key', {
        method: 'POST',
        body: JSON.stringify({ correo: keyEmail, meses: Number(keyMonths) }),
      });
      setGeneratedKey(res.key);
      notify('Key Generada', 'Licencia lista para entregar al cliente.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const buildRentPayload = (
    modo: RentActivityMode,
    tMonto: number,
    tPagado: boolean,
    rMonto: number,
    rPagado: boolean,
    vencimiento: string,
    gActiva = false,
    gMonto = 499,
    gPagado = true
  ): CompanyRentConfig => {
    const tiendaAct = modo === 'tienda' || modo === 'ambas' || (modo === 'personalizada' && compMods.punto_venta);
    const restAct = modo === 'restaurante' || modo === 'ambas' || (modo === 'personalizada' && compMods.restaurante);
    const gymAct = modo === 'gimnasio' || gActiva;
    return {
      modo: gymAct && (tiendaAct || restAct) ? 'personalizada' : modo,
      tienda: {
        activa: tiendaAct,
        monto: tiendaAct ? tMonto : 0,
        pagado: tiendaAct ? tPagado : false,
        vencimiento,
      },
      restaurante: {
        activa: restAct,
        monto: restAct ? rMonto : 0,
        pagado: restAct ? rPagado : false,
        vencimiento,
      },
      gimnasio: {
        activa: gymAct,
        monto: gymAct ? gMonto : 0,
        pagado: gymAct ? gPagado : false,
        vencimiento,
      },
    };
  };

  const saveMasterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const tiendaOn = Boolean(compMods.punto_venta);
      const restOn = Boolean(compMods.restaurante);
      const gymOn = Boolean(compGymActiva || compMods.gimnasio);
      const activeCount = [tiendaOn, restOn, gymOn].filter(Boolean).length;
      const derivedModo: RentActivityMode =
        compExtraAreas.some((a) => a.activa) || (gymOn && activeCount >= 2) || activeCount === 3
          ? 'personalizada'
          : tiendaOn && restOn
          ? 'ambas'
          : gymOn
          ? 'gimnasio'
          : restOn
          ? 'restaurante'
          : 'tienda';
      const renta = buildRentPayload(
        derivedModo,
        Number(compTiendaMonto || 0),
        compTiendaPagado,
        Number(compRestMonto || 0),
        compRestPagado,
        compExpiry,
        gymOn,
        Number(compGymMonto || 0),
        compGymPagado
      );
      const areasExtraBilling: Record<string, { activa: boolean; monto: number; pagado: boolean; vencimiento?: string }> = {};
      for (const a of compExtraAreas) {
        areasExtraBilling[a.id] = {
          activa: a.activa,
          monto: a.activa ? Number(a.monto || 0) : 0,
          pagado: a.activa ? Boolean(a.pagado) : false,
          vencimiento: compExpiry,
        };
      }
      renta.tienda.activa = tiendaOn;
      renta.restaurante.activa = restOn;
      if (renta.gimnasio) renta.gimnasio.activa = gymOn;
      renta.areas_extra = areasExtraBilling;

      const updated = await apiRequest<PublicCompany[]>('/api/master/companies', {
        method: 'POST',
        body: JSON.stringify({
          id: compEditId || undefined,
          nombre: compName,
          rfc: compRfc,
          correo: compEmail,
          password: compPass || undefined,
          almacenaje: Number(compStorageMb || 0),
          vencimiento: compExpiry,
          renta,
          modulos: {
            ...compMods,
            punto_venta: tiendaOn,
            restaurante: restOn,
            gimnasio: gymOn,
            gimnasio_coach: gymOn,
          },
          areas_personalizadas: compExtraAreas,
        }),
      });
      setMasterCompanies(updated);
      setCompEditId('');
      setCompName('');
      setCompRfc('');
      setCompEmail('');
      setCompPass('');
      setCompExtraAreas([]);
      setNewExtraName('');
      notify('Empresa Guardada', 'Catálogo, combinaciones y áreas adicionales actualizados.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const updateCompanySubscription = async (
    targetCompanyId: string,
    payload: {
      status?: 'activo' | 'inactivo';
      meses?: number;
      dias?: number;
      vencimiento?: string;
      plan?: string;
      renta?: CompanyRentConfig;
    }
  ) => {
    try {
      const res = await apiRequest<{ updated: PublicCompany; companies: PublicCompany[] }>(
        `/api/master/companies/${encodeURIComponent(targetCompanyId)}/subscription`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setMasterCompanies(res.companies);
      void syncSubscriptionToCloud(res.updated);
      notify(
        'Suscripción Actualizada',
        `${res.updated.nombre}: ${res.updated.status === 'activo' ? 'Activa' : 'Suspendida'} · Vence ${res.updated.vencimiento}`
      );
    } catch (err) {
      notify('Error de Suscripción', (err as Error).message);
    }
  };

  const handleUploadSoundConfig = async (
    slot: 'alert' | 'calendar' | 'chat',
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const dataUrl = await readAudioFileAsDataUrl(file);
      const nextMap = {
        ...customSounds,
        [slot]: { name: file.name, filename: file.name, dataUrl },
      };
      setCustomSounds(nextMap);
      const val = `custom:${slot}`;
      if (slot === 'alert') setAlertSound(val);
      if (slot === 'calendar') setCalendarSound(val);
      if (slot === 'chat') setChatSound(val);
      playCatalogSound(val, nextMap);
      notify('Audio Cargado', `${file.name} asignado correctamente.`);
    } catch (err) {
      notify('Audio no válido', (err as Error).message);
    }
  };

  const saveSoundAndDurationConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSounds(true);
    try {
      const nextPrefs: UserPreferences = {
        ...(user.prefs || {}),
        notif_duration: notifDuration,
        alert_sound: alertSound,
        calendar_sound: calendarSound,
        chat_sound: chatSound,
        custom_sounds: customSounds,
      };
      if (onSavePrefs) {
        await onSavePrefs(nextPrefs);
      } else {
        await apiRequest('/api/preferences', {
          method: 'POST',
          body: JSON.stringify(nextPrefs),
        });
        notify('Sonidos Guardados', 'Catálogo y duración visible de alertas guardados.');
      }
      await apiRequest('/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({
          default_notif_duration: notifDuration,
          default_alert_sound: alertSound,
          default_calendar_sound: calendarSound,
          default_chat_sound: chatSound,
          dashboard_finalized_mode: dashboardFinalizedMode,
          dashboard_finalized_retention_minutes: dashboardFinalizedRetentionMinutes,
          tasks_enable_progress_pct: tasksEnableProgressPct,
        }),
      });
    } catch (err) {
      notify('Error', (err as Error).message);
    } finally {
      setSavingSounds(false);
    }
  };

  const unlinkUserEmail = async (targetUser: PublicUser) => {
    try {
      const updated = await apiRequest<PublicUser[]>(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}/unlink-email`,
        { method: 'POST' }
      );
      setUsersList(updated);
      notify(
        'Gmail Desvinculado',
        `Se quitó el correo de ${targetUser.nombre}. Seguirá entrando con su usuario y contraseña de empresa.`
      );
    } catch (err) {
      notify('Error al desvincular', (err as Error).message);
    }
  };

  const deactivateEmployee = async (targetUser: PublicUser) => {
    try {
      const updated = await apiRequest<PublicUser[]>(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}/deactivate`,
        { method: 'POST' }
      );
      setUsersList(updated);
      if (uEditId === targetUser.id) resetUserForm();
      notify(
        'Usuario Dado de Baja',
        `${targetUser.nombre} fue dado de baja y su correo quedó desvinculado.`
      );
    } catch (err) {
      notify('Error al dar de baja', (err as Error).message);
    }
  };

  const deleteEmployee = async (targetUser: PublicUser) => {
    try {
      const updated = await apiRequest<PublicUser[]>(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}`,
        { method: 'DELETE' }
      );
      setUsersList(updated);
      if (uEditId === targetUser.id) resetUserForm();
      notify('Usuario Eliminado', `${targetUser.nombre} fue removido de la empresa.`);
    } catch (err) {
      notify('Error al eliminar', (err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      {/* ==========================================
          1. PERSONAL & GMAIL + PERMISSIONS
          ========================================== */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <UserPlus className="h-5 w-5" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {uEditId ? 'Editar Usuario' : 'Alta de Personal'}
              </h2>
            </div>
            {uEditId && (
              <button type="button" onClick={resetUserForm} className="text-xs font-semibold text-blue-600">
                + Nuevo
              </button>
            )}
          </div>

          <form onSubmit={saveEmployee} className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Usuario *"
                value={uName}
                onChange={(e) => setUName(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="password"
                placeholder={uEditId ? 'Nueva contraseña (opcional)' : 'Contraseña *'}
                required={!uEditId}
                value={uPass}
                onChange={(e) => setUPass(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <input
                type="email"
                placeholder="Correo Gmail (permite iniciar sesión con Gmail)"
                value={uEmail}
                onChange={(e) => setUEmail(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                value={uRole}
                onChange={(e) => setURole(e.target.value as UserRole)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="usuario/ventas">Usuario / Ventas</option>
                <option value="repartidor">Repartidor / Entregas (Rutas y Bodegas)</option>
                <option value="user">Usuario General</option>
                <option value="admin">Administrador</option>
                {isMasterCreator && <option value="creador">Creador Master</option>}
              </select>
              <input
                type="text"
                placeholder="Teléfono"
                value={uPhone}
                onChange={(e) => setUPhone(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <input
              type="text"
              placeholder="Dirección"
              value={uAddress}
              onChange={(e) => setUAddress(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Operatividad según Renta de la Empresa
                  </span>
                  <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                    {companyRentMode === 'ambas'
                      ? 'Ambas Actividades Activas (Tienda POS + Restaurante)'
                      : companyRentMode === 'gimnasio'
                      ? 'Solo Gimnasio Rentado (Socios, Rutinas, Coach y APK)'
                      : companyRentMode === 'personalizada'
                      ? 'Múltiples Actividades Activas (Tienda / Rest. / Gimnasio)'
                      : companyRentMode === 'restaurante'
                      ? 'Solo Restaurante Rentado (Meseros, Cocina y Caja Restaurante)'
                      : 'Solo Tienda Rentada (Punto de Venta e Inventario)'}
                  </div>
                </div>
              </div>

              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {allowPos && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('usuario/ventas');
                        setUMods({
                          archivos: true,
                          punto_venta: true,
                          restaurante: false,
                          gimnasio: false,
                          contabilidad: false,
                          configuracion: false,
                          ventas: true,
                          inventario_compras: false,
                          restaurante_meseros: false,
                          restaurante_cocina: false,
                          restaurante_caja: false,
                          gimnasio_coach: false,
                          gimnasio_cliente: false,
                        });
                      }}
                      className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-500/20 dark:text-blue-400"
                    >
                      Tienda: Solo Ventas
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('user');
                        setUMods({
                          archivos: true,
                          punto_venta: true,
                          restaurante: false,
                          gimnasio: false,
                          contabilidad: false,
                          configuracion: false,
                          ventas: false,
                          inventario_compras: true,
                          restaurante_meseros: false,
                          restaurante_cocina: false,
                          restaurante_caja: false,
                          gimnasio_coach: false,
                          gimnasio_cliente: false,
                        });
                      }}
                      className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                    >
                      Tienda: Inventario
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('repartidor');
                        setUMods({
                          archivos: false,
                          punto_venta: true,
                          restaurante: false,
                          gimnasio: false,
                          contabilidad: false,
                          configuracion: false,
                          ventas: false,
                          inventario_compras: false,
                          repartidor: true,
                          restaurante_meseros: false,
                          restaurante_cocina: false,
                          restaurante_caja: false,
                          gimnasio_coach: false,
                          gimnasio_cliente: false,
                        });
                      }}
                      className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300"
                    >
                      Tienda: Repartidor / Entregas
                    </button>
                  </>
                )}

                {allowRest && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('user');
                        setUMods({
                          archivos: false,
                          punto_venta: false,
                          restaurante: true,
                          gimnasio: false,
                          contabilidad: false,
                          configuracion: false,
                          ventas: false,
                          inventario_compras: false,
                          restaurante_meseros: true,
                          restaurante_cocina: false,
                          restaurante_caja: true,
                          gimnasio_coach: false,
                          gimnasio_cliente: false,
                        });
                      }}
                      className="rounded-lg border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-500/20 dark:text-red-400"
                    >
                      Restaurante: Mesero
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('user');
                        setUMods({
                          archivos: false,
                          punto_venta: false,
                          restaurante: true,
                          gimnasio: false,
                          contabilidad: false,
                          configuracion: false,
                          ventas: false,
                          inventario_compras: false,
                          restaurante_meseros: false,
                          restaurante_cocina: true,
                          restaurante_caja: false,
                          gimnasio_coach: false,
                          gimnasio_cliente: false,
                        });
                      }}
                      className="rounded-lg border border-orange-500/40 bg-orange-500/10 px-2 py-1 text-[11px] font-semibold text-orange-600 hover:bg-orange-500/20 dark:text-orange-400"
                    >
                      Restaurante: Cocina
                    </button>
                  </>
                )}

                {allowGym && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('user');
                        setUMods({
                          archivos: true,
                          punto_venta: false,
                          restaurante: false,
                          gimnasio: true,
                          contabilidad: false,
                          configuracion: false,
                          ventas: false,
                          inventario_compras: false,
                          restaurante_meseros: false,
                          restaurante_cocina: false,
                          restaurante_caja: false,
                          gimnasio_coach: true,
                          gimnasio_cliente: false,
                        });
                      }}
                      className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-600 hover:bg-cyan-500/20 dark:text-cyan-400"
                    >
                      Gimnasio: Coach
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setURole('user');
                        setUMods({
                          archivos: false,
                          punto_venta: false,
                          restaurante: false,
                          gimnasio: true,
                          contabilidad: false,
                          configuracion: false,
                          ventas: false,
                          inventario_compras: false,
                          restaurante_meseros: false,
                          restaurante_cocina: false,
                          restaurante_caja: false,
                          gimnasio_coach: false,
                          gimnasio_cliente: true,
                        });
                      }}
                      className="rounded-lg border border-teal-500/40 bg-teal-500/10 px-2 py-1 text-[11px] font-semibold text-teal-600 hover:bg-teal-500/20 dark:text-teal-400"
                    >
                      Gimnasio: Socio (APK)
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const allExtras: Record<string, boolean> = {};
                    activeCompanyExtraAreas.forEach((a) => {
                      allExtras[a.id] = true;
                    });
                    setURole('admin');
                    setUMods({
                      archivos: true,
                      punto_venta: allowPos,
                      restaurante: allowRest,
                      gimnasio: allowGym,
                      contabilidad: true,
                      configuracion: true,
                      ventas: allowPos,
                      inventario_compras: allowPos,
                      restaurante_meseros: allowRest,
                      restaurante_cocina: allowRest,
                      restaurante_caja: allowRest,
                      gimnasio_coach: allowGym,
                      gimnasio_cliente: false,
                      extra_modulos: allExtras,
                    });
                  }}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  Admin General
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {allowPos && (
                  <>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.ventas)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            ventas: e.target.checked,
                            punto_venta: e.target.checked || Boolean(p.inventario_compras),
                          }))
                        }
                      />
                      <span>Tienda: Realizar Ventas</span>
                    </label>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.inventario_compras)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            inventario_compras: e.target.checked,
                            punto_venta: e.target.checked || Boolean(p.ventas),
                          }))
                        }
                      />
                      <span>Tienda: Inventario / Compras</span>
                    </label>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.repartidor)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            repartidor: e.target.checked,
                            punto_venta: e.target.checked || Boolean(p.ventas) || Boolean(p.inventario_compras),
                          }))
                        }
                      />
                      <span>Tienda: Repartidor / Rutas / Bodegas</span>
                    </label>
                  </>
                )}

                {allowRest && (
                  <>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.restaurante_meseros ?? uMods.restaurante)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            restaurante_meseros: e.target.checked,
                            restaurante:
                              e.target.checked ||
                              Boolean(p.restaurante_cocina) ||
                              Boolean(p.restaurante_caja),
                          }))
                        }
                      />
                      <span>Restaurante: Meseros</span>
                    </label>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.restaurante_cocina)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            restaurante_cocina: e.target.checked,
                            restaurante:
                              e.target.checked ||
                              Boolean(p.restaurante_meseros) ||
                              Boolean(p.restaurante_caja),
                          }))
                        }
                      />
                      <span>Restaurante: Cocina KDS</span>
                    </label>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.restaurante_caja ?? uMods.restaurante)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            restaurante_caja: e.target.checked,
                            restaurante:
                              e.target.checked ||
                              Boolean(p.restaurante_meseros) ||
                              Boolean(p.restaurante_cocina),
                          }))
                        }
                      />
                      <span>Restaurante: Cobro Mesa</span>
                    </label>
                  </>
                )}

                {allowGym && (
                  <>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.gimnasio_coach)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            gimnasio_coach: e.target.checked,
                            gimnasio_cliente: e.target.checked ? false : p.gimnasio_cliente,
                            gimnasio: e.target.checked || Boolean(p.gimnasio_cliente),
                          }))
                        }
                      />
                      <span>Gimnasio: Coach / Staff</span>
                    </label>
                    <label className="flex min-h-[32px] items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(uMods.gimnasio_cliente)}
                        onChange={(e) =>
                          setUMods((p) => ({
                            ...p,
                            gimnasio_cliente: e.target.checked,
                            gimnasio_coach: e.target.checked ? false : p.gimnasio_coach,
                            gimnasio: e.target.checked || Boolean(p.gimnasio_coach),
                          }))
                        }
                      />
                      <span>Gimnasio: Socio (APK)</span>
                    </label>
                  </>
                )}

                <label className="flex min-h-[32px] items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(uMods.archivos)}
                    onChange={(e) => setUMods((p) => ({ ...p, archivos: e.target.checked }))}
                  />
                  <span>Archivos</span>
                </label>
                <label className="flex min-h-[32px] items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(uMods.contabilidad)}
                    onChange={(e) => setUMods((p) => ({ ...p, contabilidad: e.target.checked }))}
                  />
                  <span>Contabilidad</span>
                </label>
                <label className="flex min-h-[32px] items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(uMods.configuracion)}
                    onChange={(e) => setUMods((p) => ({ ...p, configuracion: e.target.checked }))}
                  />
                  <span>Admin / Configuración</span>
                </label>
                <label className="col-span-2 flex min-h-[32px] items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5">
                  <input
                    type="checkbox"
                    checked={Boolean(uMods.auditoria_sesiones)}
                    onChange={(e) =>
                      setUMods((p) => ({ ...p, auditoria_sesiones: e.target.checked }))
                    }
                  />
                  <span className="font-medium text-emerald-700 dark:text-emerald-300">
                    Auditoría: Ver Sesiones y Salidas
                  </span>
                </label>

                {activeCompanyExtraAreas.length > 0 && (
                  <div className="col-span-2 mt-1 border-t border-slate-200 pt-2 dark:border-slate-800">
                    <div className="mb-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      Áreas Adicionales Asignadas a la Empresa
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {activeCompanyExtraAreas.map((area) => (
                        <label key={area.id} className="flex min-h-[32px] items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(uMods.extra_modulos?.[area.id])}
                            onChange={(e) =>
                              setUMods((p) => ({
                                ...p,
                                extra_modulos: {
                                  ...(p.extra_modulos || {}),
                                  [area.id]: e.target.checked,
                                },
                              }))
                            }
                          />
                          <span className="truncate">{area.nombre}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[44px] w-full rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {uEditId ? 'Guardar Cambios de Usuario' : 'Crear Usuario'}
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-7">
          <div className="mb-4 flex items-center gap-2 text-slate-900 dark:text-white">
            <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-bold">Personal Activo ({usersList.length})</h2>
          </div>

          <div className="space-y-2.5 max-h-[440px] overflow-y-auto">
            {usersList.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar name={u.nombre} userId={u.id} foto={u.foto} size="lg" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{u.nombre}</span>
                      <span className="font-mono text-xs text-blue-600 dark:text-blue-400">{u.role}</span>
                    </div>
                  <div className="text-xs text-slate-500">
                    {u.correo ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {u.correo} (Acceso Google activo)
                      </span>
                    ) : (
                      'Sin Gmail asignado'
                    )}{' '}
                    {u.telefono ? `· ${u.telefono}` : ''}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-medium text-slate-500">
                    {u.role === 'creador' || u.role === 'admin' ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Admin General</span>
                    ) : (
                      <>
                        {allowPos && u.modulos?.ventas && (
                          <span className="text-blue-600 dark:text-blue-400">Tienda POS</span>
                        )}
                        {allowPos && u.modulos?.inventario_compras && (
                          <span className="text-amber-600 dark:text-amber-400">Inventario</span>
                        )}
                        {allowRest && u.modulos?.restaurante_meseros && (
                          <span className="text-red-600 dark:text-red-400">Mesero</span>
                        )}
                        {allowRest && u.modulos?.restaurante_cocina && (
                          <span className="text-orange-600 dark:text-orange-400">Cocina</span>
                        )}
                        {allowGym && u.modulos?.gimnasio_coach && (
                          <span className="text-cyan-600 dark:text-cyan-400">Coach Gym</span>
                        )}
                        {allowGym && u.modulos?.gimnasio_cliente && (
                          <span className="text-teal-600 dark:text-teal-400">Socio Gym APK</span>
                        )}
                        {u.modulos?.contabilidad && (
                          <span className="text-indigo-600 dark:text-indigo-400">Contabilidad</span>
                        )}
                        {u.modulos?.auditoria_sesiones && (
                          <span className="text-emerald-600 dark:text-emerald-400">Sesiones</span>
                        )}
                      </>
                    )}
                  </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setUEditId(u.id);
                      setUName(u.nombre);
                      setUEmail(u.correo || '');
                      setUPass('');
                      setURole(u.role);
                      setUPhone(u.telefono || '');
                      setUAddress(u.direccion || '');
                      setUMods({
                        ...DEFAULT_MODS,
                        ...(u.modulos || {}),
                        ventas: u.modulos?.ventas ?? true,
                        inventario_compras: u.modulos?.inventario_compras ?? (u.role === 'admin' || u.role === 'creador'),
                      });
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>
                  {u.role !== 'creador' && Boolean(u.correo?.trim()) && (
                    <button
                      type="button"
                      onClick={() => void unlinkUserEmail(u)}
                      title="Desvincular correo Gmail (mantiene usuario activo)"
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-amber-300 bg-white text-amber-600 hover:bg-amber-50 dark:border-amber-800/60 dark:bg-slate-900 dark:text-amber-400 dark:hover:bg-amber-950/30"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {u.role !== 'creador' && u.id !== user.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => void deactivateEmployee(u)}
                        title="Dar de baja y desvincular correo"
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-orange-300 bg-white text-orange-600 hover:bg-orange-50 dark:border-orange-900/50 dark:bg-slate-900 dark:text-orange-400 dark:hover:bg-orange-950/30"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteEmployee(u)}
                        title="Eliminar usuario"
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-red-200 bg-white text-red-500 hover:bg-red-50 dark:border-red-900/40 dark:bg-slate-900 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==========================================
          2. BRANDING, LOGO & LICENSE RENEWAL
          ========================================== */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="mb-4 flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Palette className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Identidad Corporativa y Sistema
            </h2>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            {sys.logo ? (
              <img
                src={buildUploadUrl(company.id, sys.logo)}
                alt={company.nombre}
                className="h-12 max-w-[140px] object-contain"
              />
            ) : (
              <span className="text-xs text-slate-500">Sin logotipo cargado</span>
            )}
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700">
              <Upload className="h-4 w-4" />
              <span>Subir Logotipo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleUploadLogo} />
            </label>
            {isMasterCreator && (
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-3.5 text-xs font-semibold dark:border-slate-700">
                <Upload className="h-4 w-4" />
                <span>Fondo Estacional</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleUploadSeasonal} />
              </label>
            )}
          </div>

          <form onSubmit={saveBranding} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Fondo</label>
              <input
                type="color"
                value={colorBg}
                onChange={(e) => setColorBg(e.target.value)}
                className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-transparent p-1 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Paneles</label>
              <input
                type="color"
                value={colorPanel}
                onChange={(e) => setColorPanel(e.target.value)}
                className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-transparent p-1 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Acento</label>
              <input
                type="color"
                value={colorAccent}
                onChange={(e) => setColorAccent(e.target.value)}
                className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-transparent p-1 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Limpieza Alertas</label>
              <input
                type="time"
                value={cleanHour}
                onChange={(e) => setCleanHour(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="col-span-2 min-h-[44px] rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 sm:col-span-4"
            >
              Guardar Apariencia y Horario
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="mb-3 flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <KeyRound className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Estado de Licencia y Actividades
            </h2>
          </div>
          <div className="mb-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs text-slate-500">Empresa: {company.nombre}</div>
            <div className="font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
              Vence: {company.vencimiento}
            </div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Actividad:{' '}
              <strong>
                {companyRentMode === 'ambas'
                  ? 'Tienda + Restaurante (Pagos Distintos)'
                  : companyRentMode === 'gimnasio'
                  ? 'Solo Gimnasio'
                  : companyRentMode === 'personalizada'
                  ? 'Múltiples Actividades (Pagos Distintos)'
                  : companyRentMode === 'restaurante'
                  ? 'Solo Restaurante'
                  : 'Solo Tienda (POS)'}
              </strong>
            </div>
            {company.fiscal && (company.fiscal.rfc || company.fiscal.razonSocial) && (
              <div className="rounded-lg border border-slate-200 bg-white p-2 text-[11px] dark:border-slate-800 dark:bg-slate-900">
                <div className="font-bold text-slate-700 dark:text-slate-200">Datos Fiscales</div>
                {company.fiscal.razonSocial && <div>Razón Social: {company.fiscal.razonSocial}</div>}
                {company.fiscal.rfc && <div className="font-mono">RFC: {company.fiscal.rfc}</div>}
                {company.fiscal.regimenFiscal && <div>Régimen: {company.fiscal.regimenFiscal}</div>}
              </div>
            )}
            {company.renta && (
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                {company.renta.tienda?.activa && (
                  <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-2">
                    <div className="font-bold text-blue-600 dark:text-blue-400">Renta Tienda</div>
                    <div className="font-mono tabular-nums">
                      ${company.renta.tienda.monto} · {company.renta.tienda.pagado ? 'Pagado' : 'Pendiente'}
                    </div>
                  </div>
                )}
                {company.renta.restaurante?.activa && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-2">
                    <div className="font-bold text-red-600 dark:text-red-400">Renta Restaurante</div>
                    <div className="font-mono tabular-nums">
                      ${company.renta.restaurante.monto} · {company.renta.restaurante.pagado ? 'Pagado' : 'Pendiente'}
                    </div>
                  </div>
                )}
                {company.renta.gimnasio?.activa && (
                  <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-2">
                    <div className="font-bold text-cyan-600 dark:text-cyan-400">Renta Gimnasio</div>
                    <div className="font-mono tabular-nums">
                      ${company.renta.gimnasio.monto} · {company.renta.gimnasio.pagado ? 'Pagado' : 'Pendiente'}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="text-xs text-slate-500">
              Almacenamiento límite: {company.almacenaje ? `${company.almacenaje} MB` : 'Ilimitado'}
            </div>
          </div>

          {!isMasterCreator && (
            <form onSubmit={submitInternalRenewal} className="space-y-3">
              <input
                type="text"
                required
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                value={renewKey}
                onChange={(e) => setRenewKey(e.target.value.toUpperCase())}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-center font-mono text-sm font-bold uppercase dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="min-h-[44px] w-full rounded-xl bg-amber-600 text-sm font-semibold text-white hover:bg-amber-700"
              >
                Canjear Key de Renovación
              </button>
            </form>
          )}
        </div>
      </section>

      {/* ==========================================
          2B. ALERTAS VISIBLES (10s DEFAULT) Y CATÁLOGO DE 20 SONIDOS
          ========================================== */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Bell className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Sonidos de Alertas (Catálogo de 20 Sonidos) y Visibilidad Windows / Android
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Default visible: 10 seg
          </span>
        </div>

        <form onSubmit={saveSoundAndDurationConfig} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Tiempo Visible de Notificaciones en Windows y Android
            </label>
            <select
              value={String(notifDuration)}
              onChange={(e) => setNotifDuration(Number(e.target.value))}
              className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="5">5 segundos</option>
              <option value="10">10 segundos (Default para todas las notificaciones)</option>
              <option value="15">15 segundos</option>
              <option value="20">20 segundos</option>
              <option value="30">30 segundos</option>
              <option value="60">60 segundos</option>
              <option value="0">Mantener fija hasta cerrar manualmente</option>
            </select>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Aplica a banners visibles en Windows EXE, Web y notificaciones en pantalla bloqueada Android.
            </p>
          </div>

          {(
            [
              ['alert', 'Sonido Default: Generador de Alertas', alertSound, setAlertSound],
              ['calendar', 'Sonido Default: Alertas de Calendario', calendarSound, setCalendarSound],
              ['chat', 'Sonido Default: Mensajes y Chat', chatSound, setChatSound],
            ] as const
          ).map(([slot, title, val, setter]) => (
            <div
              key={slot}
              className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {title}
                </label>
                {customSounds[slot] && (
                  <span className="max-w-[140px] truncate text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    PC: {customSounds[slot].name}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={val}
                  onChange={(e) => setter(e.target.value)}
                  className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  {customSounds[slot] && (
                    <option value={`custom:${slot}`}>
                      Audio Propio ({customSounds[slot].name})
                    </option>
                  )}
                  {SOUND_CATALOG.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nombre}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => playCatalogSound(val, customSounds)}
                  className="inline-flex h-[42px] shrink-0 items-center gap-1 rounded-lg border border-blue-500/40 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-600 dark:text-blue-400"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Probar</span>
                </button>
                <label className="inline-flex h-[42px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <Upload className="h-3.5 w-3.5" />
                  <span>PC</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.ogg,.m4a"
                    className="hidden"
                    onChange={(e) => void handleUploadSoundConfig(slot, e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>
          ))}

          {/* Retención de avisos finalizados en Dashboard Principal */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
            <label className="mb-1.5 block text-xs font-semibold text-slate-800 dark:text-slate-100">
              Tiempo Activo de Avisos Finalizados en Dashboard Principal
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={dashboardFinalizedMode}
                onChange={(e) => {
                  const nextMode = e.target.value as 'auto' | 'manual';
                  setDashboardFinalizedMode(nextMode);
                  if (nextMode === 'auto' && dashboardFinalizedRetentionMinutes === -1) {
                    setDashboardFinalizedRetentionMinutes(1440);
                  }
                }}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="auto">Automático (por tiempo)</option>
                <option value="manual">Manual (personalizado)</option>
              </select>
              <select
                value={
                  [0, 15, 30, 60, 360, 720, 1440, 2880, 10080, -1].includes(
                    dashboardFinalizedRetentionMinutes
                  )
                    ? String(dashboardFinalizedRetentionMinutes)
                    : 'custom'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v !== 'custom') setDashboardFinalizedRetentionMinutes(Number(v));
                }}
                className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="0">Ocultar de inmediato al finalizar</option>
                <option value="15">15 minutos</option>
                <option value="30">30 minutos</option>
                <option value="60">1 hora</option>
                <option value="360">6 horas</option>
                <option value="720">12 horas</option>
                <option value="1440">24 horas (Default)</option>
                <option value="2880">48 horas (2 días)</option>
                <option value="10080">7 días</option>
                <option value="-1">Mantener siempre visibles</option>
                {![0, 15, 30, 60, 360, 720, 1440, 2880, 10080, -1].includes(
                  dashboardFinalizedRetentionMinutes
                ) && <option value="custom">Personalizado ({dashboardFinalizedRetentionMinutes} min)</option>}
              </select>
            </div>
            {dashboardFinalizedMode === 'manual' && dashboardFinalizedRetentionMinutes !== -1 && (
              <div className="mt-2 flex items-center gap-2">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Minutos exactos:
                </label>
                <input
                  type="number"
                  min={0}
                  max={43200}
                  value={Math.max(0, dashboardFinalizedRetentionMinutes)}
                  onChange={(e) =>
                    setDashboardFinalizedRetentionMinutes(
                      Math.max(0, Math.min(43200, Number(e.target.value) || 0))
                    )
                  }
                  className="h-9 w-28 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                />
                <span className="text-[11px] text-slate-500">min</span>
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Aplica a Alertas, Actividades, Agendas y Tareas finalizadas. Al vencer solo se ocultan
              del dashboard principal; permanecen intactas en el historial de los usuarios
              involucrados (propio, emisor y asignado).
            </p>
          </div>

          {/* Porcentaje de avance opcional en Tareas */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <label className="mb-1.5 block text-xs font-semibold text-slate-800 dark:text-slate-100">
              Seguimiento de Avance en Tareas (Propias y Asignadas)
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-emerald-200 bg-white p-2.5 text-xs dark:border-emerald-900/50 dark:bg-slate-900">
              <input
                type="checkbox"
                checked={tasksEnableProgressPct}
                onChange={(e) => setTasksEnableProgressPct(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-600"
              />
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Permitir porcentaje de avance manual (0% – 100%)
              </span>
            </label>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {tasksEnableProgressPct
                ? 'Activado: los usuarios pueden registrar avance porcentual o marcar "Trabajando", y concluir manualmente con "Finalizar".'
                : 'Desactivado: las tareas solo mostrarán el estado "Trabajando" hasta que el usuario aplique manualmente "Finalizar".'}
            </p>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingSounds}
              className="min-h-[44px] w-full rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {savingSounds ? 'Guardando Configuración...' : 'Guardar Sonidos, Tareas y Dashboard'}
            </button>
          </div>
        </form>
      </section>

      {/* ==========================================
          2b. SERVIDOR PRINCIPAL, TAILSCALE, IP MANUAL Y QR (PC / ANDROID)
          ========================================== */}
      <ServerPromoteSection company={company} notify={notify} />
      <TailscaleConfigSection company={company} notify={notify} />

      {/* ==========================================
          3. MASTER SUPERADMIN PANEL
          ========================================== */}
      {isMasterCreator && (
        <section className="space-y-6 rounded-2xl border border-amber-500/40 bg-amber-50/30 p-5 dark:bg-amber-950/10">
          <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
            <Shield className="h-5 w-5" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Panel Maestro Multi-Empresa (Creador General)
            </h2>
          </div>

          {/* GLOBAL UI: 7 Dashboards, 10 Color Themes & Mexico Holiday Themes */}
          <div className="space-y-5 rounded-2xl border border-blue-500/35 bg-white p-5 shadow-xs dark:border-blue-500/30 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Control Global: 7 Dashboards, 10 Temas y Fechas de México
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Solo el Creador puede aplicar estos cambios en tiempo real a todas las empresas y dispositivos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingGlobalUi}
                onClick={() => void handleSaveGlobalUi()}
                className="min-h-[40px] rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60"
              >
                {savingGlobalUi ? 'Aplicando...' : 'Aplicar a Todas las Empresas'}
              </button>
            </div>

            {/* 7 Dashboards Grid */}
            <div>
              <div className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                1. Selecciona el Dashboard Global (7 distribuciones)
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {DASHBOARD_PRESETS.map((preset) => {
                  const active = uiDashLayout === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setUiDashLayout(preset.id)}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                        active
                          ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/25 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {preset.nombre}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {preset.etiqueta}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {preset.descripcion}
                      </p>
                      <span className="mt-1.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                        Ideal: {preset.idealPara}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Global Color Theme & Mexico Holiday Themes */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  2. Tema de Color Global (10 opciones)
                </div>
                <select
                  value={uiGlobalColor}
                  onChange={(e) => setUiGlobalColor(e.target.value as '' | ColorThemeId)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="">Permitir que cada usuario elija libremente</option>
                  {COLOR_THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre} — {t.descripcion}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    disabled={!uiGlobalColor}
                    checked={uiForceColor && Boolean(uiGlobalColor)}
                    onChange={(e) => setUiForceColor(e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  <span>Forzar este color en todos los usuarios y empresas (sin permitir cambio individual)</span>
                </label>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <span>3. Temas Especiales de Fechas de México</span>
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    Hoy: {detectedHolidayName}
                  </span>
                </div>
                <select
                  value={uiSeasonalMode}
                  onChange={(e) => setUiSeasonalMode(e.target.value as SeasonalThemeId)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="auto">Automático por calendario de México (Patrias, Muertos, Navidad, Año Nuevo...)</option>
                  <option value="none">Desactivado (solo tema de color normal)</option>
                  {SEASONAL_THEMES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.emoji} {s.nombre} ({s.fechas})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Al seleccionar una festividad o modo automático, todos los equipos muestran los colores y banner conmemorativo al instante.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Key Generator */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
              <h3 className="mb-3 text-sm font-bold">Generador de Keys de Licencia</h3>
              <form onSubmit={generateMasterKey} className="space-y-3">
                <input
                  type="email"
                  required
                  placeholder="Correo de la empresa destino"
                  value={keyEmail}
                  onChange={(e) => setKeyEmail(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="Meses de vigencia"
                  value={keyMonths}
                  onChange={(e) => setKeyMonths(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="min-h-[44px] w-full rounded-xl bg-amber-600 text-sm font-semibold text-white hover:bg-amber-700"
                >
                  Generar Licencia Única
                </button>
              </form>
              {generatedKey && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 p-3 dark:bg-emerald-950/30">
                  <span className="truncate font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {generatedKey}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(generatedKey);
                      notify('Copiada', 'Key copiada al portapapeles.');
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Companies CRUD */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold">Empresas Registradas ({masterCompanies.length})</h3>
                {compEditId && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompEditId('');
                      setCompName('');
                      setCompEmail('');
                      setCompPass('');
                      setCompExtraAreas([]);
                    }}
                    className="text-xs font-semibold text-blue-600"
                  >
                    + Nueva Empresa
                  </button>
                )}
              </div>

              <form onSubmit={saveMasterCompany} className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder="Nombre Empresa *"
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="email"
                  required
                  placeholder="Correo Gmail *"
                  value={compEmail}
                  onChange={(e) => setCompEmail(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="password"
                  required={!compEditId}
                  placeholder={compEditId ? 'Clave (opcional)' : 'Clave Empresa *'}
                  value={compPass}
                  onChange={(e) => setCompPass(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  placeholder="RFC"
                  value={compRfc}
                  onChange={(e) => setCompRfc(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  placeholder="Cuota MB (0=ilimitado)"
                  value={compStorageMb}
                  onChange={(e) => setCompStorageMb(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="date"
                  value={compExpiry}
                  onChange={(e) => setCompExpiry(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:col-span-3 dark:border-slate-800 dark:bg-slate-950">
                  <div>
                    <div className="font-semibold text-slate-700 dark:text-slate-200">
                      Combinación Libre de Módulos (elige 1, 2, las 3 o agrega áreas nuevas)
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Combina exactamente lo que solicita cada empresa (ej. Tienda + Gimnasio, Tienda + Restaurante + Gimnasio, Cyber o Videojuegos).
                    </p>
                  </div>

                  {/* Quick combination chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['Solo Tienda', true, false, false],
                        ['Solo Rest.', false, true, false],
                        ['Solo Gym', false, false, true],
                        ['Tienda + Rest.', true, true, false],
                        ['Tienda + Gym', true, false, true],
                        ['Rest. + Gym', false, true, true],
                        ['Las 3 Áreas', true, true, true],
                      ] as const
                    ).map(([label, t, r, g]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setCompGymActiva(g);
                          setCompRentMode(
                            t && r && !g ? 'ambas' : g && !t && !r ? 'gimnasio' : r && !t && !g ? 'restaurante' : t && !r && !g ? 'tienda' : 'personalizada'
                          );
                          setCompMods((p) => ({
                            ...p,
                            punto_venta: t,
                            restaurante: r,
                            gimnasio: g,
                          }));
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Independent core toggles */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 font-semibold transition-colors ${
                      compMods.punto_venta
                        ? 'border-blue-500/60 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900'
                    }`}>
                      <input
                        type="checkbox"
                        checked={Boolean(compMods.punto_venta)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCompRentMode('personalizada');
                          setCompMods((p) => ({ ...p, punto_venta: checked }));
                        }}
                      />
                      <Store className="h-4 w-4 shrink-0" />
                      <span>Tienda POS</span>
                    </label>

                    <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 font-semibold transition-colors ${
                      compMods.restaurante
                        ? 'border-red-500/60 bg-red-500/10 text-red-700 dark:text-red-300'
                        : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900'
                    }`}>
                      <input
                        type="checkbox"
                        checked={Boolean(compMods.restaurante)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCompRentMode('personalizada');
                          setCompMods((p) => ({ ...p, restaurante: checked }));
                        }}
                      />
                      <Utensils className="h-4 w-4 shrink-0" />
                      <span>Restaurante</span>
                    </label>

                    <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 font-semibold transition-colors ${
                      compGymActiva || compMods.gimnasio
                        ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                        : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900'
                    }`}>
                      <input
                        type="checkbox"
                        checked={Boolean(compGymActiva || compMods.gimnasio)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCompGymActiva(checked);
                          setCompRentMode('personalizada');
                          setCompMods((p) => ({ ...p, gimnasio: checked }));
                        }}
                      />
                      <Dumbbell className="h-4 w-4 shrink-0" />
                      <span>Gimnasio</span>
                    </label>
                  </div>

                  {/* Billing per active core module */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {compMods.punto_venta && (
                      <div className="flex items-center gap-2 rounded-lg border border-blue-500/30 bg-white p-2 dark:bg-slate-900">
                        <Store className="h-4 w-4 shrink-0 text-blue-600" />
                        <input
                          type="number"
                          value={compTiendaMonto}
                          onChange={(e) => setCompTiendaMonto(e.target.value)}
                          placeholder="$ Tienda"
                          className="h-8 w-20 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <label className="flex items-center gap-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={compTiendaPagado}
                            onChange={(e) => setCompTiendaPagado(e.target.checked)}
                          />
                          <span>Pagada</span>
                        </label>
                      </div>
                    )}
                    {compMods.restaurante && (
                      <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-white p-2 dark:bg-slate-900">
                        <Utensils className="h-4 w-4 shrink-0 text-red-600" />
                        <input
                          type="number"
                          value={compRestMonto}
                          onChange={(e) => setCompRestMonto(e.target.value)}
                          placeholder="$ Rest."
                          className="h-8 w-20 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <label className="flex items-center gap-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={compRestPagado}
                            onChange={(e) => setCompRestPagado(e.target.checked)}
                          />
                          <span>Pagado</span>
                        </label>
                      </div>
                    )}
                    {(compGymActiva || compMods.gimnasio) && (
                      <div className="flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-white p-2 dark:bg-slate-900">
                        <Dumbbell className="h-4 w-4 shrink-0 text-cyan-500" />
                        <input
                          type="number"
                          value={compGymMonto}
                          onChange={(e) => setCompGymMonto(e.target.value)}
                          placeholder="$ Gym"
                          className="h-8 w-20 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <label className="flex items-center gap-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={compGymPagado}
                            onChange={(e) => setCompGymPagado(e.target.checked)}
                          />
                          <span>Pagado</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Future / Custom Areas (Cyber, Videojuegos, Taller, etc.) */}
                  <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        Áreas Adicionales / Futuras (Cyber, Videojuegos, Taller u otras)
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {PRESET_EXTRA_AREAS.map((preset) => {
                          const exists = compExtraAreas.some((a) => a.id === preset.id);
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              disabled={exists}
                              onClick={() =>
                                setCompExtraAreas((prev) =>
                                  prev.some((a) => a.id === preset.id) ? prev : [...prev, { ...preset }]
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-500/20 disabled:opacity-40 dark:text-indigo-300"
                            >
                              {preset.icon === 'monitor' ? (
                                <Monitor className="h-3 w-3" />
                              ) : preset.icon === 'gamepad' ? (
                                <Gamepad2 className="h-3 w-3" />
                              ) : (
                                <Wrench className="h-3 w-3" />
                              )}
                              <span>+ {preset.nombre}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={newExtraName}
                        onChange={(e) => setNewExtraName(e.target.value)}
                        placeholder="Otra área personalizada (ej. Lavandería, Billar)..."
                        className="h-8 min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <select
                        value={newExtraIcon || 'layers'}
                        onChange={(e) => setNewExtraIcon(e.target.value as CustomAreaDef['icon'])}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="monitor">PC / Cyber</option>
                        <option value="gamepad">Videojuegos</option>
                        <option value="wrench">Taller</option>
                        <option value="layers">General</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        value={newExtraMonto}
                        onChange={(e) => setNewExtraMonto(e.target.value)}
                        placeholder="$ Mes"
                        className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const cleanName = newExtraName.trim();
                          if (!cleanName) return;
                          const areaId = slugifyAreaId(cleanName);
                          setCompExtraAreas((prev) => {
                            if (prev.some((a) => a.id === areaId)) return prev;
                            return [
                              ...prev,
                              {
                                id: areaId,
                                nombre: cleanName,
                                icon: newExtraIcon || 'layers',
                                monto: Math.max(0, Number(newExtraMonto || 0)),
                                pagado: true,
                                activa: true,
                              },
                            ];
                          });
                          setNewExtraName('');
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Agregar</span>
                      </button>
                    </div>

                    {compExtraAreas.length > 0 && (
                      <div className="space-y-1.5">
                        {compExtraAreas.map((area) => (
                          <div
                            key={area.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/25 bg-white px-2.5 py-1.5 dark:bg-slate-900"
                          >
                            <label className="flex items-center gap-2 font-semibold">
                              <input
                                type="checkbox"
                                checked={area.activa}
                                onChange={(e) =>
                                  setCompExtraAreas((prev) =>
                                    prev.map((x) =>
                                      x.id === area.id ? { ...x, activa: e.target.checked } : x
                                    )
                                  )
                                }
                              />
                              <Layers className="h-3.5 w-3.5 text-indigo-500" />
                              <span>{area.nombre}</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                value={area.monto ?? 0}
                                onChange={(e) =>
                                  setCompExtraAreas((prev) =>
                                    prev.map((x) =>
                                      x.id === area.id
                                        ? { ...x, monto: Number(e.target.value || 0) }
                                        : x
                                    )
                                  )
                                }
                                className="h-7 w-16 rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                              />
                              <label className="flex items-center gap-1 text-[10px]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(area.pagado)}
                                  onChange={(e) =>
                                    setCompExtraAreas((prev) =>
                                      prev.map((x) =>
                                        x.id === area.id ? { ...x, pagado: e.target.checked } : x
                                      )
                                    )
                                  }
                                />
                                <span>Pagado</span>
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setCompExtraAreas((prev) => prev.filter((x) => x.id !== area.id))
                                }
                                className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs sm:col-span-3">
                  {(
                    [
                      ['archivos', 'Archivos'],
                      ['contabilidad', 'Contabilidad'],
                      ['configuracion', 'Admin'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={compMods[k]}
                        onChange={(e) => setCompMods((p) => ({ ...p, [k]: e.target.checked }))}
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                  <button
                    type="submit"
                    className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{compEditId ? 'Actualizar' : 'Crear Empresa'}</span>
                  </button>
                </div>
              </form>

              <div className="max-h-52 space-y-2 overflow-y-auto">
                {masterCompanies.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-bold">
                        <Building2 className="h-3.5 w-3.5 text-blue-600" />
                        <span>{c.nombre}</span>
                        <span className="font-mono text-[10px] font-medium text-blue-600 dark:text-blue-400">
                          {getActiveAreasSummary({
                            tienda: Boolean(c.modulos?.punto_venta || c.renta?.tienda?.activa),
                            restaurante: Boolean(c.modulos?.restaurante || c.renta?.restaurante?.activa),
                            gimnasio: Boolean(c.modulos?.gimnasio || c.renta?.gimnasio?.activa),
                            extras: c.areas_personalizadas,
                          })}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {c.correo} · Vence: {c.vencimiento}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCompEditId(c.id);
                          setCompName(c.nombre);
                          setCompRfc(c.rfc || '');
                          setCompEmail(c.correo);
                          setCompStorageMb(String(c.almacenaje || 0));
                          setCompExpiry(c.vencimiento);
                          setCompMods(c.modulos);
                          setCompExtraAreas(
                            Array.isArray(c.areas_personalizadas) ? c.areas_personalizadas : []
                          );
                          const mode =
                            c.renta?.modo ||
                            (c.modulos?.punto_venta && c.modulos?.restaurante
                              ? 'ambas'
                              : c.modulos?.gimnasio
                              ? 'gimnasio'
                              : c.modulos?.restaurante
                              ? 'restaurante'
                              : 'tienda');
                          setCompRentMode(mode);
                          setCompTiendaMonto(String(c.renta?.tienda?.monto ?? 499));
                          setCompTiendaPagado(c.renta?.tienda?.pagado ?? Boolean(c.modulos?.punto_venta));
                          setCompRestMonto(String(c.renta?.restaurante?.monto ?? 499));
                          setCompRestPagado(c.renta?.restaurante?.pagado ?? Boolean(c.modulos?.restaurante));
                          setCompGymActiva(Boolean(c.modulos?.gimnasio || c.renta?.gimnasio?.activa));
                          setCompGymMonto(String(c.renta?.gimnasio?.monto ?? 499));
                          setCompGymPagado(c.renta?.gimnasio?.pagado ?? Boolean(c.modulos?.gimnasio));
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-blue-600 hover:bg-blue-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {c.id !== 'master' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/master/companies/${c.id}`, { method: 'DELETE' });
                            setMasterCompanies((p) => p.filter((x) => x.id !== c.id));
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* EXCLUSIVE SUBSCRIPTION APPROVAL & TIME CONTROL FOR CREATOR SUPERADMINS */}
          {isCkriecsSuperAdmin && (
            <div className="rounded-2xl border border-emerald-500/40 bg-white p-5 dark:bg-slate-900">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CalendarClock className="h-5 w-5" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Aprobación y Asignación de Tiempos (Creador Master)
                  </h3>
                </div>
                <span className="font-mono text-xs text-slate-500">
                  {masterCompanies.filter((c) => c.id !== 'master').length} empresa(s) cliente
                </span>
              </div>

              {masterCompanies.filter((c) => c.id !== 'master').length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Aún no hay empresas externas o pruebas Google registradas.
                </p>
              ) : (
                <div className="space-y-3">
                  {masterCompanies
                    .filter((c) => c.id !== 'master')
                    .map((c) => {
                      const todayMs = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00`).getTime();
                      const expMs = c.vencimiento ? new Date(`${c.vencimiento}T00:00:00`).getTime() : todayMs;
                      const daysLeft = Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
                      const isSuspended = c.status === 'inactivo';
                      return (
                        <div
                          key={`sub-${c.id}`}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900 dark:text-white">{c.nombre}</span>
                                <span
                                  className={`font-mono text-xs font-bold ${
                                    isSuspended
                                      ? 'text-red-600 dark:text-red-400'
                                      : daysLeft < 0
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {isSuspended ? 'SUSPENDIDA' : daysLeft < 0 ? 'VENCIDA' : 'ACTIVA'}
                                </span>
                                {c.plan && (
                                  <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                                    · {c.plan}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-xs text-slate-500">
                                {c.correo} · Vence: <strong>{c.vencimiento}</strong> (
                                {daysLeft >= 0 ? `${daysLeft} días restantes` : `hace ${Math.abs(daysLeft)} días`})
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {isSuspended ? (
                                <button
                                  type="button"
                                  onClick={() => updateCompanySubscription(c.id, { status: 'activo' })}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Aceptar / Activar</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => updateCompanySubscription(c.id, { status: 'inactivo' })}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 text-xs font-semibold text-red-600 hover:bg-red-500/20 dark:text-red-400"
                                >
                                  <PauseCircle className="h-3.5 w-3.5" />
                                  <span>Suspender</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  updateCompanySubscription(c.id, {
                                    meses: 1,
                                    plan: 'Mensualidad (1 Mes)',
                                    status: 'activo',
                                  })
                                }
                                className="min-h-[34px] rounded-lg bg-blue-600/10 px-2.5 text-xs font-semibold text-blue-600 hover:bg-blue-600/20 dark:text-blue-400"
                              >
                                +1 Mes
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCompanySubscription(c.id, {
                                    meses: 3,
                                    plan: 'Trimestral (3 Meses)',
                                    status: 'activo',
                                  })
                                }
                                className="min-h-[34px] rounded-lg bg-blue-600/10 px-2.5 text-xs font-semibold text-blue-600 hover:bg-blue-600/20 dark:text-blue-400"
                              >
                                +3 Meses
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCompanySubscription(c.id, {
                                    meses: 6,
                                    plan: 'Semestral (6 Meses)',
                                    status: 'activo',
                                  })
                                }
                                className="min-h-[34px] rounded-lg bg-blue-600/10 px-2.5 text-xs font-semibold text-blue-600 hover:bg-blue-600/20 dark:text-blue-400"
                              >
                                +6 Meses
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCompanySubscription(c.id, {
                                    meses: 12,
                                    plan: 'Anualidad (12 Meses)',
                                    status: 'activo',
                                  })
                                }
                                className="min-h-[34px] rounded-lg bg-amber-600/15 px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-600/25 dark:text-amber-300"
                              >
                                +1 Año (Anual)
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              Modalidad y Pagos Distintos:
                            </span>
                            {(
                              [
                                ['tienda', 'Solo Tienda'],
                                ['restaurante', 'Solo Restaurante'],
                                ['gimnasio', 'Solo Gimnasio'],
                                ['ambas', 'Tienda + Rest.'],
                              ] as const
                            ).map(([m, lbl]) => {
                              const posAct = Boolean(c.renta?.tienda?.activa ?? c.modulos?.punto_venta);
                              const restAct = Boolean(c.renta?.restaurante?.activa ?? c.modulos?.restaurante);
                              const gymAct = Boolean(c.renta?.gimnasio?.activa ?? c.modulos?.gimnasio);
                              const currentMode: RentActivityMode =
                                c.renta?.modo ||
                                (posAct && restAct && gymAct
                                  ? 'personalizada'
                                  : posAct && restAct
                                  ? 'ambas'
                                  : gymAct && !posAct && !restAct
                                  ? 'gimnasio'
                                  : restAct
                                  ? 'restaurante'
                                  : 'tienda');
                              return (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => {
                                    const nextRenta = buildRentPayload(
                                      m,
                                      c.renta?.tienda?.monto ?? 499,
                                      c.renta?.tienda?.pagado ?? true,
                                      c.renta?.restaurante?.monto ?? 499,
                                      c.renta?.restaurante?.pagado ?? true,
                                      c.vencimiento,
                                      m === 'gimnasio',
                                      c.renta?.gimnasio?.monto ?? 499,
                                      c.renta?.gimnasio?.pagado ?? true
                                    );
                                    void updateCompanySubscription(c.id, { renta: nextRenta });
                                  }}
                                  className={`h-7 rounded-lg px-2 text-[11px] font-semibold ${
                                    currentMode === m
                                      ? 'bg-blue-600 text-white'
                                      : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => {
                                const posAct = Boolean(c.renta?.tienda?.activa ?? c.modulos?.punto_venta);
                                const restAct = Boolean(c.renta?.restaurante?.activa ?? c.modulos?.restaurante);
                                const gymAct = !Boolean(c.renta?.gimnasio?.activa ?? c.modulos?.gimnasio);
                                const nextModo: RentActivityMode =
                                  gymAct && (posAct || restAct)
                                    ? 'personalizada'
                                    : gymAct
                                    ? 'gimnasio'
                                    : posAct && restAct
                                    ? 'ambas'
                                    : restAct
                                    ? 'restaurante'
                                    : 'tienda';
                                const nextRenta: CompanyRentConfig = {
                                  modo: nextModo,
                                  tienda: {
                                    activa: posAct,
                                    monto: posAct ? (c.renta?.tienda?.monto ?? 499) : 0,
                                    pagado: posAct ? (c.renta?.tienda?.pagado ?? true) : false,
                                    vencimiento: c.vencimiento,
                                  },
                                  restaurante: {
                                    activa: restAct,
                                    monto: restAct ? (c.renta?.restaurante?.monto ?? 499) : 0,
                                    pagado: restAct ? (c.renta?.restaurante?.pagado ?? true) : false,
                                    vencimiento: c.vencimiento,
                                  },
                                  gimnasio: {
                                    activa: gymAct,
                                    monto: gymAct ? (c.renta?.gimnasio?.monto ?? 499) : 0,
                                    pagado: gymAct ? (c.renta?.gimnasio?.pagado ?? true) : false,
                                    vencimiento: c.vencimiento,
                                  },
                                };
                                void updateCompanySubscription(c.id, { renta: nextRenta });
                              }}
                              className={`h-7 rounded-lg px-2 text-[11px] font-semibold ${
                                c.renta?.gimnasio?.activa || c.modulos?.gimnasio
                                  ? 'bg-emerald-600 text-white'
                                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                              }`}
                            >
                              {c.renta?.gimnasio?.activa || c.modulos?.gimnasio ? 'Gym: Activo' : '+ Gimnasio'}
                            </button>
                            {c.renta?.tienda?.activa && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRenta = {
                                    ...c.renta!,
                                    tienda: { ...c.renta!.tienda, pagado: !c.renta!.tienda.pagado },
                                  };
                                  void updateCompanySubscription(c.id, { renta: nextRenta });
                                }}
                                className={`h-7 rounded-lg px-2 font-mono text-[11px] font-bold ${
                                  c.renta.tienda.pagado
                                    ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-600/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                Tienda ${c.renta.tienda.monto}: {c.renta.tienda.pagado ? 'Pagada' : 'Pendiente'}
                              </button>
                            )}
                            {c.renta?.restaurante?.activa && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRenta = {
                                    ...c.renta!,
                                    restaurante: {
                                      ...c.renta!.restaurante,
                                      pagado: !c.renta!.restaurante.pagado,
                                    },
                                  };
                                  void updateCompanySubscription(c.id, { renta: nextRenta });
                                }}
                                className={`h-7 rounded-lg px-2 font-mono text-[11px] font-bold ${
                                  c.renta.restaurante.pagado
                                    ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-600/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                Rest. ${c.renta.restaurante.monto}:{' '}
                                {c.renta.restaurante.pagado ? 'Pagado' : 'Pendiente'}
                              </button>
                            )}
                            {c.renta?.gimnasio?.activa && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRenta = {
                                    ...c.renta!,
                                    gimnasio: {
                                      ...c.renta!.gimnasio!,
                                      pagado: !c.renta!.gimnasio!.pagado,
                                    },
                                  };
                                  void updateCompanySubscription(c.id, { renta: nextRenta });
                                }}
                                className={`h-7 rounded-lg px-2 font-mono text-[11px] font-bold ${
                                  c.renta.gimnasio.pagado
                                    ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-600/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                Gimnasio ${c.renta.gimnasio.monto}:{' '}
                                {c.renta.gimnasio.pagado ? 'Pagado' : 'Pendiente'}
                              </button>
                            )}
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800">
                            <input
                              type="number"
                              min="1"
                              placeholder="Días (+N)"
                              value={customSubDays[c.id] || ''}
                              onChange={(e) =>
                                setCustomSubDays((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                              className="h-8 w-24 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const d = Number(customSubDays[c.id] || 0);
                                if (d > 0) {
                                  void updateCompanySubscription(c.id, { dias: d, status: 'activo' });
                                  setCustomSubDays((prev) => ({ ...prev, [c.id]: '' }));
                                }
                              }}
                              className="h-8 rounded-lg bg-slate-800 px-2.5 text-xs font-semibold text-white dark:bg-slate-700"
                            >
                              Sumar Días
                            </button>
                            <input
                              type="date"
                              value={customSubDate[c.id] || c.vencimiento}
                              onChange={(e) =>
                                setCustomSubDate((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const dt = customSubDate[c.id] || c.vencimiento;
                                if (dt) {
                                  void updateCompanySubscription(c.id, {
                                    vencimiento: dt,
                                    plan: 'Vigencia Personalizada',
                                    status: 'activo',
                                  });
                                }
                              }}
                              className="h-8 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white"
                            >
                              Fijar Fecha
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ==========================================
          4. AUDITORÍA & MANTENIMIENTO
          ========================================== */}
      <SessionAuditPanel
        entries={sesionesLog}
        users={usersList}
        onlineUsers={onlineUsers}
        breaks={breaks}
        title="Control de Sesiones, Cierres y Salidas"
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Activity className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Bitácora de Auditoría Operativa
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Filtrar auditoría..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/chat/clear-general', { method: 'POST' });
                notify('Chat General Vaciado', 'Se eliminó el historial público.');
              }}
              className="min-h-[38px] rounded-xl bg-red-600/10 px-3 text-xs font-semibold text-red-600 hover:bg-red-600/20 dark:text-red-400"
            >
              Vaciar Chat General
            </button>
          </div>
        </div>

        <div className="max-h-72 space-y-2 overflow-y-auto">
          {auditoria.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">Sin eventos registrados.</p>
          ) : (
            [...auditoria]
              .reverse()
              .filter(
                (a) =>
                  !auditSearch.trim() ||
                  a.usuario.toLowerCase().includes(auditSearch.toLowerCase()) ||
                  a.accion.toLowerCase().includes(auditSearch.toLowerCase()) ||
                  a.detalle.toLowerCase().includes(auditSearch.toLowerCase())
              )
              .map((a, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{a.usuario}</span> ·{' '}
                    <span className="font-semibold text-blue-600 dark:text-blue-400">{a.accion}</span> —{' '}
                    <span className="text-slate-600 dark:text-slate-300">{a.detalle}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">{a.fecha_hora}</span>
                </div>
              ))
          )}
        </div>
      </section>
    </div>
  );
};
