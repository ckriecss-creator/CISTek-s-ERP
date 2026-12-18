import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Mail,
  Palette,
  PauseCircle,
  Plus,
  Shield,
  Store,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Utensils,
} from 'lucide-react';
import { apiRequest, buildUploadUrl, uploadFile } from '../lib/api';
import { syncSubscriptionToCloud } from '../lib/cloudMirror';
import type {
  AuditEntry,
  ModulePermissions,
  PublicCompany,
  PublicUser,
  SystemConfig,
  UserPuesto,
  UserRole,
} from '../types/erp';

interface AdminModuleProps {
  company: PublicCompany;
  user: PublicUser;
  sys: SystemConfig;
  auditoria: AuditEntry[];
  onCompanyUpdated: (partial: Partial<PublicCompany>) => void;
  notify: (title: string, msg: string) => void;
}

const DEFAULT_MODS: ModulePermissions = {
  archivos: true,
  punto_venta: true,
  restaurante: true,
  contabilidad: false,
  configuracion: false,
  ventas: true,
  inventario_compras: false,
};

const PUESTO_LABELS: Record<UserPuesto, string> = {
  admin: 'Admin General',
  general: 'Usuario General',
  tienda_ventas: 'Tienda · Solo Ventas',
  tienda_inventario: 'Tienda · Inventario / Compras',
  restaurante_mesero: 'Restaurante · Mesero',
  restaurante_cocina: 'Restaurante · Cocina',
  restaurante_caja: 'Restaurante · Caja',
};

const isActivityRented = (c: PublicCompany, key: 'punto_venta' | 'restaurante', todayStr: string): boolean => {
  if (c.id === 'master') return true;
  const sub = c.rentas?.[key];
  if (sub) {
    if (!sub.activo) return false;
    if (sub.vencimiento && sub.vencimiento < todayStr) return false;
    return true;
  }
  return Boolean(c.modulos?.[key]);
};

export const AdminModule: React.FC<AdminModuleProps> = ({
  company,
  user,
  sys,
  auditoria,
  onCompanyUpdated,
  notify,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const isMasterCreator = company.id === 'master' && user.role === 'creador';
  const isCkriecsSuperAdmin =
    isMasterCreator && user.correo?.trim().toLowerCase() === 'ckriecss@gmail.com';
  const hasRentedPos = isActivityRented(company, 'punto_venta', todayStr);
  const hasRentedRest = isActivityRented(company, 'restaurante', todayStr);

  // Users CRUD
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [uEditId, setUEditId] = useState('');
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<UserRole>('usuario/ventas');
  const [uPuesto, setUPuesto] = useState<UserPuesto>(() =>
    hasRentedPos ? 'tienda_ventas' : hasRentedRest ? 'restaurante_mesero' : 'general'
  );
  const [uPhone, setUPhone] = useState('');
  const [uAddress, setUAddress] = useState('');
  const [uMods, setUMods] = useState<ModulePermissions>(() => ({
    ...DEFAULT_MODS,
    punto_venta: hasRentedPos,
    ventas: hasRentedPos,
    restaurante: hasRentedRest,
  }));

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

  const [compEditId, setCompEditId] = useState('');
  const [compName, setCompName] = useState('');
  const [compRfc, setCompRfc] = useState('');
  const [compEmail, setCompEmail] = useState('');
  const [compPass, setCompPass] = useState('');
  const [compStorageMb, setCompStorageMb] = useState('500');
  const [compExpiry, setCompExpiry] = useState('2027-12-31');
  const [compMods, setCompMods] = useState<ModulePermissions>({
    archivos: true,
    punto_venta: true,
    restaurante: true,
    contabilidad: true,
    configuracion: true,
  });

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
    setURole('usuario/ventas');
    setUPuesto(hasRentedPos ? 'tienda_ventas' : hasRentedRest ? 'restaurante_mesero' : 'general');
    setUPhone('');
    setUAddress('');
    setUMods({
      ...DEFAULT_MODS,
      punto_venta: hasRentedPos,
      ventas: hasRentedPos,
      restaurante: hasRentedRest,
    });
  };

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const sanitizedMods: ModulePermissions = {
        ...uMods,
        punto_venta: hasRentedPos ? Boolean(uMods.punto_venta) : false,
        ventas: hasRentedPos ? Boolean(uMods.ventas) : false,
        inventario_compras: hasRentedPos ? Boolean(uMods.inventario_compras) : false,
        restaurante: hasRentedRest ? Boolean(uMods.restaurante) : false,
      };
      const updated = await apiRequest<PublicUser[]>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          idOriginal: uEditId || undefined,
          nombre: uName,
          correo: uEmail,
          password: uPass || undefined,
          role: uRole,
          puesto: uPuesto,
          telefono: uPhone,
          direccion: uAddress,
          modulos: sanitizedMods,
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

  const saveMasterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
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
          modulos: compMods,
        }),
      });
      setMasterCompanies(updated);
      setCompEditId('');
      setCompName('');
      setCompRfc('');
      setCompEmail('');
      setCompPass('');
      notify('Empresa Guardada', 'Catálogo de empresas actualizado.');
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

  const updateCompanyRenta = async (
    targetCompanyId: string,
    payload: {
      actividad: 'punto_venta' | 'restaurante';
      activo?: boolean;
      meses?: number;
      dias?: number;
      vencimiento?: string;
      plan?: string;
      precioMensual?: number;
    }
  ) => {
    try {
      const res = await apiRequest<{ updated: PublicCompany; companies: PublicCompany[] }>(
        `/api/master/companies/${encodeURIComponent(targetCompanyId)}/renta`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setMasterCompanies(res.companies);
      void syncSubscriptionToCloud(res.updated);
      const actLabel = payload.actividad === 'punto_venta' ? 'Tienda / POS' : 'Restaurante';
      const sub = res.updated.rentas?.[payload.actividad];
      notify(
        `Renta ${actLabel} Actualizada`,
        `${res.updated.nombre}: ${sub?.activo ? 'Activa' : 'Suspendida'}${sub?.vencimiento ? ` · Vence ${sub.vencimiento}` : ''}`
      );
    } catch (err) {
      notify('Error de Renta', (err as Error).message);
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
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Actividades rentadas:
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${
                    hasRentedPos
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'bg-slate-200 text-slate-500 line-through dark:bg-slate-800'
                  }`}
                >
                  <Store className="h-3 w-3" />
                  Tienda / POS
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold ${
                    hasRentedRest
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-slate-200 text-slate-500 line-through dark:bg-slate-800'
                  }`}
                >
                  <Utensils className="h-3 w-3" />
                  Restaurante
                </span>
                {hasRentedPos && hasRentedRest && (
                  <span className="ml-auto text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    Rentas independientes
                  </span>
                )}
              </div>

              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Perfil Rápido ({PUESTO_LABELS[uPuesto]})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {hasRentedPos && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setURole('usuario/ventas');
                          setUPuesto('tienda_ventas');
                          setUMods({
                            archivos: true,
                            punto_venta: true,
                            restaurante: false,
                            contabilidad: false,
                            configuracion: false,
                            ventas: true,
                            inventario_compras: false,
                          });
                        }}
                        className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-500/20 dark:text-blue-400"
                      >
                        Solo Ventas (Tienda)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setURole('user');
                          setUPuesto('tienda_inventario');
                          setUMods({
                            archivos: true,
                            punto_venta: true,
                            restaurante: false,
                            contabilidad: false,
                            configuracion: false,
                            ventas: false,
                            inventario_compras: true,
                          });
                        }}
                        className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                      >
                        Inventario / Compras
                      </button>
                    </>
                  )}
                  {hasRentedRest && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setURole('user');
                          setUPuesto('restaurante_mesero');
                          setUMods({
                            archivos: false,
                            punto_venta: false,
                            restaurante: true,
                            contabilidad: false,
                            configuracion: false,
                            ventas: false,
                            inventario_compras: false,
                          });
                        }}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300"
                      >
                        Mesero / Atención
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setURole('user');
                          setUPuesto('restaurante_cocina');
                          setUMods({
                            archivos: false,
                            punto_venta: false,
                            restaurante: true,
                            contabilidad: false,
                            configuracion: false,
                            ventas: false,
                            inventario_compras: false,
                          });
                        }}
                        className="rounded-lg border border-orange-500/40 bg-orange-500/10 px-2 py-1 text-[11px] font-semibold text-orange-600 hover:bg-orange-500/20 dark:text-orange-300"
                      >
                        Cocina / Preparación
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setURole('usuario/ventas');
                          setUPuesto('restaurante_caja');
                          setUMods({
                            archivos: true,
                            punto_venta: false,
                            restaurante: true,
                            contabilidad: false,
                            configuracion: false,
                            ventas: false,
                            inventario_compras: false,
                          });
                        }}
                        className="rounded-lg border border-pink-500/40 bg-pink-500/10 px-2 py-1 text-[11px] font-semibold text-pink-600 hover:bg-pink-500/20 dark:text-pink-300"
                      >
                        Caja Restaurante
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setURole('admin');
                      setUPuesto('admin');
                      setUMods({
                        archivos: true,
                        punto_venta: hasRentedPos,
                        restaurante: hasRentedRest,
                        contabilidad: true,
                        configuracion: true,
                        ventas: hasRentedPos,
                        inventario_compras: hasRentedPos,
                      });
                    }}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  >
                    Admin General
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    ['ventas', 'Realizar Ventas (Tienda)', !hasRentedPos],
                    ['inventario_compras', 'Ingresar Inventario / Compras', !hasRentedPos],
                    ['punto_venta', 'Módulo Punto de Venta', !hasRentedPos],
                    ['restaurante', 'Restaurante (Mesas/Cocina/Caja)', !hasRentedRest],
                    ['archivos', 'Archivos', false],
                    ['contabilidad', 'Contabilidad', false],
                    ['configuracion', 'Admin / Configuración', false],
                  ] as const
                ).map(([key, label, disabled]) => (
                  <label
                    key={key}
                    className={`flex min-h-[32px] items-center gap-2 ${
                      disabled ? 'cursor-not-allowed opacity-45' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={!disabled && Boolean(uMods[key])}
                      onChange={(e) =>
                        setUMods((prev) => {
                          const next = { ...prev, [key]: e.target.checked };
                          if (
                            hasRentedPos &&
                            (key === 'ventas' || key === 'inventario_compras') &&
                            e.target.checked
                          ) {
                            next.punto_venta = true;
                          }
                          return next;
                        })
                      }
                    />
                    <span>
                      {label}
                      {disabled && (
                        <span className="ml-1 block text-[10px] text-amber-600 dark:text-amber-400">
                          No contratado — requiere renta
                        </span>
                      )}
                    </span>
                  </label>
                ))}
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
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-medium text-slate-500">
                    {u.puesto && (
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {PUESTO_LABELS[u.puesto] || u.puesto}
                      </span>
                    )}
                    {u.role === 'creador' || u.role === 'admin' ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Admin General</span>
                    ) : (
                      <>
                        {u.modulos?.punto_venta && u.modulos?.ventas !== false && (
                          <span className="text-blue-600 dark:text-blue-400">Ventas Tienda</span>
                        )}
                        {u.modulos?.punto_venta && u.modulos?.inventario_compras && (
                          <span className="text-amber-600 dark:text-amber-400">Inventario/Compras</span>
                        )}
                        {u.modulos?.restaurante && (
                          <span className="text-rose-600 dark:text-rose-400">Restaurante</span>
                        )}
                      </>
                    )}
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
                      setUPuesto(
                        u.puesto ||
                          (u.role === 'admin' || u.role === 'creador'
                            ? 'admin'
                            : u.modulos?.restaurante && !u.modulos?.punto_venta
                            ? 'restaurante_mesero'
                            : 'tienda_ventas')
                      );
                      setUPhone(u.telefono || '');
                      setUAddress(u.direccion || '');
                      setUMods({
                        ...DEFAULT_MODS,
                        ...(u.modulos || {}),
                        punto_venta: hasRentedPos ? (u.modulos?.punto_venta ?? false) : false,
                        restaurante: hasRentedRest ? (u.modulos?.restaurante ?? false) : false,
                        ventas: hasRentedPos ? (u.modulos?.ventas ?? true) : false,
                        inventario_compras: hasRentedPos
                          ? (u.modulos?.inventario_compras ?? (u.role === 'admin' || u.role === 'creador'))
                          : false,
                      });
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Editar</span>
                  </button>
                  {u.role !== 'creador' && u.id !== user.id && (
                    <button
                      type="button"
                      onClick={() => deleteEmployee(u)}
                      title="Eliminar usuario"
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-red-200 bg-white text-red-500 hover:bg-red-50 dark:border-red-900/40 dark:bg-slate-900 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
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
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Estado de Licencia</h2>
          </div>
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs text-slate-500">Empresa: {company.nombre}</div>
            <div className="mt-1 font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
              Vence: {company.vencimiento}
            </div>
            <div className="mt-1 text-xs text-slate-500">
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
                <div className="flex flex-wrap items-center gap-3 text-xs sm:col-span-3">
                  {(
                    [
                      ['punto_venta', 'POS'],
                      ['restaurante', 'Restaurante'],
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

          {/* EXCLUSIVE SUBSCRIPTION APPROVAL & TIME CONTROL FOR ckriecss@gmail.com */}
          {isCkriecsSuperAdmin && (
            <div className="rounded-2xl border border-emerald-500/40 bg-white p-5 dark:bg-slate-900">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CalendarClock className="h-5 w-5" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Aprobación y Asignación de Tiempos (Exclusivo ckriecss@gmail.com)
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

                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5 text-xs dark:border-slate-800">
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

                          {/* Independent Rentas per Activity (Tienda/POS vs Restaurante) */}
                          <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-3 md:grid-cols-2 dark:border-slate-800">
                            {(
                              [
                                ['punto_venta', 'Renta Tienda / Punto de Venta', Store, 'sky'],
                                ['restaurante', 'Renta Restaurante (Mesas/Cocina)', Utensils, 'rose'],
                              ] as const
                            ).map(([actKey, actTitle, ActIcon, tone]) => {
                              const sub = c.rentas?.[actKey];
                              const activeFlag = sub ? sub.activo : Boolean(c.modulos?.[actKey]);
                              const subExp = sub?.vencimiento || c.vencimiento;
                              const subExpired = Boolean(activeFlag && subExp && subExp < todayStr);
                              const bothActive =
                                Boolean(c.rentas?.punto_venta?.activo ?? c.modulos?.punto_venta) &&
                                Boolean(c.rentas?.restaurante?.activo ?? c.modulos?.restaurante);
                              return (
                                <div
                                  key={`${c.id}-${actKey}`}
                                  className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                                      <ActIcon
                                        className={`h-4 w-4 ${
                                          tone === 'sky' ? 'text-sky-500' : 'text-rose-500'
                                        }`}
                                      />
                                      <span>{actTitle}</span>
                                    </div>
                                    <span
                                      className={`font-mono text-[10px] font-bold ${
                                        !activeFlag
                                          ? 'text-slate-400'
                                          : subExpired
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-emerald-600 dark:text-emerald-400'
                                      }`}
                                    >
                                      {!activeFlag ? 'NO ACTIVA' : subExpired ? 'VENCIDA' : 'ACTIVA'}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 font-mono text-[11px] text-slate-500">
                                    <span>
                                      {sub?.plan || (activeFlag ? 'Plan Estándar' : 'Sin contratar')} · Vence:{' '}
                                      <strong>{subExp}</strong>
                                    </span>
                                    {bothActive && (
                                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                        Pago independiente
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateCompanyRenta(c.id, {
                                          actividad: actKey,
                                          activo: !activeFlag,
                                        })
                                      }
                                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                        activeFlag
                                          ? 'border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
                                          : 'bg-emerald-600 text-white'
                                      }`}
                                    >
                                      {activeFlag ? 'Suspender' : 'Activar'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateCompanyRenta(c.id, {
                                          actividad: actKey,
                                          activo: true,
                                          meses: 1,
                                          plan: 'Mensualidad (1 Mes)',
                                        })
                                      }
                                      className="rounded-lg bg-blue-600/10 px-2.5 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-600/20 dark:text-blue-400"
                                    >
                                      +1 Mes
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateCompanyRenta(c.id, {
                                          actividad: actKey,
                                          activo: true,
                                          meses: 12,
                                          plan: 'Anualidad (12 Meses)',
                                        })
                                      }
                                      className="rounded-lg bg-amber-600/15 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-600/25 dark:text-amber-300"
                                    >
                                      +1 Año
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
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
