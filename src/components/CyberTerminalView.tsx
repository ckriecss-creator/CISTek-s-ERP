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

function sha256Fallback(str: string): string {
  const utf8 = unescape(encodeURIComponent(str));
  const words: number[] = [];
  for (let i = 0; i < utf8.length; i++) {
    words[i >> 2] |= utf8.charCodeAt(i) << (24 - (i % 4) * 8);
  }
  const bitLen = utf8.length * 8;
  words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
  words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const rrot = (n: number, x: number) => (x >>> n) | (x << (32 - n));
  const w = new Array<number>(64);
  for (let i = 0; i < words.length; i += 16) {
    for (let t = 0; t < 16; t++) w[t] = words[i + t] | 0;
    for (let t = 16; t < 64; t++) {
      const s0 = rrot(7, w[t - 15]) ^ rrot(18, w[t - 15]) ^ (w[t - 15] >>> 3);
      const s1 = rrot(17, w[t - 2]) ^ rrot(19, w[t - 2]) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = rrot(6, e) ^ rrot(11, e) ^ rrot(25, e);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) | 0;
      const S0 = rrot(2, a) ^ rrot(13, a) ^ rrot(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => (x >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256Fallback(input);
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
          agentVersion: 'web-terminal-3.16.0',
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
      let serverResponded = false;
      let serverError = 'Credenciales inválidas.';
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
        serverResponded = true;
        if (res.ok) {
          ok = true;
        } else {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          serverError = data.error || 'Credenciales inválidas.';
        }
      } catch {
        serverResponded = false;
      }
      if (!ok && serverResponded) {
        throw new Error(serverError);
      }
      if (!ok && !serverResponded) {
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
            throw new Error('Sin conexión y credenciales offline inválidas.');
          }
        } else {
          throw new Error('Sin conexión con el servidor y sin respaldo admin offline configurado.');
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
