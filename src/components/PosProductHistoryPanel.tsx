import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  History,
  PackageMinus,
  PackagePlus,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ProductHistoryAction, ProductHistoryEntry } from '../types/erp';
import { UserAvatar } from './UserAvatar';

interface PosProductHistoryPanelProps {
  initialCodigoFilter?: string;
  onClearInitialFilter?: () => void;
  liveSignal?: number;
}

const ACTION_META: Record<
  ProductHistoryAction,
  { label: string; badgeClass: string; icon: React.FC<{ className?: string }> }
> = {
  crear: {
    label: 'Creado',
    badgeClass: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    icon: PackagePlus,
  },
  editar: {
    label: 'Editado',
    badgeClass: 'border-blue-500/30 bg-blue-500/12 text-blue-700 dark:text-blue-300',
    icon: Pencil,
  },
  eliminar: {
    label: 'Eliminado',
    badgeClass: 'border-red-500/30 bg-red-500/12 text-red-700 dark:text-red-300',
    icon: PackageMinus,
  },
  stock: {
    label: 'Stock / Compra',
    badgeClass: 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300',
    icon: TrendingUp,
  },
  importar: {
    label: 'Importado',
    badgeClass: 'border-indigo-500/30 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
    icon: Sparkles,
  },
};

function escapeCsvCell(v: unknown): string {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export const PosProductHistoryPanel: React.FC<PosProductHistoryPanelProps> = ({
  initialCodigoFilter = '',
  onClearInitialFilter,
  liveSignal = 0,
}) => {
  const [entries, setEntries] = useState<ProductHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState(initialCodigoFilter);
  const [actionFilter, setActionFilter] = useState<'todos' | ProductHistoryAction>('todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    if (initialCodigoFilter) {
      setSearch(initialCodigoFilter);
      onClearInitialFilter?.();
    }
  }, [initialCodigoFilter, onClearInitialFilter]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<ProductHistoryEntry[]>('/api/pos/productos-historial?limit=1000');
      setEntries(Array.isArray(data) ? data : []);
    } catch (err) {
      setError((err as Error).message || 'No se pudo cargar el historial de productos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, liveSignal]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (actionFilter !== 'todos' && item.accion !== actionFilter) return false;
      if (dateFrom && item.fecha < dateFrom) return false;
      if (dateTo && item.fecha > dateTo) return false;
      if (q) {
        const hay = [
          item.producto_codigo,
          item.producto_descripcion,
          item.usuario,
          item.origen,
          item.resumen,
          ...(item.cambios || []).map((c) => `${c.campo} ${c.antes} ${c.despues}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, actionFilter, dateFrom, dateTo, search]);

  const stats = useMemo(() => {
    let creados = 0;
    let editados = 0;
    let eliminados = 0;
    let stock = 0;
    for (const e of filtered) {
      if (e.accion === 'crear' || e.accion === 'importar') creados++;
      else if (e.accion === 'editar') editados++;
      else if (e.accion === 'eliminar') eliminados++;
      else if (e.accion === 'stock') stock++;
    }
    return { creados, editados, eliminados, stock };
  }, [filtered]);

  const handleExportCsv = () => {
    const header = [
      'Fecha y Hora',
      'Acción',
      'Código',
      'Producto',
      'Usuario',
      'Rol',
      'Origen',
      'Resumen',
      'Cambios',
    ].join(',');
    const rows = filtered.map((e) =>
      [
        escapeCsvCell(e.fecha_hora),
        escapeCsvCell(ACTION_META[e.accion]?.label || e.accion),
        escapeCsvCell(e.producto_codigo),
        escapeCsvCell(e.producto_descripcion),
        escapeCsvCell(e.usuario),
        escapeCsvCell(e.usuario_role || ''),
        escapeCsvCell(e.origen),
        escapeCsvCell(e.resumen),
        escapeCsvCell(
          (e.cambios || []).map((c) => `${c.campo}: ${c.antes} → ${c.despues}`).join(' | ')
        ),
      ].join(',')
    );
    const csv = `\uFEFF${[header, ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historial_productos_pos_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 text-blue-700 dark:text-blue-400">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Historial de Movimientos de Productos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Registro completo de altas, ediciones (precios, datos, costos), eliminaciones, compras e importaciones.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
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

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="text-[11px] font-medium text-slate-500">Creados / Importados</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {stats.creados}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="text-[11px] font-medium text-slate-500">Editados</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {stats.editados}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="text-[11px] font-medium text-slate-500">Eliminados</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-red-700 tabular-nums dark:text-red-400">
            {stats.eliminados}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="text-[11px] font-medium text-slate-500">Stock / Compras</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-amber-700 tabular-nums dark:text-amber-400">
            {stats.stock}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'crear', label: 'Creados' },
              { id: 'editar', label: 'Editados' },
              { id: 'eliminar', label: 'Eliminados' },
              { id: 'stock', label: 'Stock / Compras' },
              { id: 'importar', label: 'Importados' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setActionFilter(f.id)}
              className={`min-h-[34px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                actionFilter === f.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, producto, usuario o cambio..."
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="Desde"
            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="Hasta"
            className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setActionFilter('todos');
              setDateFrom('');
              setDateTo('');
            }}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 sm:col-span-1 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            Limpiar
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* History List */}
      <div className="max-h-[540px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
        {loading && entries.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">Cargando historial de productos...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No hay movimientos registrados con los filtros seleccionados.
          </div>
        ) : (
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Fecha y Hora</th>
                <th className="px-3 py-2.5">Usuario</th>
                <th className="px-3 py-2.5">Acción</th>
                <th className="px-3 py-2.5">Producto</th>
                <th className="px-3 py-2.5">Qué cambió / Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((item) => {
                const meta = ACTION_META[item.accion] || ACTION_META.editar;
                const Icon = meta.icon;
                return (
                  <tr
                    key={item.id}
                    className="bg-white align-top hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/50"
                  >
                    <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                      <div>{item.fecha_hora}</div>
                      <div className="mt-0.5 text-[10px] font-sans text-slate-400">{item.origen}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <UserAvatar name={item.usuario} userId={item.usuario_id} size="md" />
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900 dark:text-white">
                            {item.usuario}
                          </div>
                          {item.usuario_role && (
                            <div className="font-mono text-[10px] uppercase text-slate-500">
                              {item.usuario_role}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-mono text-[11px] font-bold text-blue-700 dark:text-blue-400">
                        {item.producto_codigo}
                      </div>
                      <div className="max-w-[220px] font-medium text-slate-900 dark:text-slate-100">
                        {item.producto_descripcion}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-slate-700 dark:text-slate-200">{item.resumen}</div>
                      {item.cambios && item.cambios.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {item.cambios.map((c, idx) => (
                            <span
                              key={`${item.id}-c-${idx}`}
                              className="inline-flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                            >
                              <strong className="text-slate-700 dark:text-slate-200">{c.campo}:</strong>
                              <span className="text-red-600 line-through dark:text-red-400">
                                {c.antes || 'vacío'}
                              </span>
                              <ArrowRight className="h-3 w-3 text-slate-400" />
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {c.despues || 'vacío'}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};
