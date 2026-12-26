import React, { useEffect, useState } from 'react';
import { Calculator, Layers, Percent, Plus, Save, Settings2, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { PosCatalogConfig, PosPriceTierConfig } from '../types/erp';

interface PosCatalogConfigPanelProps {
  config: PosCatalogConfig;
  canEdit: boolean;
  onSaved: (next: PosCatalogConfig) => void;
  notify: (title: string, msg: string) => void;
}

const IVA_PRESETS = [0, 8, 16];

export const PosCatalogConfigPanel: React.FC<PosCatalogConfigPanelProps> = ({
  config,
  canEdit,
  onSaved,
  notify,
}) => {
  const [ivaDefault, setIvaDefault] = useState<string>(String(config.ivaDefault ?? 16));
  const [applyDefaults, setApplyDefaults] = useState<boolean>(config.applyDefaultsOnPurchase !== false);
  const [tiers, setTiers] = useState<PosPriceTierConfig[]>(() =>
    config.priceTiers && config.priceTiers.length > 0
      ? config.priceTiers.map((t) => ({ ...t }))
      : [
          { nombre: 'Público', utilidadPct: 30 },
          { nombre: 'Mayoreo', utilidadPct: 25 },
          { nombre: 'Taller / Especial', utilidadPct: 20 },
          { nombre: 'Distribuidor', utilidadPct: 15 },
        ]
  );
  const [sampleCost, setSampleCost] = useState<string>('100');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setIvaDefault(String(config.ivaDefault ?? 16));
    setApplyDefaults(config.applyDefaultsOnPurchase !== false);
    setTiers(
      config.priceTiers && config.priceTiers.length > 0
        ? config.priceTiers.map((t) => ({ ...t }))
        : [
            { nombre: 'Público', utilidadPct: 30 },
            { nombre: 'Mayoreo', utilidadPct: 25 },
            { nombre: 'Taller / Especial', utilidadPct: 20 },
            { nombre: 'Distribuidor', utilidadPct: 15 },
          ]
    );
  }, [config]);

  const addTier = () => {
    if (tiers.length >= 6) return;
    const nextIdx = tiers.length + 1;
    setTiers((prev) => [...prev, { nombre: `Precio ${nextIdx}`, utilidadPct: 10 }]);
  };

  const removeTier = (idx: number) => {
    if (tiers.length <= 1) return;
    setTiers((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateTier = (idx: number, patch: Partial<PosPriceTierConfig>) => {
    setTiers((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
  };

  const handleSave = async () => {
    if (!canEdit) return;
    const cleanTiers = tiers
      .map((t, idx) => ({
        nombre: t.nombre.trim() || `Precio ${idx + 1}`,
        utilidadPct: Math.max(-99, Math.min(1000, Number(t.utilidadPct) || 0)),
      }))
      .slice(0, 6);
    if (cleanTiers.length === 0) {
      notify('Validación', 'Debes configurar al menos un nivel de precio.');
      return;
    }
    const cleanIva = Math.max(0, Math.min(100, Number(ivaDefault) || 0));
    setSaving(true);
    try {
      const saved = await apiRequest<PosCatalogConfig>('/api/pos/catalog-config', {
        method: 'POST',
        body: JSON.stringify({
          ivaDefault: cleanIva,
          priceTiers: cleanTiers,
          applyDefaultsOnPurchase: applyDefaults,
        }),
      });
      onSaved(saved);
      notify(
        'Configuración Guardada',
        `Se actualizaron ${saved.priceTiers.length} listas de precios e IVA predeterminado (${saved.ivaDefault}%).`
      );
    } catch (err) {
      notify('Error al guardar', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const ivaNum = Math.max(0, Number(ivaDefault) || 0);
  const sampleCostNum = Math.max(0, Number(sampleCost) || 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
              <Settings2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Configuración de Punto de Venta
              </h2>
              <p className="text-xs text-slate-500">
                Sección: <span className="font-semibold text-blue-600 dark:text-blue-400">Catálogo</span> — Porcentajes de utilidad por nivel de precio e impuestos predeterminados.
              </p>
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando...' : 'Guardar Configuración'}
            </button>
          )}
        </div>

        {/* Sub-section: Catálogo */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: IVA + Toggle + Tiers */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Percent className="h-4 w-4 text-blue-600" />
                <span>Impuesto Predeterminado (IVA %)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {IVA_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setIvaDefault(String(preset))}
                    className={`min-h-[36px] rounded-lg px-3 font-mono text-xs font-semibold transition-colors ${
                      Number(ivaDefault) === preset
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {preset === 0 ? '0% Exento' : `${preset}%`}
                  </button>
                ))}
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    disabled={!canEdit}
                    value={ivaDefault}
                    onChange={(e) => setIvaDefault(e.target.value)}
                    className="h-9 w-24 rounded-lg border border-slate-200 bg-white px-2.5 text-center font-mono text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                  />
                  <span className="text-xs font-semibold text-slate-500">%</span>
                </div>
              </div>
              <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={applyDefaults}
                  onChange={(e) => setApplyDefaults(e.target.checked)}
                  className="h-4 w-4 rounded accent-blue-600"
                />
                <span>
                  Aplicar estos porcentajes por defecto al crear productos nuevos y al registrar entradas en Compras.
                </span>
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <Layers className="h-4 w-4 text-emerald-600" />
                  <span>Porcentajes por Nivel de Precio ({tiers.length}/6)</span>
                </div>
                {canEdit && tiers.length < 6 && (
                  <button
                    type="button"
                    onClick={addTier}
                    className="flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar nivel
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {tiers.map((tier, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="col-span-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-600/10 font-mono text-blue-600 dark:text-blue-400">
                        P{idx + 1}
                      </span>
                      <span className="hidden sm:inline">Lista</span>
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={tier.nombre}
                      onChange={(e) => updateTier(idx, { nombre: e.target.value })}
                      placeholder={`Nombre precio ${idx + 1}`}
                      className="col-span-6 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                    />
                    <div className="col-span-3 flex items-center gap-1">
                      <input
                        type="number"
                        step="any"
                        disabled={!canEdit}
                        value={tier.utilidadPct}
                        onChange={(e) =>
                          updateTier(idx, { utilidadPct: Number(e.target.value) })
                        }
                        className="h-9 w-full rounded-lg border border-emerald-500/40 bg-emerald-50 px-2 text-right font-mono text-xs font-bold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
                      />
                      <span className="text-xs font-bold text-slate-500">%</span>
                    </div>
                    <div className="col-span-1 flex justify-end">
                      {canEdit && tiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTier(idx)}
                          title="Eliminar nivel"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500">
                Los cambios se usan como base en cada producto nuevo y en la ventana de entrada de Compras; también puedes ajustar cada porcentaje manualmente por artículo.
              </p>
            </div>
          </div>

          {/* Right: Live Simulator */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Calculator className="h-4 w-4 text-amber-600" />
                <span>Simulador en Vivo</span>
              </div>
              <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Costo neto de ejemplo ($):
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={sampleCost}
                  onChange={(e) => setSampleCost(e.target.value)}
                  className="h-8 w-24 rounded-md border border-slate-200 bg-slate-50 px-2 text-right font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Lista</th>
                      <th className="px-2 py-2 text-right font-semibold">Util.</th>
                      <th className="px-2 py-2 text-right font-semibold">S/Imp</th>
                      <th className="px-2.5 py-2 text-right font-semibold">Final C/Imp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tiers.map((t, i) => {
                      const util = Number(t.utilidadPct) || 0;
                      const noTax = sampleCostNum * (1 + util / 100);
                      const withTax = noTax * (1 + ivaNum / 100);
                      return (
                        <tr key={i}>
                          <td className="px-2.5 py-2 font-semibold text-slate-800 dark:text-slate-200">
                            {t.nombre || `Precio ${i + 1}`}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-slate-500">
                            {util.toFixed(1)}%
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            ${noTax.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            ${withTax.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 text-[11px] text-slate-500">
                Costo con IVA ({ivaNum}%):{' '}
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  ${(sampleCostNum * (1 + ivaNum / 100)).toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {canEdit && (
          <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-6 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando...' : 'Guardar Configuración de Catálogo'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
