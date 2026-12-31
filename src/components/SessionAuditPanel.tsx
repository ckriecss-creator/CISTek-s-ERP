import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Layers,
  LogIn,
  LogOut,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  extractEntryDate,
  formatDayHeadingEs,
  getCurrentMonthIso,
  getCurrentWeekIso,
  getTodayIso,
  getWeekBounds,
  matchesPeriodFilter,
  shiftDayIso,
  shiftMonthIso,
  shiftWeekIso,
} from '../lib/datePeriod';
import type { PeriodFilterMode } from '../lib/datePeriod';
import { UserAvatar } from './UserAvatar';
import type { BreakStatus, SessionLogEntry, SessionLogKind, UserRole } from '../types/erp';

interface SessionAuditPanelProps {
  entries: SessionLogEntry[];
  users?: Array<{ nombre: string; role?: UserRole }>;
  onlineUsers?: string[];
  breaks?: Record<string, BreakStatus>;
  title?: string;
  compact?: boolean;
  className?: string;
}

type CategoryFilter = 'todos' | 'inicios' | 'cierres' | 'salidas' | 'permisos';

const KIND_META: Record<
  SessionLogKind,
  { label: string; badgeClass: string; category: CategoryFilter }
> = {
  inicio_sesion: {
    label: 'Inicio de sesión',
    badgeClass:
      'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
    category: 'inicios',
  },
  cierre_sesion: {
    label: 'Cierre de sesión',
    badgeClass:
      'bg-slate-500/12 text-slate-700 border-slate-500/25 dark:text-slate-300',
    category: 'cierres',
  },
  fin_turno: {
    label: 'Fin de turno',
    badgeClass: 'bg-blue-500/12 text-blue-700 border-blue-500/25 dark:text-blue-300',
    category: 'cierres',
  },
  pausa_turno: {
    label: 'Pausa de turno',
    badgeClass: 'bg-amber-500/12 text-amber-700 border-amber-500/25 dark:text-amber-300',
    category: 'salidas',
  },
  break_salida: {
    label: 'Salida a break',
    badgeClass: 'bg-orange-500/12 text-orange-700 border-orange-500/25 dark:text-orange-300',
    category: 'salidas',
  },
  break_regreso: {
    label: 'Regreso de break',
    badgeClass: 'bg-teal-500/12 text-teal-700 border-teal-500/25 dark:text-teal-300',
    category: 'salidas',
  },
  permiso_salida: {
    label: 'Permiso / Otro motivo',
    badgeClass: 'bg-purple-500/12 text-purple-700 border-purple-500/25 dark:text-purple-300',
    category: 'permisos',
  },
  salir_empresa: {
    label: 'Salida de empresa',
    badgeClass: 'bg-red-500/12 text-red-700 border-red-500/25 dark:text-red-300',
    category: 'permisos',
  },
};

function escapeCsvCell(value: string | number | undefined | null): string {
  const s = String(value ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export const SessionAuditPanel: React.FC<SessionAuditPanelProps> = ({
  entries,
  users = [],
  onlineUsers = [],
  breaks = {},
  title = 'Control de Sesiones, Turnos y Salidas',
  compact = false,
  className = '',
}) => {
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('TODOS');
  const [periodMode, setPeriodMode] = useState<PeriodFilterMode>('dia');
  const [selectedDay, setSelectedDay] = useState(() => getTodayIso());
  const [selectedWeek, setSelectedWeek] = useState(() => getCurrentWeekIso());
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthIso());
  const [groupByDay, setGroupByDay] = useState(true);
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>({});
  const [category, setCategory] = useState<CategoryFilter>('todos');
  const [refreshing, setRefreshing] = useState(false);
  const [overrideEntries, setOverrideEntries] = useState<SessionLogEntry[] | null>(null);
  const [refreshError, setRefreshError] = useState('');

  const effectiveEntries = useMemo(() => {
    const base = overrideEntries && overrideEntries.length >= entries.length ? overrideEntries : entries;
    return [...base].sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }, [entries, overrideEntries]);

  const userOptions = useMemo(() => {
    const set = new Set<string>();
    for (const u of users) {
      if (u.nombre) set.add(u.nombre);
    }
    for (const e of effectiveEntries) {
      if (e.usuario) set.add(e.usuario);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [users, effectiveEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return effectiveEntries.filter((entry) => {
      if (userFilter !== 'TODOS' && entry.usuario !== userFilter) return false;
      const entryDate = extractEntryDate(entry.fecha, entry.fecha_hora);
      if (!matchesPeriodFilter(entryDate, periodMode, selectedDay, selectedWeek, selectedMonth)) {
        return false;
      }
      if (category !== 'todos') {
        const meta = KIND_META[entry.tipo];
        if (!meta || meta.category !== category) return false;
      }
      if (q) {
        const label = KIND_META[entry.tipo]?.label || entry.tipo;
        const haystack = [
          entry.usuario,
          entry.role,
          label,
          entry.metodo_o_motivo,
          entry.autorizado_por || '',
          entry.ip || '',
          entry.fecha_hora,
          entryDate,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [effectiveEntries, userFilter, periodMode, selectedDay, selectedWeek, selectedMonth, category, search]);

  const groupedByDay = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        items: SessionLogEntry[];
        inicios: number;
        cierres: number;
        salidas: number;
        usuarios: Set<string>;
      }
    >();
    for (const e of filtered) {
      const dateKey = extractEntryDate(e.fecha, e.fecha_hora) || 'sin-fecha';
      let bucket = map.get(dateKey);
      if (!bucket) {
        bucket = {
          date: dateKey,
          items: [],
          inicios: 0,
          cierres: 0,
          salidas: 0,
          usuarios: new Set<string>(),
        };
        map.set(dateKey, bucket);
      }
      bucket.items.push(e);
      if (e.usuario) bucket.usuarios.add(e.usuario);
      if (e.tipo === 'inicio_sesion') bucket.inicios += 1;
      else if (e.tipo === 'cierre_sesion' || e.tipo === 'fin_turno') bucket.cierres += 1;
      else bucket.salidas += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [filtered]);

  const stats = useMemo(() => {
    let inicios = 0;
    let cierres = 0;
    let salidas = 0;
    const dias = new Set<string>();
    for (const e of filtered) {
      const d = extractEntryDate(e.fecha, e.fecha_hora);
      if (d) dias.add(d);
      if (e.tipo === 'inicio_sesion') inicios += 1;
      else if (e.tipo === 'cierre_sesion' || e.tipo === 'fin_turno') cierres += 1;
      else salidas += 1;
    }
    return { total: filtered.length, inicios, cierres, salidas, dias: dias.size };
  }, [filtered]);

  const weekBoundsLabel = useMemo(() => {
    const b = getWeekBounds(selectedWeek);
    return b ? `${b.start} al ${b.end}` : '';
  }, [selectedWeek]);

  const activeBreaksList = useMemo(() => Object.entries(breaks || {}), [breaks]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const data = await apiRequest<SessionLogEntry[]>('/api/audit/sessions');
      if (Array.isArray(data)) {
        setOverrideEntries(data);
      }
    } catch (err) {
      setRefreshError((err as Error).message || 'No se pudo actualizar el registro.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    const suffix =
      periodMode === 'dia'
        ? selectedDay
        : periodMode === 'semana'
        ? selectedWeek
        : periodMode === 'mes'
        ? selectedMonth
        : 'completo';
    const header = [
      'Fecha',
      'Fecha y Hora',
      'Usuario',
      'Rol',
      'Movimiento',
      'Detalle / Motivo',
      'Minutos',
      'Autorizado Por',
      'IP',
    ].join(',');
    const rows = filtered.map((e) =>
      [
        escapeCsvCell(extractEntryDate(e.fecha, e.fecha_hora)),
        escapeCsvCell(e.fecha_hora),
        escapeCsvCell(e.usuario),
        escapeCsvCell(e.role),
        escapeCsvCell(KIND_META[e.tipo]?.label || e.tipo),
        escapeCsvCell(e.metodo_o_motivo),
        escapeCsvCell(e.minutos ?? ''),
        escapeCsvCell(e.autorizado_por ?? ''),
        escapeCsvCell(e.ip ?? ''),
      ].join(',')
    );
    const csv = `\uFEFF${[header, ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sesiones_salidas_${suffix}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderRows = (rows: SessionLogEntry[]) => (
    <table className="w-full min-w-[680px] border-collapse text-left text-xs">
      <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-950 dark:text-slate-400">
        <tr>
          <th className="px-3 py-2.5">Fecha y Hora</th>
          <th className="px-3 py-2.5">Usuario</th>
          <th className="px-3 py-2.5">Movimiento</th>
          <th className="px-3 py-2.5">Detalle / Motivo</th>
          <th className="px-3 py-2.5">Autorizó</th>
          <th className="px-3 py-2.5">IP</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
        {rows.map((entry) => {
          const meta = KIND_META[entry.tipo] || {
            label: entry.tipo,
            badgeClass: 'bg-slate-500/12 text-slate-600 border-slate-500/25',
          };
          return (
            <tr
              key={entry.id}
              className="bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/50"
            >
              <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                {entry.fecha_hora}
              </td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <UserAvatar name={entry.usuario} size="md" />
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-900 dark:text-white">{entry.usuario}</div>
                    <div className="font-mono text-[10px] text-slate-500">{entry.role}</div>
                  </div>
                </div>
              </td>
              <td className="whitespace-nowrap px-3 py-2.5">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
              </td>
              <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200">
                <span>{entry.metodo_o_motivo}</span>
                {entry.minutos ? (
                  <span className="ml-1.5 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    ({entry.minutos} min)
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                {entry.autorizado_por || '—'}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-500">
                {entry.ip || '—'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Registro diario de inicios, cierres de sesión, fin de turno, breaks y salidas — búsqueda por día, semana o mes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupByDay((v) => !v)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              groupByDay
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{groupByDay ? 'Agrupado por día' : 'Lista continua'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {refreshError && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {refreshError}
        </div>
      )}

      {/* Period selector bar: Día / Semana / Mes / Todos */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <CalendarDays className="mr-1 h-4 w-4 text-blue-600 dark:text-blue-400" />
            {(
              [
                ['dia', 'Por Día'],
                ['semana', 'Por Semana'],
                ['mes', 'Por Mes'],
                ['todos', 'Todo el Historial'],
              ] as Array<[PeriodFilterMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPeriodMode(mode)}
                className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  periodMode === mode
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {periodMode === 'dia' && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedDay(shiftDayIso(selectedDay, -1))}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Día ant.
                </button>
                <input
                  type="date"
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDay(getTodayIso())}
                  className="min-h-[34px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-500/20 dark:text-blue-300"
                >
                  Hoy
                </button>
              </>
            )}

            {periodMode === 'semana' && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedWeek(shiftWeekIso(selectedWeek, -1))}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Sem. ant.
                </button>
                <input
                  type="week"
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setSelectedWeek(getCurrentWeekIso())}
                  className="min-h-[34px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-500/20 dark:text-blue-300"
                >
                  Esta semana
                </button>
                {weekBoundsLabel && (
                  <span className="font-mono text-[11px] text-slate-500">{weekBoundsLabel}</span>
                )}
              </>
            )}

            {periodMode === 'mes' && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedMonth(shiftMonthIso(selectedMonth, -1))}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Mes ant.
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setSelectedMonth(getCurrentMonthIso())}
                  className="min-h-[34px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-500/20 dark:text-blue-300"
                >
                  Este mes
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <CalendarDays className="h-3.5 w-3.5 text-indigo-500" />
            <span>Días con reg.</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
            {stats.dias}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <LogIn className="h-3.5 w-3.5 text-emerald-500" />
            <span>Inicios</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
            {stats.inicios}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <LogOut className="h-3.5 w-3.5 text-blue-500" />
            <span>Cierres / Fin turno</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
            {stats.cierres}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
            <span>Breaks / Permisos</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
            {stats.salidas}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <UserCheck className="h-3.5 w-3.5 text-teal-500" />
            <span>En línea / Break</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
            {onlineUsers.length}{' '}
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
              / {activeBreaksList.length}
            </span>
          </div>
        </div>
      </div>

      {/* Active breaks banner */}
      {activeBreaksList.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            <span>Personal actualmente fuera / en break ({activeBreaksList.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeBreaksList.map(([name, info]) => (
              <div
                key={name}
                className="rounded-lg border border-amber-500/30 bg-white/80 px-2.5 py-1 text-xs text-slate-800 dark:bg-slate-950/70 dark:text-slate-100"
              >
                <span className="font-bold">{name}</span> · {info.motivo || 'Break'}{' '}
                <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  ({info.hora_salida})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="mb-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['todos', 'Todos'],
              ['inicios', 'Inicios'],
              ['cierres', 'Cierres / Fin Turno'],
              ['salidas', 'Breaks / Pausas'],
              ['permisos', 'Permisos / Salida Empresa'],
            ] as Array<[CategoryFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                category === id
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar usuario, motivo, autorizador o IP..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="TODOS">Todos los usuarios</option>
            {userOptions.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setUserFilter('TODOS');
              setPeriodMode('todos');
              setCategory('todos');
            }}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            Limpiar filtros
          </button>
        </div>
      </div>

      {/* Records list: grouped by day or continuous */}
      <div className={`${compact ? 'max-h-72' : 'max-h-[540px]'} overflow-auto rounded-xl border border-slate-200 dark:border-slate-800`}>
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No hay movimientos de sesión, cierres o salidas para el periodo y filtros seleccionados.
          </div>
        ) : groupByDay ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {groupedByDay.map((day) => {
              const isCollapsed = Boolean(collapsedDays[day.date]);
              return (
                <div key={day.date}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedDays((prev) => ({ ...prev, [day.date]: !prev[day.date] }))
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-2 bg-slate-100/90 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-200/70 dark:bg-slate-950/90 dark:hover:bg-slate-900"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-500" />
                      )}
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {formatDayHeadingEs(day.date)}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        ({day.items.length} mov. · {day.usuarios.size} usr.)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                      <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                        {day.inicios} inicio(s)
                      </span>
                      <span className="rounded-md bg-blue-500/12 px-2 py-0.5 text-blue-700 dark:text-blue-300">
                        {day.cierres} cierre(s)
                      </span>
                      <span className="rounded-md bg-amber-500/12 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                        {day.salidas} salida(s)/break
                      </span>
                    </div>
                  </button>
                  {!isCollapsed && <div className="overflow-x-auto">{renderRows(day.items)}</div>}
                </div>
              );
            })}
          </div>
        ) : (
          renderRows(filtered)
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Mostrando {filtered.length} de {effectiveEntries.length} registros en {stats.dias} día(s)
        </span>
        <span>Acceso exclusivo: Admin, Contabilidad y personal autorizado</span>
      </div>
    </section>
  );
};
