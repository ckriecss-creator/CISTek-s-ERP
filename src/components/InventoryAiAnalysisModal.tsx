import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PackageSearch,
  RefreshCw,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

interface InventoryAuditStats {
  total_skus: number;
  total_unidades: number;
  valor_costo: number;
  valor_venta: number;
  sin_stock: number;
  stock_bajo: number;
  sin_costo: number;
  margen_negativo: number;
  margen_bajo: number;
  duplicados_descripcion: number;
}

interface InventoryAiAnalysisResult {
  stats: InventoryAuditStats;
  puntaje_salud: number;
  resumen_ejecutivo: string;
  alertas_criticas: Array<{
    titulo: string;
    detalle: string;
    codigos: string[];
  }>;
  sugerencias_reabasto: Array<{
    codigo: string;
    descripcion: string;
    stock_actual: number;
    prioridad: 'Alta' | 'Media' | 'Baja';
    accion: string;
  }>;
  oportunidades_precio: Array<{
    codigo: string;
    descripcion: string;
    costo: number;
    precio_actual: number;
    margen_pct: number;
    recomendacion: string;
  }>;
  acciones_rapidas: string[];
}

interface InventoryAiAnalysisModalProps {
  totalProducts: number;
  onClose: () => void;
}

function fmtMoney(n: number): string {
  return `$${Number(n || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const InventoryAiAnalysisModal: React.FC<InventoryAiAnalysisModalProps> = ({
  totalProducts,
  onClose,
}) => {
  const [focus, setFocus] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<InventoryAiAnalysisResult | null>(null);

  const runAnalysis = async (customFocus?: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiRequest<InventoryAiAnalysisResult>('/api/pos/inventory/ai-analyze', {
        method: 'POST',
        body: JSON.stringify({ focus: (customFocus ?? focus).trim() }),
      });
      setResult(data);
    } catch (err) {
      setErrorMsg((err as Error).message || 'No se pudo completar el análisis del inventario.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runAnalysis('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const healthColor =
    !result
      ? 'text-slate-500'
      : result.puntaje_salud >= 80
      ? 'text-emerald-600 dark:text-emerald-400'
      : result.puntaje_salud >= 55
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  const healthBarBg =
    !result
      ? 'bg-slate-400'
      : result.puntaje_salud >= 80
      ? 'bg-emerald-500'
      : result.puntaje_salud >= 55
      ? 'bg-amber-500'
      : 'bg-red-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Auditoría de Inventario con IA
              </h3>
              <p className="text-xs text-slate-500">
                Analiza {totalProducts} producto(s) actuales: agotados, márgenes, costos faltantes y reabasto.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar análisis"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Focus bar */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950">
          <input
            type="text"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Enfoque opcional (ej. bebidas, márgenes menores al 20%, urgentes para reabasto)..."
            className="min-h-[38px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void runAnalysis()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{loading ? 'Analizando...' : 'Re-analizar'}</span>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          {loading && !result && (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Analizando existencias, costos, precios y ventas recientes...
              </div>
              <p className="text-xs text-slate-500">Esto toma unos segundos.</p>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {result && (
            <>
              {/* Score & Executive Summary */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950 md:col-span-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Salud del Inventario
                  </div>
                  <div className={`mt-1 font-mono text-4xl font-extrabold tabular-nums ${healthColor}`}>
                    {result.puntaje_salud}
                    <span className="text-base font-semibold opacity-60">/100</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full transition-all ${healthBarBg}`}
                      style={{ width: `${Math.max(4, result.puntaje_salud)}%` }}
                    />
                  </div>
                </div>
                <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-4 md:col-span-8">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Resumen Ejecutivo IA</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    {result.resumen_ejecutivo}
                  </p>
                </div>
              </div>

              {/* Exact KPIs */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Valor a Costo</div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                    {fmtMoney(result.stats.valor_costo)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {result.stats.total_skus} SKUs · {result.stats.total_unidades} u.
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Valor a Venta</div>
                  <div className="font-mono text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                    {fmtMoney(result.stats.valor_venta)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Potencial bruto: {fmtMoney(result.stats.valor_venta - result.stats.valor_costo)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Agotados / Stock Bajo</div>
                  <div className="font-mono text-sm font-bold text-amber-600 tabular-nums dark:text-amber-400">
                    {result.stats.sin_stock} / {result.stats.stock_bajo}
                  </div>
                  <div className="text-[10px] text-slate-400">Sin existencia / ≤ 5 pzas</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Pérdida / Sin Costo</div>
                  <div className="font-mono text-sm font-bold text-red-600 tabular-nums dark:text-red-400">
                    {result.stats.margen_negativo} / {result.stats.sin_costo}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Margen &lt;15%: {result.stats.margen_bajo}
                  </div>
                </div>
              </div>

              {/* Critical Alerts */}
              {result.alertas_criticas.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-red-600 dark:text-red-400">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Alertas Críticas</span>
                  </h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {result.alertas_criticas.map((a, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-red-500/25 bg-red-500/5 p-3 text-xs"
                      >
                        <div className="font-bold text-red-700 dark:text-red-300">{a.titulo}</div>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{a.detalle}</p>
                        {a.codigos.length > 0 && (
                          <div className="mt-1.5 font-mono text-[10px] text-slate-500">
                            Códigos: {a.codigos.join(', ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Restock Suggestions */}
              {result.sugerencias_reabasto.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                    <PackageSearch className="h-4 w-4" />
                    <span>Sugerencias de Reabasto</span>
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                        <tr>
                          <th className="px-3 py-2">Código</th>
                          <th className="px-3 py-2">Producto</th>
                          <th className="px-3 py-2 text-right">Stock</th>
                          <th className="px-3 py-2">Prioridad</th>
                          <th className="px-3 py-2">Acción Recomendada</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {result.sugerencias_reabasto.map((s, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-mono font-semibold">{s.codigo}</td>
                            <td className="px-3 py-2">{s.descripcion}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {s.stock_actual}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`font-bold ${
                                  s.prioridad === 'Alta'
                                    ? 'text-red-600 dark:text-red-400'
                                    : s.prioridad === 'Media'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {s.prioridad}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                              {s.accion}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Price & Margin Opportunities */}
              {result.oportunidades_precio.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    <TrendingUp className="h-4 w-4" />
                    <span>Oportunidades de Precio y Margen</span>
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                        <tr>
                          <th className="px-3 py-2">Código</th>
                          <th className="px-3 py-2">Producto</th>
                          <th className="px-3 py-2 text-right">Costo</th>
                          <th className="px-3 py-2 text-right">Precio</th>
                          <th className="px-3 py-2 text-right">Margen</th>
                          <th className="px-3 py-2">Recomendación</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {result.oportunidades_precio.map((o, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-mono font-semibold">{o.codigo}</td>
                            <td className="px-3 py-2">{o.descripcion}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {fmtMoney(o.costo)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {fmtMoney(o.precio_actual)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                                o.margen_pct < 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : o.margen_pct < 15
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {o.margen_pct}%
                            </td>
                            <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                              {o.recomendacion}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Quick Actions */}
              {result.acciones_rapidas.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>Acciones Rápidas Recomendadas</span>
                  </div>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-300">
                    {result.acciones_rapidas.map((act, idx) => (
                      <li key={idx}>{act}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
