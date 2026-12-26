import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Clock,
  FileCheck2,
  FolderOpen,
  MessageSquare,
  Minus,
  Pin,
  Printer,
  Receipt,
  Scale,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  UserCheck,
  Wallet,
  X,
  Zap,
  Calculator,
} from 'lucide-react';
import type {
  CfdiRequestRecord,
  PosOrderRecord,
  ProductItem,
  QuoteRecord,
  SaleLineItem,
  SaleRecord,
  ScaleConfig,
} from '../types/erp';
import { apiRequest, buildUploadUrl } from '../lib/api';

export interface HeldSaleTicket {
  id: string;
  label: string;
  savedAt: string;
  cliente: string;
  vendedor: string;
  comentario: string;
  customDate: string;
  items: SaleLineItem[];
  total: number;
}

export type PosActionKey =
  | 'hold'
  | 'quotes'
  | 'multiservicios'
  | 'cash_move'
  | 'quick_item'
  | 'comment'
  | 'seller'
  | 'price_check'
  | 'corte'
  | 'edit_date'
  | 'print_last'
  | 'cfdi_last'
  | 'orders'
  | 'separator'
  | 'scale';

interface PosToolsMenuProps {
  open: boolean;
  onClose: () => void;
  pinnedKeys: PosActionKey[];
  onTogglePin: (key: PosActionKey) => void;
  heldCount: number;
  hasCartItems: boolean;
  activeSeller: string;
  lastSale: SaleRecord | null;
  onAction: (key: PosActionKey) => void;
}

export const POS_ACTION_META: Array<{
  key: PosActionKey;
  label: string;
  shortcut?: string;
  pinnable?: boolean;
}> = [
  { key: 'hold', label: 'Venta en espera', shortcut: 'Alt + W', pinnable: true },
  { key: 'quotes', label: 'Cargar Cotizaciones', shortcut: 'Alt + B', pinnable: true },
  { key: 'multiservicios', label: 'Multiservicios', shortcut: 'Alt + E', pinnable: true },
  { key: 'cash_move', label: 'Movimiento de caja', shortcut: 'Alt + M', pinnable: true },
  { key: 'quick_item', label: 'Producto Rápido', shortcut: 'Alt + F', pinnable: true },
  { key: 'comment', label: 'Comentario', shortcut: 'Alt + S', pinnable: true },
  { key: 'seller', label: 'Vendedor', pinnable: true },
  { key: 'price_check', label: 'Checador de precios', shortcut: 'Alt + O / F12', pinnable: true },
  { key: 'corte', label: 'Realizar corte de caja', shortcut: 'Alt + K' },
  { key: 'edit_date', label: 'Editar la fecha', shortcut: 'Alt + L' },
  { key: 'print_last', label: 'Imprimir la última venta' },
  { key: 'cfdi_last', label: 'Facturar última venta' },
  { key: 'orders', label: 'Cargar pedido', shortcut: 'Alt + P', pinnable: true },
  { key: 'separator', label: 'Separador', pinnable: true },
  { key: 'scale', label: 'Configurar Báscula Etiquetadora' },
];

export function renderPosActionIcon(key: PosActionKey, className = 'h-4 w-4') {
  switch (key) {
    case 'hold':
      return <Clock className={className} />;
    case 'quotes':
      return <FolderOpen className={className} />;
    case 'multiservicios':
      return <Calculator className={className} />;
    case 'cash_move':
      return <Wallet className={className} />;
    case 'quick_item':
      return <Zap className={className} />;
    case 'comment':
      return <MessageSquare className={className} />;
    case 'seller':
      return <UserCheck className={className} />;
    case 'price_check':
      return <Tag className={className} />;
    case 'corte':
      return <Receipt className={className} />;
    case 'edit_date':
      return <CalendarClock className={className} />;
    case 'print_last':
      return <Printer className={className} />;
    case 'cfdi_last':
      return <FileCheck2 className={className} />;
    case 'orders':
      return <ShoppingCart className={className} />;
    case 'separator':
      return <Minus className={className} />;
    case 'scale':
      return <Scale className={className} />;
  }
}

export const PosToolsDropdown: React.FC<PosToolsMenuProps> = ({
  open,
  onClose,
  pinnedKeys,
  onTogglePin,
  heldCount,
  hasCartItems,
  activeSeller,
  lastSale,
  onAction,
}) => {
  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="max-h-[75vh] divide-y divide-slate-100 overflow-y-auto py-1 dark:divide-slate-800">
          {POS_ACTION_META.map((item) => {
            const pinned = pinnedKeys.includes(item.key);
            const disabled =
              (item.key === 'hold' && !hasCartItems && heldCount === 0) ||
              ((item.key === 'print_last' || item.key === 'cfdi_last') && !lastSale);

            return (
              <div
                key={item.key}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors ${
                  disabled
                    ? 'text-slate-400 dark:text-slate-600'
                    : 'text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onAction(item.key);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="shrink-0 text-blue-600 dark:text-blue-400">
                    {renderPosActionIcon(item.key)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">
                      {item.label}
                      {item.shortcut ? ` (${item.shortcut})` : ''}
                      {item.key === 'hold' && heldCount > 0 ? ` [${heldCount}]` : ''}
                    </div>
                    {item.key === 'seller' && (
                      <div className="truncate text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {activeSeller}
                      </div>
                    )}
                    {item.key === 'corte' && (
                      <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        Abrir resumen y corte
                      </div>
                    )}
                    {item.key === 'cfdi_last' && lastSale && (
                      <div className="text-[11px] text-slate-500">
                        Último ticket: #{lastSale.id} (${lastSale.total.toFixed(2)})
                      </div>
                    )}
                  </div>
                </button>
                {item.pinnable && (
                  <button
                    type="button"
                    title={pinned ? 'Desfijar acceso rápido' : 'Fijar en barra rápida'}
                    onClick={() => onTogglePin(item.key)}
                    className={`rounded-md p-1.5 transition-colors ${
                      pinned
                        ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 hover:bg-slate-200/70 hover:text-slate-600 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};

interface PosExtrasModalsProps {
  companyId: string;
  companyName: string;
  activeModal:
    | null
    | 'hold'
    | 'quotes'
    | 'multiservicios'
    | 'cash_move'
    | 'comment'
    | 'seller'
    | 'price_check'
    | 'edit_date'
    | 'cfdi_last'
    | 'orders'
    | 'scale';
  onClose: () => void;
  notify: (title: string, msg: string) => void;
  // Data
  inventario: ProductItem[];
  cotizaciones: QuoteRecord[];
  orders: PosOrderRecord[];
  onOrdersChange: (next: PosOrderRecord[]) => void;
  heldTickets: HeldSaleTicket[];
  onParkCurrent: (label: string) => void;
  onResumeHeld: (id: string) => void;
  onDeleteHeld: (id: string) => void;
  hasCartItems: boolean;
  onLoadQuote: (q: QuoteRecord) => void;
  onAddServiceLine: (line: SaleLineItem) => void;
  onQuickCashMove: (tipo: 'Entrada' | 'Salida', monto: number, concepto: string, metodo: string) => Promise<void>;
  saleComment: string;
  onSaleCommentChange: (val: string) => void;
  activeSeller: string;
  onSellerChange: (val: string) => void;
  sellerOptions: string[];
  customDate: string;
  onCustomDateChange: (val: string) => void;
  lastSale: SaleRecord | null;
  onCreateOrderFromCart: (cliente: string, telefono: string, nota: string) => Promise<void>;
  onLoadOrder: (order: PosOrderRecord) => void;
  scaleConfig: ScaleConfig;
  onSaveScaleConfig: (cfg: ScaleConfig) => Promise<void>;
}

export const PosExtrasModals: React.FC<PosExtrasModalsProps> = ({
  companyId,
  companyName,
  activeModal,
  onClose,
  notify,
  inventario,
  cotizaciones,
  orders,
  onOrdersChange,
  heldTickets,
  onParkCurrent,
  onResumeHeld,
  onDeleteHeld,
  hasCartItems,
  onLoadQuote,
  onAddServiceLine,
  onQuickCashMove,
  saleComment,
  onSaleCommentChange,
  activeSeller,
  onSellerChange,
  sellerOptions,
  customDate,
  onCustomDateChange,
  lastSale,
  onCreateOrderFromCart,
  onLoadOrder,
  scaleConfig,
  onSaveScaleConfig,
}) => {
  // Hold ticket
  const [holdLabel, setHoldLabel] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Multiservicios
  const [svcType, setSvcType] = useState('Recarga telefónica');
  const [svcProvider, setSvcProvider] = useState('');
  const [svcRef, setSvcRef] = useState('');
  const [svcAmount, setSvcAmount] = useState('');
  const [svcFee, setSvcFee] = useState('0');

  // Cash move
  const [cmType, setCmType] = useState<'Entrada' | 'Salida'>('Entrada');
  const [cmAmount, setCmAmount] = useState('');
  const [cmConcept, setCmConcept] = useState('');
  const [cmMethod, setCmMethod] = useState('Efectivo');
  const [cmBusy, setCmBusy] = useState(false);

  // Price check
  const [pcQuery, setPcQuery] = useState('');

  // Orders
  const [ordClient, setOrdClient] = useState('');
  const [ordPhone, setOrdPhone] = useState('');
  const [ordNote, setOrdNote] = useState('');

  // CFDI
  const [cfdiRfc, setCfdiRfc] = useState('');
  const [cfdiName, setCfdiName] = useState('');
  const [cfdiUso, setCfdiUso] = useState('G03');
  const [cfdiRegimen, setCfdiRegimen] = useState('601');
  const [cfdiCp, setCfdiCp] = useState('');
  const [cfdiEmail, setCfdiEmail] = useState('');
  const [cfdiNotes, setCfdiNotes] = useState('');
  const [cfdiBusy, setCfdiBusy] = useState(false);
  const [cfdiSaved, setCfdiSaved] = useState<CfdiRequestRecord | null>(null);

  // Scale draft
  const [scaleDraft, setScaleDraft] = useState<ScaleConfig>(scaleConfig);

  useEffect(() => {
    setConfirmDeleteId(null);
    if (activeModal === 'scale') {
      setScaleDraft(scaleConfig);
    }
  }, [activeModal, scaleConfig]);

  // Seller custom input
  const [customSeller, setCustomSeller] = useState('');

  const priceCheckMatches = useMemo(() => {
    const q = pcQuery.trim().toLowerCase();
    if (!q) return inventario.slice(0, 12);
    return inventario
      .filter(
        (p) =>
          p.codigo.toLowerCase().includes(q) ||
          (p.codigos || []).some((c) => c.toLowerCase().includes(q)) ||
          p.descripcion.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [inventario, pcQuery]);

  if (!activeModal) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      {/* 1. VENTA EN ESPERA */}
      {activeModal === 'hold' && (
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Clock className="h-5 w-5 text-blue-500" />
              <span>Ventas en espera (Alt + W)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>

          {hasCartItems && (
            <div className="mb-4 flex gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3">
              <input
                type="text"
                value={holdLabel}
                onChange={(e) => setHoldLabel(e.target.value)}
                placeholder="Etiqueta opcional (ej. Cliente playera azul)"
                className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={() => {
                  onParkCurrent(holdLabel.trim());
                  setHoldLabel('');
                  onClose();
                }}
                className="h-10 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Poner en espera
              </button>
            </div>
          )}

          <div className="max-h-72 space-y-2 overflow-y-auto">
            {heldTickets.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No hay ventas en espera.</p>
            ) : (
              heldTickets.map((t) => (
                <div
                  key={t.id}
                  className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-bold">{t.label}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.savedAt} · {t.items.length} línea(s) · {t.cliente}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ${t.total.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onResumeHeld(t.id);
                          setConfirmDeleteId(null);
                          onClose();
                        }}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Retomar
                      </button>
                      <button
                        type="button"
                        title="Eliminar venta en espera"
                        onClick={() => setConfirmDeleteId((cur) => (cur === t.id ? null : t.id))}
                        className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {confirmDeleteId === t.id && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-[11px]">
                      <span className="font-semibold text-red-700 dark:text-red-300">
                        ¿Seguro que deseas eliminar &quot;{t.label}&quot; (${t.total.toFixed(2)})?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteHeld(t.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-md bg-red-600 px-2.5 py-1 font-bold text-white hover:bg-red-700"
                        >
                          Sí, eliminar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 2. CARGAR COTIZACIONES */}
      {activeModal === 'quotes' && (
        <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <FolderOpen className="h-5 w-5 text-blue-500" />
              <span>Cargar Cotización al Carrito (Alt + B)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {cotizaciones.filter((q) => q.estado === 'Pendiente').length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No hay cotizaciones pendientes.</p>
            ) : (
              cotizaciones
                .filter((q) => q.estado === 'Pendiente')
                .slice()
                .reverse()
                .map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="font-bold">
                        Cotización #{q.id} · {q.cliente}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {q.fecha_registro} · {q.productos.length} partida(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ${q.total.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadQuote(q);
                          onClose();
                        }}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                      >
                        Cargar
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* 3. MULTISERVICIOS */}
      {activeModal === 'multiservicios' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const amount = Number(svcAmount || 0);
            const fee = Number(svcFee || 0);
            if (amount <= 0) return;
            onAddServiceLine({
              codigo: `SRV-${Date.now().toString().slice(-5)}`,
              descripcion: `${svcType}${svcProvider ? ` - ${svcProvider}` : ''}${svcRef ? ` (Ref: ${svcRef})` : ''}`,
              cantidad: 1,
              precio_venta: Number((amount + fee).toFixed(2)),
              precio_compra: amount,
            });
            notify('Multiservicios', `Agregado al ticket ($${(amount + fee).toFixed(2)}).`);
            onClose();
          }}
          className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Calculator className="h-5 w-5 text-blue-500" />
              <span>Multiservicios (Alt + E)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <select
            value={svcType}
            onChange={(e) => setSvcType(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option>Recarga telefónica</option>
            <option>Pago de servicio (Luz/Agua/Gas)</option>
            <option>Pago de Internet / Cable</option>
            <option>Depósito / Corresponsalía</option>
            <option>Impresión / Trámite / Comisión</option>
          </select>
          <input
            type="text"
            placeholder="Compañía / Proveedor (ej. Telcel, CFE)"
            value={svcProvider}
            onChange={(e) => setSvcProvider(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Número / Referencia"
            value={svcRef}
            onChange={(e) => setSvcRef(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Monto ($)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={svcAmount}
                onChange={(e) => setSvcAmount(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Comisión ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={svcFee}
                onChange={(e) => setSvcFee(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <button
            type="submit"
            className="h-11 w-full rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
          >
            Agregar al Ticket (${(Number(svcAmount || 0) + Number(svcFee || 0)).toFixed(2)})
          </button>
        </form>
      )}

      {/* 4. MOVIMIENTO DE CAJA */}
      {activeModal === 'cash_move' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!Number(cmAmount) || !cmConcept.trim()) return;
            setCmBusy(true);
            void onQuickCashMove(cmType, Number(cmAmount), cmConcept.trim(), cmMethod)
              .then(() => {
                setCmAmount('');
                setCmConcept('');
                onClose();
              })
              .finally(() => setCmBusy(false));
          }}
          className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Wallet className="h-5 w-5 text-emerald-500" />
              <span>Movimiento de caja (Alt + M)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['Entrada', 'Salida'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setCmType(t)}
                className={`h-10 rounded-xl text-xs font-bold ${
                  cmType === t
                    ? t === 'Entrada'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-red-600 text-white'
                    : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {t === 'Entrada' ? 'Entrada de Efectivo' : 'Salida / Retiro'}
              </button>
            ))}
          </div>
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            placeholder="Monto ($)"
            value={cmAmount}
            onChange={(e) => setCmAmount(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            required
            placeholder="Concepto / Motivo"
            value={cmConcept}
            onChange={(e) => setCmConcept(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={cmMethod}
            onChange={(e) => setCmMethod(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option>Efectivo</option>
            <option>Tarjeta</option>
            <option>Transferencia</option>
          </select>
          <button
            type="submit"
            disabled={cmBusy}
            className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {cmBusy ? 'Registrando...' : 'Registrar Movimiento'}
          </button>
        </form>
      )}

      {/* 6. COMENTARIO */}
      {activeModal === 'comment' && (
        <div className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <MessageSquare className="h-5 w-5 text-blue-500" />
              <span>Comentario del ticket (Alt + S)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <textarea
            rows={4}
            autoFocus
            value={saleComment}
            onChange={(e) => onSaleCommentChange(e.target.value)}
            placeholder="Notas de entrega, garantía, observaciones..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            onClick={onClose}
            className="h-10 w-full rounded-xl bg-blue-600 text-xs font-bold text-white"
          >
            Guardar comentario
          </button>
        </div>
      )}

      {/* 7. VENDEDOR */}
      {activeModal === 'seller' && (
        <div className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <UserCheck className="h-5 w-5 text-blue-500" />
              <span>Seleccionar Vendedor</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {sellerOptions.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  onSellerChange(name);
                  notify('Vendedor', `Ticket asignado a ${name}.`);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-semibold ${
                  activeSeller === name
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800'
                }`}
              >
                <span>{name}</span>
                {activeSeller === name && <span className="text-[10px] uppercase">Activo</span>}
              </button>
            ))}
          </div>
          <div className="flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <input
              type="text"
              placeholder="Otro nombre de vendedor..."
              value={customSeller}
              onChange={(e) => setCustomSeller(e.target.value)}
              className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => {
                if (!customSeller.trim()) return;
                onSellerChange(customSeller.trim());
                setCustomSeller('');
                onClose();
              }}
              className="h-10 rounded-xl bg-slate-800 px-4 text-xs font-semibold text-white dark:bg-blue-600"
            >
              Usar
            </button>
          </div>
        </div>
      )}

      {/* 8. CHECADOR DE PRECIOS */}
      {activeModal === 'price_check' && (
        <div className="w-full max-w-2xl space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Tag className="h-5 w-5 text-blue-500" />
              <span>Checador de precios (Alt + O / F12)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={pcQuery}
              onChange={(e) => setPcQuery(e.target.value)}
              placeholder="Escanea código de barras o escribe descripción..."
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {priceCheckMatches.map((p) => (
              <div
                key={p.codigo}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {p.fotos?.[0] && (
                    <img
                      src={buildUploadUrl(companyId, p.fotos[0])}
                      alt={p.descripcion}
                      className="h-12 w-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold">{p.descripcion}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {p.codigo} · Stock: {p.control_inventario === false ? '∞' : p.stock} {p.unidad}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    ${(p.precios_con_impuesto?.[0] ?? p.precio_1 ?? 0).toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    L2 ${(p.precios_con_impuesto?.[1] ?? 0).toFixed(2)} · L3 ${(p.precios_con_impuesto?.[2] ?? 0).toFixed(2)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10. EDITAR FECHA */}
      {activeModal === 'edit_date' && (
        <div className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <CalendarClock className="h-5 w-5 text-blue-500" />
              <span>Editar fecha de venta (Alt + L)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Deja vacío para usar la fecha y hora automática actual al cobrar.
          </p>
          <input
            type="datetime-local"
            value={customDate}
            onChange={(e) => onCustomDateChange(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onCustomDateChange('');
                onClose();
              }}
              className="h-10 flex-1 rounded-xl border border-slate-200 text-xs font-semibold dark:border-slate-700"
            >
              Usar fecha actual
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-10 flex-1 rounded-xl bg-blue-600 text-xs font-bold text-white"
            >
              Aplicar
            </button>
          </div>
        </div>
      )}

      {/* 12. FACTURAR ÚLTIMA VENTA (CFDI) */}
      {activeModal === 'cfdi_last' && lastSale && (
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <FileCheck2 className="h-5 w-5 text-blue-500" />
              <span>Facturar última venta (Ticket #{lastSale.id})</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setCfdiSaved(null);
                onClose();
              }}
            >
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          {cfdiSaved ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-800 dark:text-emerald-200">
                <strong>Solicitud registrada:</strong> {cfdiSaved.id} para el ticket #{cfdiSaved.saleId} por $
                {cfdiSaved.total.toFixed(2)} MXN.
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3 font-mono dark:border-slate-800">
                <div>Emisor: {companyName}</div>
                <div>RFC Receptor: {cfdiSaved.rfc}</div>
                <div>Razón Social: {cfdiSaved.razonSocial}</div>
                <div>Régimen: {cfdiSaved.regimenFiscal} · Uso CFDI: {cfdiSaved.usoCfdi}</div>
                <div>CP: {cfdiSaved.codigoPostal} · Correo: {cfdiSaved.correo}</div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-10 flex-1 rounded-xl bg-blue-600 text-xs font-bold text-white"
                >
                  Imprimir solicitud
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCfdiSaved(null);
                    onClose();
                  }}
                  className="h-10 flex-1 rounded-xl border border-slate-200 text-xs font-semibold dark:border-slate-700"
                >
                  Cerrar
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setCfdiBusy(true);
                void apiRequest<CfdiRequestRecord>('/api/pos/cfdi-requests', {
                  method: 'POST',
                  body: JSON.stringify({
                    saleId: lastSale.id,
                    total: lastSale.total,
                    rfc: cfdiRfc,
                    razonSocial: cfdiName,
                    usoCfdi: cfdiUso,
                    regimenFiscal: cfdiRegimen,
                    codigoPostal: cfdiCp,
                    correo: cfdiEmail,
                    notas: cfdiNotes,
                  }),
                })
                  .then((rec) => {
                    setCfdiSaved(rec);
                    notify('CFDI', `Solicitud de factura registrada para Ticket #${lastSale.id}.`);
                  })
                  .catch((err) => notify('Error CFDI', (err as Error).message))
                  .finally(() => setCfdiBusy(false));
              }}
              className="space-y-2.5 text-xs"
            >
              <div className="rounded-xl bg-slate-50 px-3 py-2 font-mono text-xs dark:bg-slate-950">
                Ticket #{lastSale.id} · Cliente: {lastSale.cliente} · Total: ${lastSale.total.toFixed(2)} MXN
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="RFC Receptor"
                  value={cfdiRfc}
                  onChange={(e) => setCfdiRfc(e.target.value.toUpperCase())}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono uppercase dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  required
                  placeholder="Código Postal Fiscal"
                  value={cfdiCp}
                  onChange={(e) => setCfdiCp(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Razón Social / Nombre Fiscal"
                value={cfdiName}
                onChange={(e) => setCfdiName(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={cfdiUso}
                  onChange={(e) => setCfdiUso(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-2.5 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="G03">G03 - Gastos en general</option>
                  <option value="G01">G01 - Adquisición de mercancías</option>
                  <option value="S01">S01 - Sin efectos fiscales</option>
                  <option value="I04">I04 - Equipo de cómputo</option>
                </select>
                <select
                  value={cfdiRegimen}
                  onChange={(e) => setCfdiRegimen(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-2.5 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="601">601 - General de Ley Personas Morales</option>
                  <option value="612">612 - Personas Físicas con Actividades</option>
                  <option value="626">626 - Régimen Simplificado (RESICO)</option>
                  <option value="616">616 - Sin obligaciones fiscales</option>
                </select>
              </div>
              <input
                type="email"
                placeholder="Correo electrónico para envío"
                value={cfdiEmail}
                onChange={(e) => setCfdiEmail(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                placeholder="Notas adicionales (opcional)"
                value={cfdiNotes}
                onChange={(e) => setCfdiNotes(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={cfdiBusy}
                className="h-11 w-full rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {cfdiBusy ? 'Registrando...' : 'Generar Solicitud de Factura CFDI'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* 13. CARGAR PEDIDO */}
      {activeModal === 'orders' && (
        <div className="w-full max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <ShoppingCart className="h-5 w-5 text-blue-500" />
              <span>Pedidos de clientes (Alt + P)</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>

          {hasCartItems && (
            <div className="space-y-2 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-xs">
              <div className="font-bold text-blue-800 dark:text-blue-200">
                Guardar carrito actual como pedido pendiente
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="Nombre del cliente"
                  value={ordClient}
                  onChange={(e) => setOrdClient(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="text"
                  placeholder="Teléfono"
                  value={ordPhone}
                  onChange={(e) => setOrdPhone(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Notas / Fecha de entrega"
                  value={ordNote}
                  onChange={(e) => setOrdNote(e.target.value)}
                  className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    void onCreateOrderFromCart(ordClient.trim(), ordPhone.trim(), ordNote.trim()).then(() => {
                      setOrdClient('');
                      setOrdPhone('');
                      setOrdNote('');
                    });
                  }}
                  className="h-9 rounded-lg bg-blue-600 px-3.5 font-semibold text-white"
                >
                  Guardar pedido
                </button>
              </div>
            </div>
          )}

          <div className="max-h-72 space-y-2 overflow-y-auto">
            {orders.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No hay pedidos guardados.</p>
            ) : (
              orders
                .slice()
                .reverse()
                .map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="font-bold">
                        Pedido #{o.id} · {o.cliente} ({o.estado})
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {o.fecha_registro} · {o.productos.length} art.
                        {o.nota ? ` · ${o.nota}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ${o.total.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadOrder(o);
                          onClose();
                        }}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Cargar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void apiRequest<PosOrderRecord[]>(`/api/pos/orders/${o.id}`, {
                            method: 'DELETE',
                          }).then(onOrdersChange);
                        }}
                        className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* 15. CONFIGURAR BÁSCULA ETIQUETADORA */}
      {activeModal === 'scale' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSaveScaleConfig(scaleDraft).then(onClose);
          }}
          className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Scale className="h-5 w-5 text-blue-500" />
              <span>Configurar Báscula Etiquetadora</span>
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-slate-400" />
            </button>
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-slate-800 dark:bg-slate-950">
            <input
              type="checkbox"
              checked={scaleDraft.enabled}
              onChange={(e) => setScaleDraft((d) => ({ ...d, enabled: e.target.checked }))}
            />
            <span>Activar lectura automática de etiquetas de báscula</span>
          </label>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Prefijo (ej. 20, 21)</label>
              <input
                type="text"
                value={scaleDraft.prefix}
                onChange={(e) => setScaleDraft((d) => ({ ...d, prefix: e.target.value.replace(/\D/g, '') }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Dígitos del PLU</label>
              <input
                type="number"
                min={3}
                max={7}
                value={scaleDraft.pluDigits}
                onChange={(e) => setScaleDraft((d) => ({ ...d, pluDigits: Number(e.target.value || 5) }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Codifica</label>
              <select
                value={scaleDraft.valueMode}
                onChange={(e) =>
                  setScaleDraft((d) => ({ ...d, valueMode: e.target.value as 'weight' | 'price' }))
                }
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="weight">Peso</option>
                <option value="price">Importe ($)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Dígitos valor</label>
              <input
                type="number"
                min={3}
                max={6}
                value={scaleDraft.valueDigits}
                onChange={(e) => setScaleDraft((d) => ({ ...d, valueDigits: Number(e.target.value || 5) }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Decimales</label>
              <input
                type="number"
                min={0}
                max={4}
                value={scaleDraft.decimals}
                onChange={(e) => setScaleDraft((d) => ({ ...d, decimals: Number(e.target.value ?? 3) }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Unidad</label>
              <select
                value={scaleDraft.unit}
                onChange={(e) => setScaleDraft((d) => ({ ...d, unit: e.target.value as 'kg' | 'g' }))}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="kg">Kilogramos (kg)</option>
                <option value="g">Gramos (g)</option>
              </select>
            </div>
          </div>
          <p className="rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-500 dark:bg-slate-950">
            Formato: {scaleDraft.prefix} + {'P'.repeat(scaleDraft.pluDigits)} + {'V'.repeat(scaleDraft.valueDigits)} + D
          </p>
          <button
            type="submit"
            className="h-11 w-full rounded-xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-700"
          >
            Guardar configuración
          </button>
        </form>
      )}
    </div>
  );
};
