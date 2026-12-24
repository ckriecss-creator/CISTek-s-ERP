import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  Gamepad2,
  Layers,
  Monitor,
  Play,
  Plus,
  ShoppingCart,
  Sparkles,
  Square,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import type { CustomAreaDef, ModuleKey, ModulePermissions } from '../types/erp';

interface StationEntry {
  id: string;
  nombre: string;
  tarifaHora: number;
  running: boolean;
  startedAtMs: number | null;
  accumulatedSec: number;
}

interface ExtraAreaModuleProps {
  area: CustomAreaDef;
  companyId: string;
  companyName: string;
  hasPosAccess: boolean;
  users: Array<{ nombre: string; role: string; modulos?: ModulePermissions }>;
  onSelectModule: (key: ModuleKey) => void;
}

function renderAreaIcon(icon?: CustomAreaDef['icon'], className = 'h-5 w-5') {
  switch (icon) {
    case 'monitor':
      return <Monitor className={className} />;
    case 'gamepad':
      return <Gamepad2 className={className} />;
    case 'wrench':
      return <Wrench className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    default:
      return <Layers className={className} />;
  }
}

function fmtElapsed(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ExtraAreaModule: React.FC<ExtraAreaModuleProps> = ({
  area,
  companyId,
  companyName,
  hasPosAccess,
  users,
  onSelectModule,
}) => {
  const storageKey = `cistek_area_stations_${companyId}_${area.id}`;
  const [stations, setStations] = useState<StationEntry[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StationEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read error
    }
    return [];
  });
  const [newName, setNewName] = useState('');
  const [newRate, setNewRate] = useState('25');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StationEntry[];
        setStations(Array.isArray(parsed) ? parsed : []);
      } else {
        setStations([]);
      }
    } catch {
      setStations([]);
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(stations));
    } catch {
      // Ignore quota error
    }
  }, [storageKey, stations]);

  useEffect(() => {
    if (!stations.some((s) => s.running)) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [stations]);

  const authorizedStaff = users.filter(
    (u) =>
      u.role === 'admin' ||
      u.role === 'creador' ||
      Boolean(u.modulos?.extra_modulos?.[area.id])
  );

  const handleAddStation = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newName.trim();
    if (!label) return;
    setStations((prev) => [
      ...prev,
      {
        id: `st_${Date.now()}`,
        nombre: label,
        tarifaHora: Math.max(0, Number(newRate || 0)),
        running: false,
        startedAtMs: null,
        accumulatedSec: 0,
      },
    ]);
    setNewName('');
  };

  const toggleStation = (id: string) => {
    const now = Date.now();
    setStations((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (s.running && s.startedAtMs) {
          const addSec = Math.max(0, Math.floor((now - s.startedAtMs) / 1000));
          return {
            ...s,
            running: false,
            startedAtMs: null,
            accumulatedSec: s.accumulatedSec + addSec,
          };
        }
        return { ...s, running: true, startedAtMs: now };
      })
    );
  };

  const resetStation = (id: string) => {
    setStations((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, running: false, startedAtMs: null, accumulatedSec: 0 } : s
      )
    );
  };

  const deleteStation = (id: string) => {
    setStations((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
            {renderAreaIcon(area.icon, 'h-6 w-6')}
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">{area.nombre}</h1>
            <p className="text-xs text-slate-500">
              {area.descripcion || `Área operativa personalizada habilitada para ${companyName}.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasPosAccess && (
            <button
              type="button"
              onClick={() => onSelectModule('punto_venta')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>Ir a Punto de Venta</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectModule('calendario')}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Calendar className="h-4 w-4" />
            <span>Agenda</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Stations / Timers Control */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Clock className="h-4 w-4 text-indigo-500" />
              <span>Control de Estaciones / Turnos por Tiempo</span>
            </h2>
            <span className="font-mono text-xs text-slate-500">
              {stations.filter((s) => s.running).length} activa(s)
            </span>
          </div>

          <form onSubmit={handleAddStation} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={
                area.id === 'cyber'
                  ? 'Ej. PC-01, PC-02...'
                  : area.id === 'videojuegos'
                  ? 'Ej. Consola PS5 #1, Xbox Sala A...'
                  : 'Ej. Estación / Mesa / Bahía #1...'
              }
              className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950 sm:col-span-6"
            />
            <input
              type="number"
              min="0"
              step="1"
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
              placeholder="$/hora"
              className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 sm:col-span-3"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 sm:col-span-3"
            >
              <Plus className="h-4 w-4" />
              <span>Agregar</span>
            </button>
          </form>

          {stations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
              Agrega tus estaciones, PCs, consolas o puestos de trabajo para iniciar cronómetros y calcular el cobro por hora en tiempo real.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {stations.map((s) => {
                const liveAdd =
                  s.running && s.startedAtMs
                    ? Math.max(0, Math.floor((nowMs - s.startedAtMs) / 1000))
                    : 0;
                const totalSec = s.accumulatedSec + liveAdd;
                const totalCost = (totalSec / 3600) * (s.tarifaHora || 0);
                return (
                  <div
                    key={s.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      s.running
                        ? 'border-emerald-500/50 bg-emerald-500/5'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          {s.nombre}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Tarifa: ${s.tarifaHora.toFixed(2)}/hr
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteStation(s.id)}
                        className="rounded-lg p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Eliminar estación"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between">
                      <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
                        {fmtElapsed(totalSec)}
                      </span>
                      <span className="font-mono text-base font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                        ${totalCost.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => toggleStation(s.id)}
                        className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-bold text-white ${
                          s.running
                            ? 'bg-amber-600 hover:bg-amber-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {s.running ? (
                          <>
                            <Square className="h-3.5 w-3.5" />
                            <span>Pausar</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            <span>Iniciar</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => resetStation(s.id)}
                        className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Reiniciar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Authorized staff */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Users className="h-4 w-4 text-blue-500" />
            <span>Personal Asignado ({authorizedStaff.length})</span>
          </h2>
          <div className="space-y-2">
            {authorizedStaff.map((u) => (
              <div
                key={u.nombre}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <span className="font-semibold text-slate-900 dark:text-white">{u.nombre}</span>
                <span className="font-mono text-[10px] uppercase text-slate-500">{u.role}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            El administrador puede asignar o quitar acceso a esta área desde{' '}
            <strong>Configuración → Gestión de Usuarios</strong>.
          </p>
        </div>
      </div>
    </div>
  );
};
