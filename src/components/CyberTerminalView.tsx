import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  ShieldCheck,
  Unlock,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { buildApiUrl } from '../lib/serverConnection';

interface CyberTerminalViewProps {
  companyId: string;
  stationToken: string;
  serverBaseUrl?: string;
  onExit?: () => void;
}

interface CachedTerminalState {
  companyName: string;
  stationName: string;
  estado: 'disponible' | 'en_uso' | 'libre' | 'pausada' | 'agotada' | 'admin_libre';
  modo: 'ninguno' | 'fijo' | 'libre' | 'admin_libre';
  cliente: string;
  remainingSec: number;
  elapsedSec: number;
  mensajeBloqueo: string;
  offlineAdminUsuario: string;
  offlineAdminSalt: string;
  offlineAdminHash: string;
  lastSyncTime: string;
  localFreeMode: boolean;
  localUnlockUntilSec: number;
}

function fmtClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const CyberTerminalView: React.FC<CyberTerminalViewProps> = ({
  companyId,
  stationToken,
  serverBaseUrl,
  onExit,
}) => {
  const storageKey = `cistek_cyber_terminal_${companyId}_${stationToken}`;
  const [online, setOnline] = useState(false);
  const [state, setState] = useState<CachedTerminalState>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw) as CachedTerminalState;
    } catch {
      // Ignore
    }
    return {
      companyName: 'CISTek Cyber',
      stationName: 'Estación PC',
      estado: 'disponible',
      modo: 'ninguno',
      cliente: '',
      remainingSec: 0,
      elapsedSec: 0,
      mensajeBloqueo: 'Equipo bloqueado. Solicita tiempo en mostrador para continuar.',
      offlineAdminUsuario: '',
      offlineAdminSalt: '',
      offlineAdminHash: '',
      lastSyncTime: '',
      localFreeMode: false,
      localUnlockUntilSec: 0,
    };
  });

  const [admUser, setAdmUser] = useState(state.offlineAdminUsuario || '');
  const [admPass, setAdmPass] = useState('');
  const [admMinutes, setAdmMinutes] = useState('60');
  const [admError, setAdmError] = useState('');
  const [admMsg, setAdmMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const persistState = useCallback(
    (next: CachedTerminalState) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
    },
    [storageKey]
  );

  const makeUrl = useCallback(
    (path: string) => {
      if (serverBaseUrl?.trim()) {
        return `${serverBaseUrl.trim().replace(/\/+$/, '')}${path}`;
      }
      return buildApiUrl(path);
    },
    [serverBaseUrl]
  );

  const heartbeat = useCallback(async () => {
    try {
      const res = await fetch(makeUrl('/api/cyber/agent/heartbeat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId,
          token: stationToken,
          agentVersion: 'web-terminal-3.14.0',
        }),
      });
      if (!res.ok) throw new Error('HTTP');
      const data = (await res.json()) as Partial<CachedTerminalState>;
      setOnline(true);
      setState((prev) => {
        const serverActive =
          data.estado === 'en_uso' || data.estado === 'libre' || data.estado === 'admin_libre';
        const next: CachedTerminalState = {
          ...prev,
          companyName: data.companyName || prev.companyName,
          stationName: data.stationName || prev.stationName,
          estado: data.estado || prev.estado,
          modo: data.modo || prev.modo,
          cliente: data.cliente ?? prev.cliente,
          remainingSec: Number(data.remainingSec ?? prev.remainingSec),
          elapsedSec: Number(data.elapsedSec ?? prev.elapsedSec),
          mensajeBloqueo: data.mensajeBloqueo || prev.mensajeBloqueo,
          offlineAdminUsuario: data.offlineAdminUsuario ?? prev.offlineAdminUsuario,
          offlineAdminSalt: data.offlineAdminSalt ?? prev.offlineAdminSalt,
          offlineAdminHash: data.offlineAdminHash ?? prev.offlineAdminHash,
          lastSyncTime: new Date().toLocaleTimeString('es-MX'),
          localFreeMode: serverActive ? false : prev.localFreeMode,
          localUnlockUntilSec: serverActive ? 0 : prev.localUnlockUntilSec,
        };
        persistState(next);
        return next;
      });
      if (data.offlineAdminUsuario) {
        setAdmUser((curr) => curr || data.offlineAdminUsuario || '');
      }
    } catch {
      setOnline(false);
    }
  }, [companyId, stationToken, makeUrl, persistState]);

  useEffect(() => {
    void heartbeat();
    const hb = window.setInterval(() => void heartbeat(), 8000);
    return () => window.clearInterval(hb);
  }, [heartbeat]);

  useEffect(() => {
    const tick = window.setInterval(() => {
      setState((prev) => {
        const nowSec = Math.floor(Date.now() / 1000);
        if (prev.localUnlockUntilSec > 0 && nowSec >= prev.localUnlockUntilSec) {
          const next: CachedTerminalState = {
            ...prev,
            localUnlockUntilSec: 0,
            estado: 'agotada',
            remainingSec: 0,
          };
          persistState(next);
          return next;
        }
        if (prev.estado === 'en_uso' && prev.remainingSec > 0) {
          const nextRem = prev.remainingSec - 1;
          const next: CachedTerminalState = {
            ...prev,
            remainingSec: nextRem,
            estado: nextRem <= 0 ? 'agotada' : prev.estado,
          };
          if (nextRem % 5 === 0 || nextRem <= 0) persistState(next);
          return next;
        }
        if (prev.estado === 'libre' || prev.estado === 'admin_libre') {
          return { ...prev, elapsedSec: prev.elapsedSec + 1 };
        }
        return prev;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [persistState]);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const handleAdminUnlock = async (mode: 'fijo' | 'libre') => {
    setAdmError('');
    setAdmMsg('');
    const u = admUser.trim();
    const p = admPass.trim();
    const mins = Math.max(5, Math.min(720, Math.round(Number(admMinutes) || 60)));
    if (!u || !p) {
      setAdmError('Ingresa cuenta y contraseña de administrador.');
      return;
    }
    setBusy(true);
    try {
      let ok = false;
      let usedOffline = false;
      try {
        const res = await fetch(makeUrl('/api/cyber/agent/unlock'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyId,
            token: stationToken,
            adminIdentifier: u,
            adminPassword: p,
            mode,
            minutes: mode === 'libre' ? 0 : mins,
          }),
        });
        if (res.ok) {
          ok = true;
        } else {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Credenciales inválidas.');
        }
      } catch (err) {
        // Offline fallback using synced salted SHA-256 hash
        if (state.offlineAdminHash && state.offlineAdminSalt) {
          const userMatches =
            !state.offlineAdminUsuario ||
            u.toLowerCase() === state.offlineAdminUsuario.toLowerCase();
          const hex = await sha256Hex(`${state.offlineAdminSalt}:${p}`);
          if (userMatches && hex === state.offlineAdminHash.toLowerCase()) {
            ok = true;
            usedOffline = true;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      if (ok) {
        setAdmPass('');
        const nowSec = Math.floor(Date.now() / 1000);
        setState((prev) => {
          const next: CachedTerminalState =
            mode === 'libre'
              ? {
                  ...prev,
                  estado: 'admin_libre',
                  modo: 'admin_libre',
                  localFreeMode: true,
                  localUnlockUntilSec: 0,
                }
              : {
                  ...prev,
                  estado: 'en_uso',
                  modo: 'fijo',
                  remainingSec: mins * 60,
                  localFreeMode: false,
                  localUnlockUntilSec: usedOffline ? nowSec + mins * 60 : 0,
                };
          persistState(next);
          return next;
        });
        setAdmMsg(
          mode === 'libre'
            ? `Equipo abierto sin límite de tiempo${usedOffline ? ' (modo offline)' : ''}.`
            : `Equipo desbloqueado por ${mins} min${usedOffline ? ' (modo offline)' : ''}.`
        );
      }
    } catch (err) {
      setAdmError((err as Error).message || 'No se pudo desbloquear el equipo.');
    } finally {
      setBusy(false);
    }
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const effectiveLocalRem =
    state.localUnlockUntilSec > nowSec ? state.localUnlockUntilSec - nowSec : state.remainingSec;
  const isFree =
    state.localFreeMode || state.estado === 'libre' || state.estado === 'admin_libre';
  const isTimedActive =
    (state.localUnlockUntilSec > nowSec) || (state.estado === 'en_uso' && state.remainingSec > 0);
  const isUnlocked = isFree || isTimedActive;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 p-4 text-slate-100">
      <div className="w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-900 p-7 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
              online
                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
            }`}
          >
            {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>
              {online
                ? `En línea · ${state.lastSyncTime || 'OK'}`
                : 'Sin internet · Última carga guardada'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
              title="Pantalla completa"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:bg-red-600 hover:text-white"
                title="Cerrar vista previa"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="mb-4 flex items-center gap-3">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
              isUnlocked
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-red-500/15 text-red-400'
            }`}
          >
            {isUnlocked ? <Monitor className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white">{state.stationName}</h1>
            <p className="text-xs text-slate-400">{state.companyName}</p>
          </div>
        </div>

        <p className="mb-4 text-sm text-slate-300">
          {isUnlocked
            ? state.cliente
              ? `Sesión activa: ${state.cliente}`
              : 'Equipo desbloqueado y listo para usar.'
            : state.estado === 'pausada'
              ? 'Tu tiempo está pausado temporalmente por mostrador.'
              : state.mensajeBloqueo}
        </p>

        <div
          className={`mb-5 rounded-2xl border p-6 text-center font-mono text-5xl font-extrabold tracking-widest tabular-nums ${
            isFree
              ? 'border-blue-500/35 bg-blue-950/30 text-blue-300'
              : isTimedActive
                ? effectiveLocalRem < 300
                  ? 'border-amber-500/35 bg-amber-950/30 text-amber-300'
                  : 'border-emerald-500/35 bg-emerald-950/30 text-emerald-300'
                : 'border-red-500/35 bg-red-950/30 text-red-400'
          }`}
        >
          {isFree
            ? 'LIBRE'
            : isTimedActive
              ? fmtClock(effectiveLocalRem)
              : state.estado === 'pausada'
                ? 'PAUSA'
                : 'BLOQUEADA'}
        </div>

        {/* Admin Online/Offline Unlock */}
        <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Desbloqueo Administrador (Online / Offline)</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={admUser}
              onChange={(e) => setAdmUser(e.target.value)}
              placeholder="Usuario o correo admin"
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
            />
            <input
              type="password"
              value={admPass}
              onChange={(e) => setAdmPass(e.target.value)}
              placeholder="Contraseña admin"
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
            />
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="number"
              min={5}
              max={720}
              value={admMinutes}
              onChange={(e) => setAdmMinutes(e.target.value)}
              className="min-h-[38px] w-24 rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-xs text-white"
            />
            <span className="text-xs text-slate-400">minutos manuales</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAdminUnlock('fijo')}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Dar Tiempo Manual</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAdminUnlock('libre')}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Abrir Sin Tiempo</span>
            </button>
          </div>
          {admError && <p className="text-xs text-red-400">{admError}</p>}
          {admMsg && <p className="text-xs text-emerald-400">{admMsg}</p>}
        </div>
      </div>
    </div>
  );
};
