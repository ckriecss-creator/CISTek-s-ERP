import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Minus,
  Percent,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { buildUploadUrl } from '../lib/api';
import type {
  PosCatalogConfig,
  ProductItem,
  PurchaseDiscountEntry,
  PurchaseLineItem,
} from '../types/erp';

interface PurchaseLineEntryModalProps {
  open: boolean;
  companyId: string;
  product: ProductItem | null;
  inventory: ProductItem[];
  catalogConfig: PosCatalogConfig;
  initialLine?: PurchaseLineItem | null;
  onClose: () => void;
  onConfirm: (line: PurchaseLineItem) => void;
}

const UNIT_OPTIONS = ['PZA', 'H78', 'KG', 'G', 'LT', 'ML', 'CAJA', 'PAQ', 'JGO', 'PAR', 'MT', 'ROLLO', 'SERV'];
const TAX_PRESETS = [
  { label: 'IVA (16%)', value: 16 },
  { label: 'IVA Frontera (8%)', value: 8 },
  { label: 'IEPS (8%)', value: 8 },
  { label: 'Exento (0%)', value: 0 },
];

export const PurchaseLineEntryModal: React.FC<PurchaseLineEntryModalProps> = ({
  open,
  companyId,
  product,
  inventory,
  catalogConfig,
  initialLine,
  onClose,
  onConfirm,
}) => {
  const [qty, setQty] = useState<string>('1');
  const [providerCode, setProviderCode] = useState('');
  const [unit, setUnit] = useState('PZA');
  const [taxPct, setTaxPct] = useState<number>(16);
  const [costNoTax, setCostNoTax] = useState<string>('0');
  const [costWithTax, setCostWithTax] = useState<string>('0');
  const [discounts, setDiscounts] = useState<PurchaseDiscountEntry[]>([]);
  const [newDiscType, setNewDiscType] = useState<'pct' | 'amount'>('pct');
  const [newDiscVal, setNewDiscVal] = useState<string>('');
  const [comment, setComment] = useState('');

  // Dynamic price tiers with manual utility % and final price editing
  const [utils, setUtils] = useState<string[]>([]);
  const [pricesNoTax, setPricesNoTax] = useState<string[]>([]);
  const [pricesWithTax, setPricesWithTax] = useState<string[]>([]);

  const tiers = useMemo(
    () =>
      catalogConfig.priceTiers.length > 0
        ? catalogConfig.priceTiers
        : [
            { nombre: 'Público', utilidadPct: 30 },
            { nombre: 'Mayoreo', utilidadPct: 25 },
            { nombre: 'Taller / Especial', utilidadPct: 20 },
            { nombre: 'Distribuidor', utilidadPct: 15 },
          ],
    [catalogConfig.priceTiers]
  );

  useEffect(() => {
    if (!open || !product) return;
    const startQty = initialLine ? Number(initialLine.cantidad || 1) : 1;
    const startTax = initialLine
      ? Number(initialLine.impuestos ?? product.impuestos ?? catalogConfig.ivaDefault ?? 16)
      : Number(product.impuestos ?? catalogConfig.ivaDefault ?? 16);
    const startBaseCost = initialLine
      ? Number(initialLine.costo_base ?? initialLine.precio_compra ?? product.costo_neto ?? 0)
      : Number(product.costo_neto || 0);
    const existingAltCode =
      initialLine?.clave_proveedor ||
      (product.codigos || []).find((c) => c && c.toLowerCase() !== product.codigo.toLowerCase()) ||
      '';

    setQty(String(startQty));
    setProviderCode(existingAltCode);
    setUnit(initialLine?.unidad || product.unidad || 'PZA');
    setTaxPct(startTax);
    setCostNoTax(startBaseCost.toFixed(6).replace(/\.?0+$/, '') || '0');
    setCostWithTax((startBaseCost * (1 + startTax / 100)).toFixed(6).replace(/\.?0+$/, '') || '0');
    setDiscounts(initialLine?.descuentos ? [...initialLine.descuentos] : []);
    setNewDiscType('pct');
    setNewDiscVal('');
    setComment(initialLine?.comentario || '');

    const baseUtils = tiers.map((t, i) => {
      if (initialLine?.utilidades?.[i] !== undefined) return String(initialLine.utilidades[i]);
      if (product.utilidades?.[i] !== undefined) return String(product.utilidades[i]);
      return String(t.utilidadPct);
    });
    setUtils(baseUtils);
    setPricesNoTax(
      baseUtils.map((u) => {
        const val = startBaseCost * (1 + Number(u || 0) / 100);
        return val.toFixed(2);
      })
    );
    setPricesWithTax(
      baseUtils.map((u) => {
        const val = startBaseCost * (1 + Number(u || 0) / 100) * (1 + startTax / 100);
        return val.toFixed(2);
      })
    );
  }, [open, product, initialLine, catalogConfig.ivaDefault, tiers]);

  // Duplicate check for provider code across ALL OTHER products
  const duplicateProduct = useMemo(() => {
    if (!product) return null;
    const clean = providerCode.trim().toLowerCase();
    if (!clean) return null;
    return (
      inventory.find(
        (item) =>
          item.codigo.trim().toLowerCase() !== product.codigo.trim().toLowerCase() &&
          (item.codigo.trim().toLowerCase() === clean ||
            (item.codigos || []).some((c) => String(c || '').trim().toLowerCase() === clean))
      ) || null
    );
  }, [inventory, product, providerCode]);

  // Compute cascading discounts on unit base cost (sin impuesto)
  const calc = useMemo(() => {
    const qtyNum = Math.max(0.001, Number(qty || 1));
    const baseUnit = Math.max(0, Number(costNoTax || 0));
    const taxFactor = 1 + Number(taxPct || 0) / 100;

    let running = baseUnit;
    for (const d of discounts) {
      const v = Math.max(0, Number(d.valor || 0));
      if (d.tipo === 'pct') {
        running = running * (1 - Math.min(100, v) / 100);
      } else {
        running = running - v;
      }
      if (running < 0) running = 0;
    }

    const netUnitNoTax = running;
    const netUnitWithTax = running * taxFactor;
    const discUnitAmount = Math.max(0, baseUnit - netUnitNoTax);
    const discEffectivePct = baseUnit > 0 ? (discUnitAmount / baseUnit) * 100 : 0;

    return {
      qtyNum,
      baseUnit,
      taxFactor,
      netUnitNoTax,
      netUnitWithTax,
      discUnitAmount,
      discEffectivePct,
      totalNoTax: netUnitNoTax * qtyNum,
      totalWithTax: netUnitWithTax * qtyNum,
    };
  }, [qty, costNoTax, taxPct, discounts]);

  // Keep price tiers synced whenever net cost or tax changes
  useEffect(() => {
    if (!open || !product) return;
    setPricesNoTax((prev) =>
      tiers.map((_, i) => {
        const u = Number(utils[i] ?? tiers[i].utilidadPct ?? 0);
        const computed = calc.netUnitNoTax * (1 + u / 100);
        return Number.isFinite(computed) ? computed.toFixed(2) : prev[i] || '0.00';
      })
    );
    setPricesWithTax((prev) =>
      tiers.map((_, i) => {
        const u = Number(utils[i] ?? tiers[i].utilidadPct ?? 0);
        const computed = calc.netUnitNoTax * (1 + u / 100) * calc.taxFactor;
        return Number.isFinite(computed) ? computed.toFixed(2) : prev[i] || '0.00';
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc.netUnitNoTax, calc.taxFactor]);

  if (!open || !product) return null;

  const handleCostNoTaxChange = (val: string) => {
    setCostNoTax(val);
    const num = Number(val);
    if (Number.isFinite(num)) {
      setCostWithTax((num * (1 + taxPct / 100)).toFixed(6).replace(/\.?0+$/, '') || '0');
    }
  };

  const handleCostWithTaxChange = (val: string) => {
    setCostWithTax(val);
    const num = Number(val);
    const factor = 1 + taxPct / 100;
    if (Number.isFinite(num) && factor > 0) {
      setCostNoTax((num / factor).toFixed(6).replace(/\.?0+$/, '') || '0');
    }
  };

  const handleTaxChange = (newTax: number) => {
    setTaxPct(newTax);
    const num = Number(costNoTax || 0);
    setCostWithTax((num * (1 + newTax / 100)).toFixed(6).replace(/\.?0+$/, '') || '0');
  };

  const handleAddDiscount = () => {
    const val = Number(newDiscVal);
    if (!Number.isFinite(val) || val <= 0) return;
    if (newDiscType === 'pct' && val > 100) return;
    setDiscounts((prev) => [...prev, { tipo: newDiscType, valor: val }]);
    setNewDiscVal('');
  };

  const handleUtilChange = (idx: number, utilStr: string) => {
    const u = Number(utilStr || 0);
    const noTax = calc.netUnitNoTax * (1 + u / 100);
    const withTax = noTax * calc.taxFactor;
    setUtils((prev) => prev.map((x, i) => (i === idx ? utilStr : x)));
    setPricesNoTax((prev) => prev.map((x, i) => (i === idx ? noTax.toFixed(2) : x)));
    setPricesWithTax((prev) => prev.map((x, i) => (i === idx ? withTax.toFixed(2) : x)));
  };

  const handleFinalPriceNoTaxChange = (idx: number, noTaxStr: string) => {
    const noTax = Number(noTaxStr || 0);
    const util = calc.netUnitNoTax > 0 ? ((noTax - calc.netUnitNoTax) / calc.netUnitNoTax) * 100 : 0;
    const withTax = noTax * calc.taxFactor;
    setPricesNoTax((prev) => prev.map((x, i) => (i === idx ? noTaxStr : x)));
    setUtils((prev) => prev.map((x, i) => (i === idx ? util.toFixed(2) : x)));
    setPricesWithTax((prev) => prev.map((x, i) => (i === idx ? withTax.toFixed(2) : x)));
  };

  const handleFinalPriceWithTaxChange = (idx: number, withTaxStr: string) => {
    const withTax = Number(withTaxStr || 0);
    const noTax = calc.taxFactor > 0 ? withTax / calc.taxFactor : withTax;
    const util = calc.netUnitNoTax > 0 ? ((noTax - calc.netUnitNoTax) / calc.netUnitNoTax) * 100 : 0;
    setPricesWithTax((prev) => prev.map((x, i) => (i === idx ? withTaxStr : x)));
    setPricesNoTax((prev) => prev.map((x, i) => (i === idx ? noTax.toFixed(2) : x)));
    setUtils((prev) => prev.map((x, i) => (i === idx ? util.toFixed(2) : x)));
  };

  const handleSubmit = () => {
    if (duplicateProduct) return;
    const line: PurchaseLineItem = {
      codigo: product.codigo,
      descripcion: product.descripcion,
      cantidad: calc.qtyNum,
      precio_compra: Number(calc.netUnitNoTax.toFixed(6)),
      costo_base: Number(calc.baseUnit.toFixed(6)),
      clave_proveedor: providerCode.trim() || undefined,
      unidad: unit,
      impuestos: taxPct,
      descuentos: discounts.length > 0 ? discounts : undefined,
      descuento_pct_total: Number(calc.discEffectivePct.toFixed(2)),
      descuento_monto_total: Number(calc.discUnitAmount.toFixed(2)),
      comentario: comment.trim() || undefined,
      utilidades: utils.map((u) => Number(Number(u || 0).toFixed(2))),
      precios: pricesNoTax.map((p) => Number(Number(p || 0).toFixed(2))),
      precios_con_impuesto: pricesWithTax.map((p) => Number(Number(p || 0).toFixed(2))),
    };
    onConfirm(line);
  };

  const thumb = product.fotos?.[0] ? buildUploadUrl(companyId, product.fotos[0]) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Top bar inspired by reference */}
        <div className="flex items-center justify-between bg-blue-700 px-4 py-3 text-white">
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15"
            aria-label="Volver"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold tracking-wide">Producto en Compra</span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* Product Header */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex min-w-0 items-center gap-3">
              {thumb ? (
                <img
                  src={thumb}
                  alt={product.descripcion}
                  className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                  {product.codigo.slice(0, 4)}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {product.descripcion}
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  Código: {product.codigo} · Stock actual: {product.stock ?? 0} {product.unidad || 'PZA'}
                </div>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[10px] font-medium text-slate-500">Con impuesto</div>
              <div className="font-mono text-base font-bold text-slate-900 tabular-nums dark:text-white">
                ${calc.netUnitWithTax.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Cantidad */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Cantidad</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQty(String(Math.max(1, Number(qty || 1) - 1)))}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-blue-500/40 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                min="0.001"
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="h-9 w-24 rounded-lg border border-slate-200 bg-slate-50 text-center font-mono text-sm font-bold tabular-nums dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={() => setQty(String(Number(qty || 0) + 1))}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-blue-500/40 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Clave de Proveedor with live anti-duplicate verification */}
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-slate-500">
                Clave / Código de proveedor (opcional)
              </label>
              {providerCode.trim() && (
                duplicateProduct ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 dark:text-red-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Duplicado con {duplicateProduct.codigo}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Código disponible
                  </span>
                )
              )}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="text"
                placeholder="Ej. 7501210005937"
                value={providerCode}
                onChange={(e) => setProviderCode(e.target.value)}
                className={`min-h-[38px] flex-1 rounded-lg border bg-slate-50 px-3 font-mono text-sm dark:bg-slate-900 ${
                  duplicateProduct
                    ? 'border-red-500 ring-1 ring-red-500/40'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              />
              <Search className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            </div>
            {duplicateProduct && (
              <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                Este código ya pertenece a <strong>{duplicateProduct.descripcion}</strong>. Cambia o deja vacío este campo para continuar.
              </p>
            )}
          </div>

          {/* Unidad de compra & Impuestos */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-[11px] font-semibold text-slate-500">Unidad de compra</span>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-900"
              >
                {Array.from(new Set([unit, ...UNIT_OPTIONS])).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label className="block rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950">
              <span className="text-[11px] font-semibold text-slate-500">Impuestos</span>
              <select
                value={taxPct}
                onChange={(e) => handleTaxChange(Number(e.target.value))}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-900"
              >
                {TAX_PRESETS.map((t) => (
                  <option key={t.label} value={t.value}>
                    {t.label}
                  </option>
                ))}
                {!TAX_PRESETS.some((t) => t.value === taxPct) && (
                  <option value={taxPct}>Personalizado ({taxPct}%)</option>
                )}
              </select>
            </label>
          </div>

          {/* Costos Sin/Con Impuesto */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  Costo Sin impuesto (unitario)
                </span>
                <div className="mt-1 flex items-center border-b-2 border-blue-600 pb-1">
                  <span className="mr-1 font-mono text-sm text-slate-500">$</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={costNoTax}
                    onChange={(e) => handleCostNoTaxChange(e.target.value)}
                    className="w-full bg-transparent font-mono text-sm font-bold outline-none tabular-nums"
                  />
                </div>
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-500">
                  Costo Con impuesto (unitario)
                </span>
                <div className="mt-1 flex items-center border-b border-slate-300 pb-1 dark:border-slate-700">
                  <span className="mr-1 font-mono text-sm text-slate-500">$</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={costWithTax}
                    onChange={(e) => handleCostWithTaxChange(e.target.value)}
                    className="w-full bg-transparent font-mono text-sm font-bold outline-none tabular-nums"
                  />
                </div>
              </label>
            </div>
          </div>

          {/* Panel de Descuentos Múltiples (Cascada) */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Percent className="h-4 w-4 text-amber-500" />
                <span>Descuentos de Proveedor (Soporta más de 1 en cascada)</span>
              </div>
              {discounts.length > 0 && (
                <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
                  Total desc: -{calc.discEffectivePct.toFixed(2)}% (-${calc.discUnitAmount.toFixed(2)} c/u)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={newDiscType}
                onChange={(e) => setNewDiscType(e.target.value as 'pct' | 'amount')}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="pct">Descuento %</option>
                <option value="amount">Descuento $</option>
              </select>
              <input
                type="number"
                step="any"
                min="0"
                placeholder={newDiscType === 'pct' ? 'Ej. 10 (%)' : 'Ej. 5.00 ($)'}
                value={newDiscVal}
                onChange={(e) => setNewDiscVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDiscount();
                  }
                }}
                className="h-9 w-32 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={handleAddDiscount}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Agregar Desc.</span>
              </button>
            </div>

            {discounts.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {discounts.map((d, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-amber-800 dark:text-amber-200"
                  >
                    <span>
                      Desc #{i + 1}: {d.tipo === 'pct' ? `${d.valor}%` : `$${d.valor.toFixed(2)}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDiscounts((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-red-500 hover:text-red-700"
                      aria-label="Quitar descuento"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Importe Totals */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Importe Sin impuesto</div>
              <div className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                ${calc.totalNoTax.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Importe Con impuesto</div>
              <div className="font-mono text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                ${calc.totalWithTax.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Precios Finales por Nivel (Porcentaje Manual) */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Precios de Venta y Porcentaje Manual ({tiers.length} listas)
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                Costo neto S/I: ${calc.netUnitNoTax.toFixed(2)}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-[10px] font-semibold text-slate-500">
              <span>Lista</span>
              <span>Utilidad %</span>
              <span>S/Imp</span>
              <span>Final C/Imp</span>
            </div>
            {tiers.map((tier, idx) => (
              <div key={idx} className="grid grid-cols-4 items-center gap-2 text-xs">
                <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                  {tier.nombre}
                </span>
                <input
                  type="number"
                  step="any"
                  value={utils[idx] ?? ''}
                  onChange={(e) => handleUtilChange(idx, e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="number"
                  step="any"
                  value={pricesNoTax[idx] ?? ''}
                  onChange={(e) => handleFinalPriceNoTaxChange(idx, e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="number"
                  step="any"
                  value={pricesWithTax[idx] ?? ''}
                  onChange={(e) => handleFinalPriceWithTaxChange(idx, e.target.value)}
                  className="h-9 rounded-lg border border-emerald-500/40 bg-emerald-50 px-2 font-mono text-xs font-bold dark:bg-emerald-950/30"
                />
              </div>
            ))}
          </div>

          {/* Comentario / Otro */}
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
            <label className="text-[11px] font-semibold text-slate-500">
              Comentario / Nota u otro detalle
            </label>
            <input
              type="text"
              placeholder="Ej. Lote, garantía, promoción del proveedor, ajuste..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>

        {/* Footer button */}
        <div className="border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            disabled={Boolean(duplicateProduct)}
            onClick={handleSubmit}
            className="min-h-[46px] w-full rounded-xl bg-blue-700 text-sm font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {initialLine ? 'Actualizar Partida' : 'Agregar a la Compra'}
          </button>
        </div>
      </div>
    </div>
  );
};
