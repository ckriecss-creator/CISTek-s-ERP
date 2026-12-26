import React, { useEffect, useState } from 'react';
import {
  Building2,
  Clock,
  Coffee,
  FileWarning,
  Lock,
  LogOut,
  PauseCircle,
  Power,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { isElectronApp } from '../lib/serverConnection';
import type { BreakStatus, UserRole } from '../types/erp';

type ExitView = 'menu' | 'break' | 'pause' | 'otro' | 'company' | 'shutdown';

interface ExitMenuModalProps {
  open: boolean;
  userName: string;
  userRole: UserRole;
  companyName: string;
  myBreak?: BreakStatus;
  kioskLocked: boolean;
  onClose: () => void;
  onUserLogout: () => void;
  onCompanyLogout: () => void;
  onRequestToggleKiosk: () => void;
  notify: (title: string, msg: string) => void;
}

const PAUSE_PRESETS = [15, 30, 45, 60, 90];

export const ExitMenuModal: React.FC<ExitMenuModalProps> = ({
  open,
  userName,
  userRole,
  companyName,
  myBreak,
  kioskLocked,
  onClose,
  onUserLogout,
  onCompanyLogout,
  onRequestToggleKiosk,
  notify,
}) => {
  const [view, setView] = useState<ExitView>('menu');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Break state
  const [breakReason, setBreakReason] = useState('Salida a Comer');

  // Pause shift state
  const [pauseMinutes, setPauseMinutes] = useState<number>(30);
  const [pauseNote, setPauseNote] = useState('');

  // Admin-authorized exit ("Otro motivo" / "Salir de empresa" while locked)
  const [otherReason, setOtherReason] = useState('');
  const [adminUser, setAdminUser] = useState('');
  const [adminPass, setAdminPass] = useState('');

  const isDesktop = isElectronApp();
  const isAdmin = userRole === 'admin' || userRole === 'creador';

  useEffect(() => {
    if (!open) return;
    setView('menu');
    setBusy(false);
    setError('');
    setBreakReason('Salida a Comer');
    setPauseMinutes(30);
    setPauseNote('');
    setOtherReason('');
    setAdminUser('');
    setAdminPass('');
  }, [open]);

  if (!open) return null;

  const verifyAdminCredentials = async (accion: string, motivo?: string) => {
    const res = await apiRequest<{ ok: boolean; autorizadoPor: string; role: string }>(
      '/api/auth/verify-admin',
      {
        method: 'POST',
        body: JSON.stringify({
          usuario: adminUser.trim(),
          password: adminPass,
          accion,
          motivo,
        }),
      }
    );
    return res;
  };

  const handleStartBreak = async () => {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/breaks/start', {
        method: 'POST',
        body: JSON.stringify({ motivo: breakReason, tipo: 'break' }),
      });
      notify('Break Iniciado', `Motivo: ${breakReason}`);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'No se pudo iniciar el break.');
    } finally {
      setBusy(false);
    }
  };

  const handleEndBreak = async () => {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/breaks/end', { method: 'POST' });
      notify('Turno Reanudado', 'Has regresado de tu break.');
      onClose();
    } catch (err) {
      setError((err as Error).message || 'No se pudo registrar el regreso.');
    } finally {
      setBusy(false);
    }
  };

  const handlePauseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(pauseMinutes);
    if (!Number.isFinite(mins) || mins < 1 || mins > 720) {
      setError('Indica una duración válida entre 1 y 720 minutos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/auth/logout-reason', {
        method: 'POST',
        body: JSON.stringify({
          tipo: 'pausar_turno',
          minutos: Math.round(mins),
          motivo: pauseNote.trim() || `Pausa de turno (${Math.round(mins)} min)`,
        }),
      });
      notify('Turno Pausado', `Tu sesión se cerró. Vuelve en aprox. ${Math.round(mins)} min para retomar.`);
      onClose();
      onUserLogout();
    } catch (err) {
      setError((err as Error).message || 'No se pudo pausar el turno.');
    } finally {
      setBusy(false);
    }
  };

  const handleEndShift = async () => {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/auth/logout-reason', {
        method: 'POST',
        body: JSON.stringify({
          tipo: 'terminar_turno',
          motivo: 'Cierre de turno normal',
        }),
      });
      notify('Turno Finalizado', `Sesión cerrada correctamente para ${userName}.`);
      onClose();
      onUserLogout();
    } catch (err) {
      setError((err as Error).message || 'Error al registrar cierre de turno.');
    } finally {
      setBusy(false);
    }
  };

  const handleOtherReasonExit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otherReason.trim()) {
      setError('Describe el motivo de salida (permiso, cita, incidencia, etc.).');
      return;
    }
    if (!adminUser.trim() || !adminPass.trim()) {
      setError('Se requiere la cuenta y contraseña de un administrador para autorizar.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const authRes = await verifyAdminCredentials('Salida por Otro Motivo', otherReason.trim());
      await apiRequest('/api/auth/logout-reason', {
        method: 'POST',
        body: JSON.stringify({
          tipo: 'otro_motivo',
          motivo: otherReason.trim(),
          autorizadoPor: authRes.autorizadoPor,
        }),
      });
      notify('Salida Autorizada', `Autorizó: ${authRes.autorizadoPor}`);
      onClose();
      onUserLogout();
    } catch (err) {
      setError((err as Error).message || 'Credenciales de administrador inválidas.');
    } finally {
      setBusy(false);
    }
  };

  const handleExitCompany = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError('');
    try {
      let authorizedBy = '';
      if (kioskLocked) {
        if (!adminUser.trim() || !adminPass.trim()) {
          setError('Pantalla en modo Kiosco: ingresa cuenta y contraseña de admin para salir de la empresa.');
          setBusy(false);
          return;
        }
        const authRes = await verifyAdminCredentials('Salir de Empresa (Kiosco Bloqueado)');
        authorizedBy = authRes.autorizadoPor;
      }
      await apiRequest('/api/auth/logout-reason', {
        method: 'POST',
        body: JSON.stringify({
          tipo: 'salir_empresa',
          motivo: `Salió de la empresa ${companyName}`,
          autorizadoPor: authorizedBy || undefined,
        }),
      }).catch(() => {});
      onClose();
      onCompanyLogout();
    } catch (err) {
      setError((err as Error).message || 'No se pudo validar la autorización.');
    } finally {
      setBusy(false);
    }
  };

  const handleShutdownSystem = async () => {
    setBusy(true);
    setError('');
    try {
      if (isDesktop && window.cistekDesktop?.shutdownSystem) {
        await apiRequest('/api/auth/logout-reason', {
          method: 'POST',
          body: JSON.stringify({
            tipo: 'terminar_turno',
            motivo: 'Apagado de equipo desde CISTek ERP',
          }),
        }).catch(() => {});
        const res = await window.cistekDesktop.shutdownSystem();
        if (!res.ok) {
          setError(res.error || 'No se pudo apagar el equipo automáticamente.');
          setBusy(false);
        }
      } else {
        setError(
          'El apagado directo del equipo funciona desde la app de escritorio Windows/Linux de CISTek ERP. En navegador usa el menú del sistema.'
        );
        setBusy(false);
      }
    } catch (err) {
      setError((err as Error).message || 'Error al solicitar apagado del equipo.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {view === 'menu' && 'Opciones de Salida y Turno'}
              {view === 'break' && 'Break (Salida a Comer / Descanso)'}
              {view === 'pause' && 'Pausar Turno'}
              {view === 'otro' && 'Otro Motivo de Salida (Autorización Admin)'}
              {view === 'company' && 'Salir de la Empresa'}
              {view === 'shutdown' && 'Apagar Equipo'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {userName} · {companyName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* MAIN MENU */}
        {view === 'menu' && (
          <div className="space-y-2">
            {myBreak && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <span>
                  En pausa: <strong>{myBreak.motivo}</strong> ({myBreak.hora_salida})
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEndBreak()}
                  className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                >
                  Regresar
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setError('');
                setView('break');
              }}
              className="flex min-h-[50px] w-full items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-left transition hover:bg-amber-500/20"
            >
              <Coffee className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Break (Salida a Comer)
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Mantiene la sesión lista y avisa al equipo de tu pausa
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setView('pause');
              }}
              className="flex min-h-[50px] w-full items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-left transition hover:bg-sky-500/20"
            >
              <PauseCircle className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Pausar Turno
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Cierra tu usuario temporalmente y define en cuánto tiempo regresas
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEndShift()}
              className="flex min-h-[50px] w-full items-center gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-left transition hover:bg-blue-500/20 disabled:opacity-60"
            >
              <LogOut className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Terminar Turno
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Registra fin de turno y cierra tu sesión de usuario
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setView('otro');
              }}
              className="flex min-h-[50px] w-full items-center gap-3 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3.5 py-2.5 text-left transition hover:bg-purple-500/20"
            >
              <FileWarning className="h-5 w-5 shrink-0 text-purple-600 dark:text-purple-400" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  Otro Motivo de Salida
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Permisos u otros · Requiere cuenta y contraseña de Administrador
                </div>
              </div>
            </button>

            <div className="my-2 border-t border-slate-200 dark:border-slate-800" />

            {(isAdmin || kioskLocked) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestToggleKiosk();
                }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-left transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800"
              >
                {kioskLocked ? (
                  <Unlock className="h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <Lock className="h-4 w-4 shrink-0 text-indigo-500" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {kioskLocked
                      ? 'Desbloquear Pantalla (Salir de Modo Kiosco)'
                      : 'Bloquear Pantalla (Modo Kiosco POS)'}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    {kioskLocked
                      ? 'Requiere clave de Administrador o Creador'
                      : 'Evita cambiar de ventana o cerrar el sistema'}
                  </div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setError('');
                if (kioskLocked) {
                  setView('company');
                } else {
                  setView('company');
                }
              }}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3.5 py-2 text-left transition hover:bg-orange-500/20"
            >
              <Building2 className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Salir de la Empresa
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Cierra la sesión de la empresa en este equipo
                  {kioskLocked ? ' (requiere Admin)' : ''}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setView('shutdown');
              }}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-3.5 text-sm font-bold text-white transition hover:bg-red-700"
            >
              <Power className="h-4 w-4" />
              <span>Apagar Equipo</span>
            </button>
          </div>
        )}

        {/* BREAK VIEW */}
        {view === 'break' && (
          <div className="space-y-3">
            {myBreak ? (
              <>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Estás en pausa por <strong>{myBreak.motivo}</strong> desde las {myBreak.hora_salida}.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEndBreak()}
                  className="min-h-[44px] w-full rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busy ? 'Guardando...' : 'Registrar Regreso a Turno'}
                </button>
              </>
            ) : (
              <>
                <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>Motivo del Break</span>
                  <select
                    value={breakReason}
                    onChange={(e) => setBreakReason(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Salida a Comer">Salida a Comer</option>
                    <option value="Descanso Corto">Descanso Corto (15 min)</option>
                    <option value="Diligencia Externa">Diligencia Externa</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartBreak()}
                  className="min-h-[44px] w-full rounded-xl bg-amber-600 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {busy ? 'Iniciando...' : 'Iniciar Break'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setView('menu')}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Volver
            </button>
          </div>
        )}

        {/* PAUSE SHIFT VIEW */}
        {view === 'pause' && (
          <form onSubmit={(e) => void handlePauseShift(e)} className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-sky-500" />
                <span>¿Cuánto tiempo estarás fuera? (minutos)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PAUSE_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPauseMinutes(m)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                      pauseMinutes === m
                        ? 'border-sky-500 bg-sky-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {m} min
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={720}
                value={pauseMinutes}
                onChange={(e) => setPauseMinutes(Number(e.target.value))}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Nota opcional</span>
              <input
                type="text"
                value={pauseNote}
                onChange={(e) => setPauseNote(e.target.value)}
                placeholder="Ej. Comida, regreso a continuar caja..."
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Se cerrará tu sesión de usuario para proteger tu cuenta y podrás retomarla al regresar.
            </p>

            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-sky-600 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {busy ? 'Pausando turno...' : `Pausar Turno (${pauseMinutes} min)`}
            </button>
            <button
              type="button"
              onClick={() => setView('menu')}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Volver
            </button>
          </form>
        )}

        {/* OTHER REASON (ADMIN AUTH REQUIRED) */}
        {view === 'otro' && (
          <form onSubmit={(e) => void handleOtherReasonExit(e)} className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-[11px] font-medium text-purple-800 dark:text-purple-200">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Para cerrar por permiso u otro motivo, un Administrador debe autorizar.</span>
            </div>

            <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Motivo de salida (obligatorio)</span>
              <textarea
                rows={2}
                value={otherReason}
                onChange={(e) => setOtherReason(e.target.value)}
                placeholder="Ej. Permiso médico, diligencia familiar, retiro anticipado..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Usuario o correo de Administrador</span>
              <input
                type="text"
                autoComplete="off"
                value={adminUser}
                onChange={(e) => setAdminUser(e.target.value)}
                placeholder="Admin o correo"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <label className="block space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>Contraseña de Administrador</span>
              <input
                type="password"
                autoComplete="new-password"
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
                placeholder="••••••••"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-purple-600 text-sm font-bold text-white hover:bg-purple-700 disabled:opacity-60"
            >
              {busy ? 'Verificando...' : 'Autorizar y Cerrar Sesión'}
            </button>
            <button
              type="button"
              onClick={() => setView('menu')}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Volver
            </button>
          </form>
        )}

        {/* EXIT COMPANY */}
        {view === 'company' && (
          <form onSubmit={(e) => void handleExitCompany(e)} className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Se cerrará la sesión completa de <strong>{companyName}</strong> en este equipo y volverás a la pantalla de inicio de empresa.
            </p>
            {kioskLocked && (
              <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Pantalla en Modo Kiosco: requiere autorización Admin</span>
                </div>
                <input
                  type="text"
                  autoComplete="off"
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  placeholder="Usuario o correo de Administrador"
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={adminPass}
                  onChange={(e) => setAdminPass(e.target.value)}
                  placeholder="Contraseña de Administrador"
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-orange-600 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              {busy ? 'Saliendo...' : 'Confirmar Salida de Empresa'}
            </button>
            <button
              type="button"
              onClick={() => setView('menu')}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Volver
            </button>
          </form>
        )}

        {/* SHUTDOWN VIEW */}
        {view === 'shutdown' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200">
              {isDesktop
                ? 'Esta acción cerrará CISTek ERP y apagará la computadora directamente. Asegúrate de haber cobrado y guardado tus ventas pendientes.'
                : 'Estás usando la versión web/navegador. Para apagar la PC desde este botón, abre CISTek ERP desde la aplicación de escritorio (Windows o Linux).'}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleShutdownSystem()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              <Power className="h-4 w-4" />
              <span>{busy ? 'Apagando equipo...' : 'Confirmar Apagado'}</span>
            </button>
            <button
              type="button"
              onClick={() => setView('menu')}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
