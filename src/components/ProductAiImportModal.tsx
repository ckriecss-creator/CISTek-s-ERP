import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ExtractedProductCandidate, ProductItem } from '../types/erp';

interface ProductAiImportModalProps {
  existingInventory: ProductItem[];
  onClose: () => void;
  onImported: (nextInventory: ProductItem[]) => void;
  notify: (title: string, msg: string) => void;
}

interface EditableRow extends ExtractedProductCandidate {
  _rowId: string;
  _selected: boolean;
  _duplicate: boolean;
}

export const ProductAiImportModal: React.FC<ProductAiImportModalProps> = ({
  existingInventory,
  onClose,
  onImported,
  notify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [defaultTaxPct, setDefaultTaxPct] = useState('16');
  const [notes, setNotes] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [conflictMode, setConflictMode] = useState<'upsert' | 'skip_existing'>('upsert');
  const [dragActive, setDragActive] = useState(false);

  const existingCodeSet = useMemo(
    () => new Set(existingInventory.map((p) => p.codigo.trim().toLowerCase())),
    [existingInventory]
  );

  const handleFilePick = (file: File | null) => {
    setErrorMsg('');
    if (!file) return;
    setSelectedFile(file);
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setErrorMsg('Selecciona o arrastra un documento (Excel .xlsx/.xls/.ods, CSV, TXT, JSON, XML, PDF o imagen).');
      return;
    }
    setAnalyzing(true);
    setErrorMsg('');
    setSummary('');
    setWarnings([]);
    setRows([]);

    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('defaultTaxPct', defaultTaxPct || '16');
      form.append('notes', notes.trim());

      const res = await apiRequest<{
        products: ExtractedProductCandidate[];
        summary: string;
        warnings: string[];
      }>('/api/pos/products/ai-analyze', {
        method: 'POST',
        body: form,
      });

      setSummary(res.summary || `Se detectaron ${res.products.length} producto(s).`);
      setWarnings(res.warnings || []);
      setRows(
        (res.products || []).map((p, idx) => ({
          ...p,
          _rowId: `imp_${idx}_${Date.now()}`,
          _selected: true,
          _duplicate: existingCodeSet.has(p.codigo.trim().toLowerCase()),
        }))
      );
      if ((res.products || []).length === 0) {
        setErrorMsg('La IA no encontró productos válidos en este documento. Revisa el archivo o agrega instrucciones.');
      }
    } catch (err) {
      setErrorMsg((err as Error).message || 'No se pudo analizar el documento.');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateRow = (rowId: string, patch: Partial<EditableRow>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r._rowId !== rowId) return r;
        const next = { ...r, ...patch };
        if (patch.codigo !== undefined) {
          next._duplicate = existingCodeSet.has(patch.codigo.trim().toLowerCase());
        }
        return next;
      })
    );
  };

  const selectedCount = rows.filter((r) => r._selected).length;
  const duplicateCount = rows.filter((r) => r._selected && r._duplicate).length;

  const handleBulkSave = async () => {
    const toImport = rows.filter((r) => r._selected && r.codigo.trim() && r.descripcion.trim());
    if (toImport.length === 0) {
      setErrorMsg('Selecciona al menos un producto válido para importar.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const items: ProductItem[] = toImport.map((r) => {
        const tax = Number.isFinite(Number(r.impuestos)) ? Number(r.impuestos) : 16;
        const cost = Math.max(0, Number(r.costo_neto || 0));
        const pricesWithTax = [
          Math.max(0, Number(r.precio_1 || 0)),
          Math.max(0, Number(r.precio_2 || r.precio_1 || 0)),
          Math.max(0, Number(r.precio_3 || r.precio_1 || 0)),
          Math.max(0, Number(r.precio_4 || r.precio_1 || 0)),
        ];
        const pricesNoTax = pricesWithTax.map((v) => Number((v / (1 + tax / 100)).toFixed(2)));
        const utils = pricesNoTax.map((v) => (cost > 0 ? Number((((v - cost) / cost) * 100).toFixed(2)) : 0));
        return {
          codigo: r.codigo.trim(),
          codigos: r.codigos || [],
          fotos: [],
          descripcion: r.descripcion.trim(),
          caracteristicas: r.caracteristicas || '',
          departamento: r.departamento.trim() || 'General',
          categoria: r.categoria.trim() || 'General',
          unidad: r.unidad.trim().toUpperCase() || 'PZA',
          control_inventario: r.control_inventario !== false,
          impuestos: tax,
          proveedores_costos: [],
          costo_neto: cost,
          precios: pricesNoTax,
          precios_con_impuesto: pricesWithTax,
          utilidades: utils,
          precio_1: pricesWithTax[0],
          stock: Math.max(0, Number(r.stock || 0)),
        };
      });

      const res = await apiRequest<{
        created: number;
        updated: number;
        skipped: number;
        inventario: ProductItem[];
      }>('/api/pos/products/bulk', {
        method: 'POST',
        body: JSON.stringify({ items, mode: conflictMode }),
      });

      onImported(res.inventario);
      notify(
        'Importación IA Completada',
        `Nuevos: ${res.created} · Actualizados: ${res.updated} · Omitidos: ${res.skipped}`
      );
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Error al guardar productos en el catálogo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600/15 text-violet-600 dark:text-violet-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Importar Productos desde Otros Sistemas (IA)
              </h3>
              <p className="text-xs text-slate-500">
                Analiza catálogos en Excel (.xlsx, .xls, .ods), CSV, TSV, TXT, JSON, XML, PDF o capturas de pantalla para cargarlos al POS.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Upload & Options */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFilePick(e.dataTransfer.files?.[0] || null);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-colors lg:col-span-6 ${
                dragActive
                  ? 'border-violet-500 bg-violet-500/10'
                  : 'border-slate-300 bg-slate-50 hover:border-violet-400 dark:border-slate-700 dark:bg-slate-950'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.json,.xml,.pdf,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              />
              {selectedFile ? (
                <>
                  <FileSpreadsheet className="mb-2 h-8 w-8 text-emerald-500" />
                  <div className="max-w-full truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedFile.name}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Clic para cambiar
                  </div>
                </>
              ) : (
                <>
                  <Upload className="mb-2 h-8 w-8 text-violet-500" />
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Arrastra tu archivo o haz clic para seleccionarlo
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Soporta Excel (.xlsx, .xls, .ods), exportaciones de Eleventa, Aspel, SICAR, Loyverse, CSV, PDF o fotos de listas.
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950 lg:col-span-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    IVA por defecto (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={defaultTaxPct}
                    onChange={(e) => setDefaultTaxPct(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Si el código ya existe
                  </label>
                  <select
                    value={conflictMode}
                    onChange={(e) => setConflictMode(e.target.value as 'upsert' | 'skip_existing')}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="upsert">Actualizar datos y precios</option>
                    <option value="skip_existing">Omitir existentes</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Instrucciones opcionales para la IA
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Los precios no incluyen IVA; la columna P.Mayoreo es Precio 2..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <button
                type="button"
                disabled={analyzing || !selectedFile}
                onClick={() => void handleAnalyze()}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Analizando documento con IA...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Analizar y Extraer Productos</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {summary && (
            <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{summary}</span>
              </div>
              {warnings.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-6 text-[11px] opacity-90">
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Editable Preview Table */}
          {rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={rows.every((r) => r._selected)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRows((prev) => prev.map((r) => ({ ...r, _selected: checked })));
                    }}
                    className="rounded border-slate-300"
                  />
                  <span>Seleccionar todos ({selectedCount} de {rows.length})</span>
                </label>
                {duplicateCount > 0 && (
                  <span className="font-medium text-amber-600 dark:text-amber-400">
                    {duplicateCount} código(s) ya existen en tu catálogo (se{' '}
                    {conflictMode === 'upsert' ? 'actualizarán' : 'omitirán'}).
                  </span>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                    <tr>
                      <th className="w-10 px-2 py-2.5 text-center">✓</th>
                      <th className="px-2 py-2.5">Código</th>
                      <th className="px-2 py-2.5">Descripción</th>
                      <th className="px-2 py-2.5">Depto / Cat</th>
                      <th className="w-20 px-2 py-2.5">Unidad</th>
                      <th className="w-24 px-2 py-2.5 text-right">Costo</th>
                      <th className="w-24 px-2 py-2.5 text-right">Precio 1</th>
                      <th className="w-20 px-2 py-2.5 text-right">IVA %</th>
                      <th className="w-20 px-2 py-2.5 text-right">Stock</th>
                      <th className="w-10 px-2 py-2.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr
                        key={r._rowId}
                        className={`${
                          !r._selected
                            ? 'opacity-45'
                            : r._duplicate
                              ? 'bg-amber-500/5'
                              : ''
                        }`}
                      >
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={r._selected}
                            onChange={(e) => updateRow(r._rowId, { _selected: e.target.checked })}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.codigo}
                            onChange={(e) => updateRow(r._rowId, { codigo: e.target.value })}
                            className="h-8 w-28 rounded border border-slate-200 bg-transparent px-1.5 font-mono text-xs dark:border-slate-700"
                          />
                          {r._duplicate && (
                            <div className="text-[10px] font-semibold text-amber-600">Existente</div>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.descripcion}
                            onChange={(e) => updateRow(r._rowId, { descripcion: e.target.value })}
                            className="h-8 w-56 rounded border border-slate-200 bg-transparent px-1.5 text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.departamento}
                            onChange={(e) => updateRow(r._rowId, { departamento: e.target.value })}
                            className="h-8 w-24 rounded border border-slate-200 bg-transparent px-1.5 text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={r.unidad}
                            onChange={(e) => updateRow(r._rowId, { unidad: e.target.value })}
                            className="h-8 w-16 rounded border border-slate-200 bg-transparent px-1.5 text-xs uppercase dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="0.01"
                            value={r.costo_neto}
                            onChange={(e) => updateRow(r._rowId, { costo_neto: Number(e.target.value || 0) })}
                            className="h-8 w-20 rounded border border-slate-200 bg-transparent px-1.5 text-right font-mono text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="0.01"
                            value={r.precio_1}
                            onChange={(e) => updateRow(r._rowId, { precio_1: Number(e.target.value || 0) })}
                            className="h-8 w-20 rounded border border-slate-200 bg-transparent px-1.5 text-right font-mono text-xs font-bold text-emerald-600 dark:border-slate-700 dark:text-emerald-400"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="0.5"
                            value={r.impuestos}
                            onChange={(e) => updateRow(r._rowId, { impuestos: Number(e.target.value || 0) })}
                            className="h-8 w-16 rounded border border-slate-200 bg-transparent px-1.5 text-right font-mono text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            step="any"
                            value={r.stock}
                            onChange={(e) => updateRow(r._rowId, { stock: Number(e.target.value || 0) })}
                            className="h-8 w-16 rounded border border-slate-200 bg-transparent px-1.5 text-right font-mono text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => setRows((prev) => prev.filter((x) => x._rowId !== r._rowId))}
                            className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cerrar
          </button>
          {rows.length > 0 && (
            <button
              type="button"
              disabled={saving || selectedCount === 0}
              onClick={() => void handleBulkSave()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>Importar {selectedCount} Producto(s) al Catálogo</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
