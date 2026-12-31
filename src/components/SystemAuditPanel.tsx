import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Layers,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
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
import type { AuditActionType, AuditEntry, AuditModuleId, UserRole } from '../types/erp';

interface SystemAuditPanelProps {
  entries: AuditEntry[];
  users?: Array<{ nombre: string; role?: UserRole }>;
  title?: string;
  headerAction?: React.ReactNode;
}

const MODULE_META: Record<AuditModuleId, { label: string; badgeClass: string }> = {
  sesiones: {
    label: 'Sesiones / Salidas',
    badgeClass: 'bg-slate-500/12 text-slate-700 border-slate-500/25 dark:text-slate-300',
  },
  contabilidad: {
    label: 'Contabilidad',
    badgeClass: 'bg-amber-500/12 text-amber-700 border-amber-500/25 dark:text-amber-300',
  },
  usuarios: {
    label: 'Usuarios / Permisos',
    badgeClass: 'bg-indigo-500/12 text-indigo-700 border-indigo-500/25 dark:text-indigo-300',
  },
  pos_inventario: {
    label: 'POS Inventario',
    badgeClass: 'bg-blue-500/12 text-blue-700 border-blue-500/25 dark:text-blue-300',
  },
  pos_ventas: {
    label: 'POS Ventas / Pedidos',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
  },
  pos_compras: {
    label: 'POS Compras',
    badgeClass: 'bg-cyan-500/12 text-cyan-700 border-cyan-500/25 dark:text-cyan-300',
  },
  pos_caja: {
    label: 'POS Caja / Cortes',
    badgeClass: 'bg-teal-500/12 text-teal-700 border-teal-500/25 dark:text-teal-300',
  },
  pos_clientes: {
    label: 'POS Clientes',
    badgeClass: 'bg-sky-500/12 text-sky-700 border-sky-500/25 dark:text-sky-300',
  },
  pos_proveedores: {
    label: 'POS Proveedores',
    badgeClass: 'bg-violet-500/12 text-violet-700 border-violet-500/25 dark:text-violet-300',
  },
  pos_rutas: {
    label: 'POS Rutas',
    badgeClass: 'bg-fuchsia-500/12 text-fuchsia-700 border-fuchsia-500/25 dark:text-fuchsia-300',
  },
  pos_config: {
    label: 'POS Configuración',
    badgeClass: 'bg-zinc-500/12 text-zinc-700 border-zinc-500/25 dark:text-zinc-300',
  },
  restaurante: {
    label: 'Restaurante',
    badgeClass: 'bg-orange-500/12 text-orange-700 border-orange-500/25 dark:text-orange-300',
  },
  gimnasio: {
    label: 'Gimnasio',
    badgeClass: 'bg-lime-500/12 text-lime-700 border-lime-500/25 dark:text-lime-300',
  },
  cyber: {
    label: 'Cyber',
    badgeClass: 'bg-purple-500/12 text-purple-700 border-purple-500/25 dark:text-purple-300',
  },
  archivos: {
    label: 'Archivos',
    badgeClass: 'bg-yellow-500/12 text-yellow-700 border-yellow-500/25 dark:text-yellow-300',
  },
  calendario: {
    label: 'Calendario',
    badgeClass: 'bg-pink-500/12 text-pink-700 border-pink-500/25 dark:text-pink-300',
  },
  tareas: {
    label: 'Tareas / Notas',
    badgeClass: 'bg-rose-500/12 text-rose-700 border-rose-500/25 dark:text-rose-300',
  },
  chat: {
    label: 'Chat',
    badgeClass: 'bg-cyan-500/12 text-cyan-700 border-cyan-500/25 dark:text-cyan-300',
  },
  configuracion: {
    label: 'Configuración',
    badgeClass: 'bg-slate-500/12 text-slate-700 border-slate-500/25 dark:text-slate-300',
  },
  empresas: {
    label: 'Empresas / Licencias',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
  },
  sistema: {
    label: 'Sistema',
    badgeClass: 'bg-slate-500/12 text-slate-700 border-slate-500/25 dark:text-slate-300',
  },
};

const ACTION_TYPE_META: Record<AuditActionType, { label: string; badgeClass: string }> = {
  crear: { label: 'Crear', badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  editar: { label: 'Modificar', badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  eliminar: { label: 'Eliminar', badgeClass: 'bg-red-500/15 text-red-700 dark:text-red-300' },
  abono: { label: 'Abono / Entrada', badgeClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300' },
  cargo: { label: 'Cargo / Gasto', badgeClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300' },
  pago: { label: 'Pago / Cobro', badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  venta: { label: 'Venta', badgeClass: 'bg-green-500/15 text-green-700 dark:text-green-300' },
  compra: { label: 'Compra', badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300' },
  devolucion: { label: 'Devolución', badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  sesion: { label: 'Sesión', badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300' },
  permiso: { label: 'Permisos', badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300' },
  config: { label: 'Configuración', badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  otro: { label: 'Otro', badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300' },
};

function inferClientModule(entry: AuditEntry): AuditModuleId {
  if (entry.modulo && MODULE_META[entry.modulo]) return entry.modulo;
  const a = (entry.accion || '').toLowerCase();
  if (/sesi[oó]n|turno|break|permiso|salida de empresa/.test(a)) return 'sesiones';
  if (/contabil|gasto|egreso|pr[eé]stamo|empleado/.test(a)) return 'contabilidad';
  if (/usuario|personal|contrase[nñ]a|perfil|seguridad/.test(a)) return 'usuarios';
  if (/producto|inventario/.test(a)) return 'pos_inventario';
  if (/venta|ticket|devoluci[oó]n|cotizaci[oó]n|pedido|cfdi/.test(a)) return 'pos_ventas';
  if (/compra|factura/.test(a)) return 'pos_compras';
  if (/caja|corte/.test(a)) return 'pos_caja';
  if (/cliente/.test(a)) return 'pos_clientes';
  if (/proveedor/.test(a)) return 'pos_proveedores';
  if (/ruta|traslado|bodega/.test(a)) return 'pos_rutas';
  if (/config pos|pos cat[aá]logo|b[aá]scula/.test(a)) return 'pos_config';
  if (/restaurante|mesa|cocina|men[uú]|platillo/.test(a)) return 'restaurante';
  if (/gimnasio|socio|rutina|promo/.test(a)) return 'gimnasio';
  if (/cyber|estaci[oó]n/.test(a)) return 'cyber';
  if (/archivo|carpeta|cuota/.test(a)) return 'archivos';
  if (/calendario|evento/.test(a)) return 'calendario';
  if (/tarea|alerta|nota|post-it/.test(a)) return 'tareas';
  if (/chat/.test(a)) return 'chat';
  if (/empresa|suscripci[oó]n|licencia|key/.test(a)) return 'empresas';
  if (/config|actualiz|backup|respaldo|helpdesk/.test(a)) return 'configuracion';
  return 'sistema';
}

function inferClientType(entry: AuditEntry): AuditActionType {
  if (entry.tipo && ACTION_TYPE_META[entry.tipo]) return entry.tipo;
  const a = (entry.accion || '').toLowerCase();
  if (/abono/.test(a)) return 'abono';
  if (/cargo|pr[eé]stamo/.test(a)) return 'cargo';
  if (/pago|cobro/.test(a)) return 'pago';
  if (/devoluci[oó]n/.test(a)) return 'devolucion';
  if (/compra/.test(a)) return 'compra';
  if (/venta/.test(a)) return 'venta';
  if (/elimin|borr|vac[ií]|baja|cancel/.test(a)) return 'eliminar';
  if (/crea|alta|nuev|registr|agreg|sube/.test(a)) return 'crear';
  if (/modif|edit|actualiz|cambi/.test(a)) return 'editar';
  if (/sesi[oó]n|turno|break|salida/.test(a)) return 'sesion';
  if (/permiso|desvincul/.test(a)) return 'permiso';
  if (/config/.test(a)) return 'config';
  return 'otro';
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const s = String(value ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export const SystemAuditPanel: React.FC<SystemAuditPanelProps> = ({
  entries,
  users = [],
  title = 'Bitácora General de Movimientos del Sistema',
  headerAction,
}) => {
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('TODOS');
  const [moduleFilter, setModuleFilter] = useState<'TODOS' | AuditModuleId>('TODOS');
  const [typeFilter, setTypeFilter] = useState<'TODOS' | AuditActionType>('TODOS');
  const [periodMode, setPeriodMode] = useState<PeriodFilterMode>('todos');
  const [selectedDay, setSelectedDay] = useState(() => getTodayIso());
  const [selectedWeek, setSelectedWeek] = useState(() => getCurrentWeekIso());
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthIso());
  const [groupByDay, setGroupByDay] = useState(true);
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>({});
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [overrideEntries, setOverrideEntries] = useState<AuditEntry[] | null>(null);
  const [refreshError, setRefreshError] = useState('');

  const normalized = useMemo(() => {
    const base = overrideEntries && overrideEntries.length >= entries.length ? overrideEntries : entries;
    return base
      .map((entry, idx) => ({
        ...entry,
        _key: entry.id || `${entry.fecha_hora}_${entry.usuario}_${entry.accion}_${idx}`,
        _date: extractEntryDate(entry.fecha, entry.fecha_hora),
        _modulo: inferClientModule(entry),
        _tipo: inferClientType(entry),
      }))
      .sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }, [entries, overrideEntries]);

  const userOptions = useMemo(() => {
    const set = new Set<string>();
    for (const u of users) if (u.nombre) set.add(u.nombre);
    for (const e of normalized) if (e.usuario) set.add(e.usuario);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [users, normalized]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalized.filter((e) => {
      if (userFilter !== 'TODOS' && e.usuario !== userFilter) return false;
      if (moduleFilter !== 'TODOS' && e._modulo !== moduleFilter) return false;
      if (typeFilter !== 'TODOS' && e._tipo !== typeFilter) return false;
      if (!matchesPeriodFilter(e._date, periodMode, selectedDay, selectedWeek, selectedMonth)) {
        return false;
      }
      if (q) {
        const modLabel = MODULE_META[e._modulo]?.label || e._modulo;
        const typeLabel = ACTION_TYPE_META[e._tipo]?.label || e._tipo;
        const changesText = (e.cambios || [])
          .map((c) => `${c.campo} ${c.antes} ${c.despues}`)
          .join(' ');
        const haystack = [
          e.usuario,
          e.usuario_role || '',
          modLabel,
          typeLabel,
          e.accion,
          e.entidad || '',
          e.detalle,
          changesText,
          e.ip || '',
          e.fecha_hora,
          e._date,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [normalized, userFilter, moduleFilter, typeFilter, periodMode, selectedDay, selectedWeek, selectedMonth, search]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const e of filtered) {
      const key = e._date || 'sin-fecha';
      const arr = map.get(key) || [];
      arr.push(e);
      map.set(key, arr);
    }
    return Array.from(map.entries())
      .map(([date, items]) => ({ date, items }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [filtered]);

  const stats = useMemo(() => {
    let creates = 0;
    let edits = 0;
    let deletes = 0;
    let finance = 0;
    for (const e of filtered) {
      if (e._tipo === 'crear') creates += 1;
      else if (e._tipo === 'editar') edits += 1;
      else if (e._tipo === 'eliminar') deletes += 1;
      if (e._modulo === 'contabilidad' || e._tipo === 'abono' || e._tipo === 'cargo' || e._tipo === 'pago') {
        finance += 1;
      }
    }
    return { total: filtered.length, creates, edits, deletes, finance };
  }, [filtered]);

  const weekBoundsLabel = useMemo(() => {
    const b = getWeekBounds(selectedWeek);
    return b ? `${b.start} al ${b.end}` : '';
  }, [selectedWeek]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const data = await apiRequest<AuditEntry[]>('/api/audit/events');
      if (Array.isArray(data)) {
        setOverrideEntries(data);
      }
    } catch (err) {
      setRefreshError((err as Error).message || 'No se pudo cargar la bitácora.');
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
      'Módulo',
      'Tipo',
      'Acción',
      'Entidad',
      'Detalle',
      'Cambios (Antes -> Después)',
      'IP',
    ].join(',');
    const rows = filtered.map((e) => {
      const changesStr = (e.cambios || [])
        .map((c) => `${c.campo}: ${c.antes} -> ${c.despues}`)
        .join(' | ');
      return [
        escapeCsvCell(e._date),
        escapeCsvCell(e.fecha_hora),
        escapeCsvCell(e.usuario),
        escapeCsvCell(e.usuario_role || ''),
        escapeCsvCell(MODULE_META[e._modulo]?.label || e._modulo),
        escapeCsvCell(ACTION_TYPE_META[e._tipo]?.label || e._tipo),
        escapeCsvCell(e.accion),
        escapeCsvCell(e.entidad || ''),
        escapeCsvCell(e.detalle),
        escapeCsvCell(changesStr),
        escapeCsvCell(e.ip || ''),
      ].join(',');
    });
    const csv = `\uFEFF${[header, ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auditoria_sistema_${suffix}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderEntryCard = (e: (typeof normalized)[number]) => {
    const modMeta = MODULE_META[e._modulo];
    const typeMeta = ACTION_TYPE_META[e._tipo];
    const hasChanges = Array.isArray(e.cambios) && e.cambios.length > 0;
    const isExpanded = Boolean(expandedRows[e._key]);

    return (
      <div
        key={e._key}
        className="border-b border-slate-200 bg-white px-3.5 py-3 last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/40"
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <UserAvatar name={e.usuario} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900 dark:text-white">{e.usuario}</span>
                {e.usuario_role && (
                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {e.usuario_role}
                  </span>
                )}
                <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${modMeta.badgeClass}`}>
                  {modMeta.label}
                </span>
                <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold ${typeMeta.badgeClass}`}>
                  {typeMeta.label}
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {e.accion}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {e.detalle}
              </p>

              {hasChanges && (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRows((prev) => ({ ...prev, [e._key]: !prev[e._key] }))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-500/20 dark:text-blue-300"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    <span>{e.cambios!.length} cambio(s) exacto(s) (Antes → Después)</span>
                  </button>
                  {(isExpanded || e.cambios!.length <= 3) && (
                    <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {e.cambios!.map((c, idx) => (
                        <div
                          key={`${e._key}_chg_${idx}`}
                          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                        >
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {c.campo}:
                          </span>
                          <span className="rounded bg-red-500/12 px-1.5 py-0.5 font-mono text-red-700 line-through dark:text-red-300">
                            {c.antes || '—'}
                          </span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            {c.despues || '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="font-mono text-[11px] font-medium text-slate-500 tabular-nums">
              {e.fecha_hora}
            </div>
            {e.ip && (
              <div className="mt-0.5 font-mono text-[10px] text-slate-400">IP: {e.ip}</div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Registro detallado de todos los usuarios y apartados: crear, modificar, eliminar, abonos, cargos, usuarios, ventas, compras y cambios exactos.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupByDay((v) => !v)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              groupByDay
                ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{groupByDay ? 'Agrupado por día' : 'Lista continua'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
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
          {headerAction}
        </div>
      </div>

      {refreshError && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {refreshError}
        </div>
      )}

      {/* Period selector */}
      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <CalendarDays className="mr-1 h-4 w-4 text-blue-600 dark:text-blue-400" />
            {(
              [
                ['todos', 'Todo'],
                ['dia', 'Por Día'],
                ['semana', 'Por Semana'],
                ['mes', 'Por Mes'],
              ] as Array<[PeriodFilterMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPeriodMode(mode)}
                className={`min-h-[34px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  periodMode === mode
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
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
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Día ant.
                </button>
                <input
                  type="date"
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDay(getTodayIso())}
                  className="min-h-[34px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300"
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
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Sem. ant.
                </button>
                <input
                  type="week"
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setSelectedWeek(getCurrentWeekIso())}
                  className="min-h-[34px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300"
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
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Mes ant.
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setSelectedMonth(getCurrentMonthIso())}
                  className="min-h-[34px] rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300"
                >
                  Este mes
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* KPI cards */}
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Activity className="h-3.5 w-3.5 text-blue-500" />
            <span>Total mov.</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <PlusCircle className="h-3.5 w-3.5 text-emerald-500" />
            <span>Creaciones</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            {stats.creates}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Edit3 className="h-3.5 w-3.5 text-blue-500" />
            <span>Modificaciones</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-blue-600 tabular-nums dark:text-blue-400">
            {stats.edits}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Trash2 className="h-3.5 w-3.5 text-red-500" />
            <span>Eliminaciones</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-red-600 tabular-nums dark:text-red-400">
            {stats.deletes}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <Wallet className="h-3.5 w-3.5 text-amber-500" />
            <span>Contab. / Abonos</span>
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {stats.finance}
          </div>
        </div>
      </div>

      {/* Filters row */}
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
        <div className="relative sm:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar usuario, módulo, cambio, valor, IP..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="TODOS">Todos los usuarios</option>
          {userOptions.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value as 'TODOS' | AuditModuleId)}
          className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="TODOS">Todos los apartados</option>
          {(Object.entries(MODULE_META) as Array<[AuditModuleId, { label: string }]>).map(
            ([id, meta]) => (
              <option key={id} value={id}>
                {meta.label}
              </option>
            )
          )}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'TODOS' | AuditActionType)}
          className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="TODOS">Todas las acciones</option>
          {(Object.entries(ACTION_TYPE_META) as Array<[AuditActionType, { label: string }]>).map(
            ([id, meta]) => (
              <option key={id} value={id}>
                {meta.label}
              </option>
            )
          )}
        </select>
        <button
          type="button"
          onClick={() => {
            setSearch('');
            setUserFilter('TODOS');
            setModuleFilter('TODOS');
            setTypeFilter('TODOS');
            setPeriodMode('todos');
          }}
          className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 sm:col-span-1 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          Limpiar
        </button>
      </div>

      {/* Audit list */}
      <div className="max-h-[620px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No hay movimientos registrados con los filtros seleccionados.
          </div>
        ) : groupByDay ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {groupedByDay.map(({ date, items }) => {
              const isCollapsed = Boolean(collapsedDays[date]);
              return (
                <div key={date}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedDays((prev) => ({ ...prev, [date]: !prev[date] }))
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-2 bg-slate-100/90 px-3.5 py-2.5 text-left hover:bg-slate-200/70 dark:bg-slate-950/90 dark:hover:bg-slate-900"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-500" />
                      )}
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {formatDayHeadingEs(date)}
                      </span>
                    </div>
                    <span className="rounded-md bg-blue-500/12 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300">
                      {items.length} movimiento(s)
                    </span>
                  </button>
                  {!isCollapsed && <div>{items.map(renderEntryCard)}</div>}
                </div>
              );
            })}
          </div>
        ) : (
          filtered.map(renderEntryCard)
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Mostrando {filtered.length} de {normalized.length} registros totales (retención hasta 3,000 eventos)
        </span>
        <span>Auditoría completa exclusiva para Administradores y Creador</span>
      </div>
    </section>
  );
};
