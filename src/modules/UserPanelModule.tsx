import React, { useRef, useState } from 'react';
import {
  Camera,
  Coffee,
  KeyRound,
  Link2,
  Mail,
  Play,
  Search,
  Trash2,
  Type,
  Wallet,
} from 'lucide-react';
import { apiRequest, buildUploadUrl, uploadFile } from '../lib/api';
import { googleSignIn } from '../lib/googleAuth';
import { FONT_FAMILY_OPTIONS, FONT_SCALE_OPTIONS, type FontScaleId } from '../lib/themes';
import type {
  AccountLedgerEntry,
  AlertItem,
  BreakStatus,
  PublicUser,
  UserPreferences,
  UserRole,
} from '../types/erp';

interface UserPanelModuleProps {
  companyId: string;
  username: string;
  correo?: string;
  foto?: string;
  role: UserRole;
  prefs?: UserPreferences;
  alertas: AlertItem[];
  cuentasEmp: AccountLedgerEntry[];
  breaks: Record<string, BreakStatus>;
  onEmailLinked?: (user: PublicUser) => void;
  onUserUpdated?: (user: PublicUser) => void;
  onSavePrefs?: (prefs: UserPreferences) => Promise<void>;
  notify: (title: string, msg: string) => void;
}

export const UserPanelModule: React.FC<UserPanelModuleProps> = ({
  companyId,
  username,
  correo,
  foto,
  role,
  prefs = {},
  alertas,
  cuentasEmp,
  breaks,
  onEmailLinked,
  onUserUpdated,
  onSavePrefs,
  notify,
}) => {
  const isAdmin = role === 'admin' || role === 'creador';
  const [filterTab, setFilterTab] = useState<'pendientes' | 'finalizadas'>('pendientes');
  const [search, setSearch] = useState('');
  const [breakReason, setBreakReason] = useState('Salida a Comer');
  const [linkingGmail, setLinkingGmail] = useState(false);

  // Profile photo state
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Password change state
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState('');
  const [passMsgOk, setPassMsgOk] = useState(true);

  const [savingTypo, setSavingTypo] = useState(false);

  const myBreak = breaks[username];

  const myTasks = [...alertas].reverse().filter((a) => {
    const destLower = (a.destinatarios || []).map((d) => d.toLowerCase());
    const isDest = destLower.includes(username.toLowerCase()) || destLower.includes('general');
    if (!isDest) return false;
    if (filterTab === 'pendientes' && a.atendido) return false;
    if (filterTab === 'finalizadas' && !a.atendido) return false;
    if (search.trim() && !a.asunto.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const adminAssigned = [...alertas].reverse().filter(
    (a) => a.emisor === username && !(a.destinatarios || []).includes(username)
  );

  const myLedger = [...cuentasEmp].reverse().filter((c) => c.empleado === username);
  const balance = myLedger.reduce(
    (acc, item) => (item.tipo === 'Cargo' ? acc + item.monto : acc - item.monto),
    0
  );

  const startBreak = async () => {
    try {
      await apiRequest('/api/breaks/start', {
        method: 'POST',
        body: JSON.stringify({ motivo: breakReason }),
      });
      notify('Break Iniciado', 'Tu salida ha sido registrada.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const endBreak = async () => {
    try {
      await apiRequest('/api/breaks/end', { method: 'POST' });
      notify('Regreso Registrado', 'Labores reanudadas.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleLinkGmail = async () => {
    setLinkingGmail(true);
    try {
      const { accessToken } = await googleSignIn();
      const res = await apiRequest<{ ok: boolean; user: PublicUser }>('/api/auth/link-my-google', {
        method: 'POST',
        body: JSON.stringify({ googleAccessToken: accessToken }),
      });
      if (onEmailLinked && res.user) onEmailLinked(res.user);
      notify('Gmail Vinculado', `Tu cuenta quedó vinculada a ${res.user?.correo}`);
    } catch (err) {
      notify('Error al vincular', (err as Error).message);
    } finally {
      setLinkingGmail(false);
    }
  };

  const handleProfilePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('Foto de Perfil', 'Selecciona una imagen válida (JPG, PNG, WEBP o GIF).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('Foto de Perfil', 'La imagen debe pesar menos de 5 MB.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const up = await uploadFile(file);
      const filename = (up as { filename?: string; url?: string }).filename ||
        String((up as { url?: string }).url || '').split('/').pop() ||
        '';
      if (!filename) throw new Error('No se recibió el nombre del archivo subido.');
      const res = await apiRequest<{ ok: boolean; user: PublicUser }>('/api/user/profile-photo', {
        method: 'POST',
        body: JSON.stringify({ foto: filename }),
      });
      if (res.user) onUserUpdated?.(res.user);
      notify('Foto de Perfil', 'Tu foto de perfil fue actualizada.');
    } catch (err) {
      notify('Error al subir foto', (err as Error).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemoveProfilePhoto = async () => {
    setUploadingPhoto(true);
    try {
      const res = await apiRequest<{ ok: boolean; user: PublicUser }>('/api/user/profile-photo', {
        method: 'POST',
        body: JSON.stringify({ foto: '' }),
      });
      if (res.user) onUserUpdated?.(res.user);
      notify('Foto de Perfil', 'Foto eliminada.');
    } catch (err) {
      notify('Error', (err as Error).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    if (!curPass.trim() || !newPass.trim()) {
      setPassMsgOk(false);
      setPassMsg('Ingresa tu contraseña actual y la nueva.');
      return;
    }
    if (newPass.trim().length < 6) {
      setPassMsgOk(false);
      setPassMsg('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPass.trim() !== confirmPass.trim()) {
      setPassMsgOk(false);
      setPassMsg('Las contraseñas nuevas no coinciden.');
      return;
    }
    setPassBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; message?: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPass, newPassword: newPass }),
      });
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      setPassMsgOk(true);
      setPassMsg(res.message || 'Contraseña actualizada correctamente.');
      notify('Seguridad', 'Tu contraseña ha sido actualizada.');
    } catch (err) {
      setPassMsgOk(false);
      setPassMsg((err as Error).message || 'No se pudo cambiar la contraseña.');
    } finally {
      setPassBusy(false);
    }
  };

  const handleQuickTypo = async (patch: { font?: string; font_scale?: FontScaleId }) => {
    if (!onSavePrefs) return;
    setSavingTypo(true);
    try {
      await onSavePrefs({ ...prefs, ...patch });
    } catch (err) {
      notify('Error', (err as Error).message);
    } finally {
      setSavingTypo(false);
    }
  };

  const initials = (username || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT: TASKS & ACCOUNT */}
      <div className="space-y-6 lg:col-span-7">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Archivo Personal de Tareas
            </h2>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setFilterTab('pendientes')}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium ${
                  filterTab === 'pendientes'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                Pendientes
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('finalizadas')}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium ${
                  filterTab === 'finalizadas'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                Finalizadas
              </button>
            </div>
          </div>

          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar tarea..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm dark:border-slate-800 dark:bg-slate-950"
            />
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {myTasks.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">Sin tareas en esta categoría.</p>
            ) : (
              myTasks.map((t) => {
                const isWorking = !t.atendido && (t.estado_trabajo === 'trabajando' || Boolean(t.aceptado_por));
                const pct = t.atendido ? 100 : Math.max(0, Math.min(100, t.progreso_pct ?? 0));
                const showPct = (typeof t.progreso_pct === 'number' && t.progreso_pct > 0) || t.permite_progreso === true;
                return (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {t.asunto}
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          t.atendido
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : isWorking
                            ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {t.atendido ? 'Finalizada' : isWorking ? 'Trabajando' : 'Pendiente'}
                      </span>
                    </div>
                    {showPct && (
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all ${
                              t.atendido ? 'bg-emerald-500' : 'bg-blue-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] font-bold text-slate-600 tabular-nums dark:text-slate-300">
                          {pct}%
                        </span>
                      </div>
                    )}
                    <div className="mt-1 text-xs text-slate-500">
                      {t.atendido
                        ? `Finalizada (${t.fecha_fin || t.fecha_creacion} ${t.hora_fin || ''})`
                        : isWorking
                        ? `Trabajando (${t.actualizado_por || t.aceptado_por || username})`
                        : 'Pendiente'}{' '}
                      · De: {t.emisor} · {t.fecha_creacion}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Wallet className="h-4 w-4 text-emerald-600" />
              <span>Estado de Cuenta Personal</span>
            </h2>
            <div className="text-right">
              <span className="block text-[11px] text-slate-500">Saldo pendiente</span>
              <span
                className={`font-mono text-2xl font-bold tabular-nums ${
                  balance > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                ${Math.max(0, balance).toFixed(2)}
              </span>
            </div>
          </div>

          <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
            {myLedger.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Sin movimientos registrados.</p>
            ) : (
              myLedger.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white">{m.concepto}</div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">{m.fecha_hora}</div>
                  </div>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      m.tipo === 'Cargo' ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {m.tipo === 'Cargo' ? '+' : '-'}${m.monto.toFixed(2)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* RIGHT: PROFILE PHOTO, PASSWORD, TYPOGRAPHY, BREAK & MONITOR */}
      <div className="space-y-6 lg:col-span-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Mi Foto de Perfil</span>
          </h2>
          <div className="flex items-center gap-4">
            {foto ? (
              <img
                src={buildUploadUrl(companyId, foto)}
                alt={username}
                className="h-20 w-20 shrink-0 rounded-full border-2 border-[var(--cistek-accent)] object-cover shadow-sm"
              />
            ) : (
              <div
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-[var(--cistek-accent)] text-xl font-extrabold text-white shadow-sm"
                style={{
                  background:
                    'linear-gradient(135deg, var(--cistek-accent) 0%, var(--cistek-accent-hover) 100%)',
                }}
              >
                {initials || 'US'}
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {username}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleProfilePhotoSelected(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>{uploadingPhoto ? 'Subiendo...' : foto ? 'Cambiar Foto' : 'Subir Foto'}</span>
                </button>
                {foto && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => void handleRemoveProfilePhoto()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Quitar</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                PNG, JPG, WEBP o GIF (máx. 5 MB). Se actualiza en tu menú, chat y todos tus registros y movimientos.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Cambiar Contraseña</span>
          </h2>
          <form onSubmit={(e) => void handleChangeOwnPassword(e)} className="space-y-2.5">
            <input
              type="password"
              autoComplete="current-password"
              value={curPass}
              onChange={(e) => setCurPass(e.target.value)}
              placeholder="Contraseña actual"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="password"
                autoComplete="new-password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Nueva (mín. 6)"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
              />
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="Confirmar nueva"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={passBusy}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{passBusy ? 'Actualizando...' : 'Actualizar Contraseña'}</span>
            </button>
            {passMsg && (
              <p
                className={`text-xs font-semibold ${
                  passMsgOk
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {passMsg}
              </p>
            )}
          </form>
        </section>

        {onSavePrefs && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Type className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Fuente y Tamaño de Letra</span>
            </h2>
            <div className="space-y-3">
              <select
                value={prefs.font || 'jakarta'}
                disabled={savingTypo}
                onChange={(e) => void handleQuickTypo({ font: e.target.value })}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
              >
                {FONT_FAMILY_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nombre} — {f.descripcion}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                {FONT_SCALE_OPTIONS.map((opt) => {
                  const active = (prefs.font_scale || 'normal') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={savingTypo}
                      onClick={() => void handleQuickTypo({ font_scale: opt.id })}
                      className={`min-h-[44px] rounded-xl border px-2 py-1.5 text-center transition-all disabled:opacity-60 ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                      }`}
                    >
                      <span className="block text-xs font-bold">{opt.nombre}</span>
                      <span className={`block text-[10px] ${active ? 'text-white/85' : 'text-slate-500'}`}>
                        {opt.px}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-2 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Mail className="h-4 w-4 text-blue-500" />
            <span>Vinculación con Cuenta de Google</span>
          </h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            {correo
              ? `Cuenta vinculada: ${correo}. Puedes iniciar sesión con Google o con este correo.`
              : 'Conecta tu cuenta de Google para entrar con un clic la próxima vez.'}
          </p>
          <button
            type="button"
            disabled={linkingGmail}
            onClick={() => void handleLinkGmail()}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Link2 className="h-4 w-4" />
            <span>
              {linkingGmail
                ? 'Vinculando con Google...'
                : correo
                ? 'Vincular / Cambiar Cuenta de Google'
                : 'Vincular Cuenta de Google'}
            </span>
          </button>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Coffee className="h-4 w-4 text-amber-600" />
            <span>Control de Descanso / Break</span>
          </h2>

          {myBreak ? (
            <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-center dark:border-amber-800 dark:bg-amber-950/40">
              <p className="text-sm font-bold text-amber-900 dark:text-amber-300">
                En Break desde las {myBreak.hora_salida}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-200">Motivo: {myBreak.motivo}</p>
              <button
                type="button"
                onClick={endBreak}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Play className="h-4 w-4" />
                <span>Reiniciar Labores</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs text-slate-500">Motivo de salida</label>
              <select
                value={breakReason}
                onChange={(e) => setBreakReason(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-800 dark:bg-slate-950"
              >
                <option value="Salida a Comer">Salida a Comer</option>
                <option value="Entrega de Mercancía">Entrega de Mercancía</option>
                <option value="Venta en Ruta Exterior">Venta en Ruta Exterior</option>
                <option value="Asunto Personal">Asunto Personal</option>
              </select>
              <button
                type="button"
                onClick={startBreak}
                className="min-h-[44px] w-full rounded-xl bg-amber-600 text-sm font-semibold text-white hover:bg-amber-700"
              >
                Registrar Salida en Break
              </button>
            </div>
          )}
        </section>

        {(isAdmin || adminAssigned.length > 0) && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              Tareas Asignadas por Mí
            </h2>
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {adminAssigned.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No has asignado tareas recientemente.
                </p>
              ) : (
                adminAssigned.map((a) => {
                  const isWorking = !a.atendido && (a.estado_trabajo === 'trabajando' || Boolean(a.aceptado_por));
                  const pct = a.atendido ? 100 : Math.max(0, Math.min(100, a.progreso_pct ?? 0));
                  const showPct = (typeof a.progreso_pct === 'number' && a.progreso_pct > 0) || a.permite_progreso === true;
                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-slate-900 dark:text-white">{a.asunto}</div>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            a.atendido
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : isWorking
                              ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {a.atendido ? 'Finalizada' : isWorking ? 'Trabajando' : 'Pendiente'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Para: {(a.destinatarios || []).join(', ')}
                        {a.fecha_limite ? ` · Vence: ${a.fecha_limite}` : ''}
                      </div>
                      {showPct && (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all ${
                                a.atendido ? 'bg-emerald-500' : 'bg-blue-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] font-bold text-slate-600 tabular-nums dark:text-slate-300">
                            {pct}%
                          </span>
                        </div>
                      )}
                      <div className="mt-1 text-slate-500">
                        {a.atendido
                          ? `Finalizada · ${a.fecha_fin || a.fecha_creacion} ${a.hora_fin || ''}`
                          : isWorking
                          ? `Trabajando: ${a.actualizado_por || a.aceptado_por || ''}${a.actualizado_hora ? ` · ${a.actualizado_hora}` : ''}`
                          : 'Pendiente'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
