import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  ChevronDown,
  ChevronUp,
  CreditCard,
  MessageSquareText,
  Printer,
  Wallet,
  X,
} from 'lucide-react';
import type { CashCutDetail, CashMovement, SaleRecord } from '../types/erp';

interface CashCutModalProps {
  open: boolean;
  companyName: string;
  username: string;
  caja: CashMovement[];
  ventas: SaleRecord[];
  openingPettyCash?: number;
  registerLabel?: string;
  onClose: () => void;
  onConfirmCut: (payload: { monto: number; concepto: string; corte_detalle: CashCutDetail }) => Promise<void>;
}

const MXN_DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeMethodKey(method: string): 'efectivo' | 'debito' | 'credito' | 'transferencia' | 'otros' {
  const m = (method || '').toLowerCase();
  if (m.includes('efectivo')) return 'efectivo';
  if (m.includes('débito') || m.includes('debito')) return 'debito';
  if (m.includes('crédito') || m.includes('credito')) return 'credito';
  if (m.includes('tarjeta')) return 'debito';
  if (m.includes('transfer')) return 'transferencia';
  return 'otros';
}

export const CashCutModal: React.FC<CashCutModalProps> = ({
  open,
  companyName,
  username,
  caja,
  ventas,
  openingPettyCash = 0,
  registerLabel,
  onClose,
  onConfirmCut,
}) => {
  const [periodMode, setPeriodMode] = useState<'hoy' | 'ultimo_corte' | 'fecha'>('hoy');
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [denomOpen, setDenomOpen] = useState(true);
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({});
  const [manualEfectivo, setManualEfectivo] = useState<string>('');
  const [contadoDebito, setContadoDebito] = useState<string>('0');
  const [contadoCredito, setContadoCredito] = useState<string>('0');
  const [contadoTransfer, setContadoTransfer] = useState<string>('0');
  const [contadoOtros, setContadoOtros] = useState<string>('0');
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [pettyAction, setPettyAction] = useState<'dejar' | 'retirar'>(
    openingPettyCash > 0 ? 'dejar' : 'retirar'
  );
  const [pettyLeaveAmt, setPettyLeaveAmt] = useState<string>(
    openingPettyCash > 0 ? String(openingPettyCash) : '0'
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPettyAction(openingPettyCash > 0 ? 'dejar' : 'retirar');
    setPettyLeaveAmt(openingPettyCash > 0 ? String(openingPettyCash) : '0');
  }, [open, openingPettyCash]);

  const summary = useMemo(() => {
    const lastCutIdx = (() => {
      for (let i = caja.length - 1; i >= 0; i--) {
        if (caja[i].tipo === 'Corte') return i;
      }
      return -1;
    })();
    const filterDate = periodMode === 'fecha' ? selectedDate : todayYmd();
    const movs =
      periodMode === 'ultimo_corte'
        ? caja.slice(lastCutIdx + 1)
        : caja.filter((m) => m.fecha_hora.startsWith(filterDate));

    const salesPeriod = ventas.filter((v) =>
      periodMode === 'ultimo_corte'
        ? lastCutIdx < 0 || v.fecha_registro >= (caja[lastCutIdx]?.fecha_hora || '')
        : v.fecha_registro.startsWith(filterDate)
    );

    const calc = {
      efectivoIn: 0,
      efectivoOut: 0,
      debito: 0,
      credito: 0,
      transferencia: 0,
      otros: 0,
    };

    for (const m of movs) {
      if (m.tipo === 'Corte') continue;
      const key = normalizeMethodKey(m.metodo_pago);
      const amt = Number(m.monto || 0);
      if (key === 'efectivo') {
        if (m.tipo === 'Entrada') calc.efectivoIn += amt;
        else calc.efectivoOut += amt;
      } else if (m.tipo === 'Entrada') {
        calc[key] += amt;
      } else {
        calc[key] -= amt;
      }
    }

    const efectivoCalculado = calc.efectivoIn - calc.efectivoOut;
    return {
      periodoLabel:
        periodMode === 'ultimo_corte'
          ? 'Desde el último corte'
          : `Fecha ${filterDate}`,
      efectivoIn: calc.efectivoIn,
      efectivoOut: calc.efectivoOut,
      efectivoCalculado,
      debitoCalculado: calc.debito,
      creditoCalculado: calc.credito,
      transferenciaCalculado: calc.transferencia,
      otrosCalculado: calc.otros,
      numVentas: salesPeriod.length,
    };
  }, [caja, ventas, periodMode, selectedDate]);

  const denomTotal = useMemo(() => {
    return MXN_DENOMINATIONS.reduce(
      (sum, d) => sum + d * Math.max(0, Number(denomCounts[String(d)] || 0)),
      0
    );
  }, [denomCounts]);

  const hasAnyDenom = Object.values(denomCounts).some((v) => Number(v || 0) > 0);
  const efectivoContado = hasAnyDenom ? denomTotal : Number(manualEfectivo || 0);
  const debitoNum = Number(contadoDebito || 0);
  const creditoNum = Number(contadoCredito || 0);
  const transferNum = Number(contadoTransfer || 0);
  const otrosNum = Number(contadoOtros || 0);

  const methodRows = [
    {
      key: 'efectivo',
      label: 'Efectivo',
      calculado: summary.efectivoCalculado,
      contado: efectivoContado,
      icon: Banknote,
    },
    {
      key: 'debito',
      label: 'Tarjeta de débito',
      calculado: summary.debitoCalculado,
      contado: debitoNum,
      icon: CreditCard,
    },
    {
      key: 'credito',
      label: 'Tarjeta de crédito',
      calculado: summary.creditoCalculado,
      contado: creditoNum,
      icon: CreditCard,
    },
    {
      key: 'transferencia',
      label: 'Transferencia',
      calculado: summary.transferenciaCalculado,
      contado: transferNum,
      icon: ArrowLeftRight,
    },
    {
      key: 'otros',
      label: 'Cheque / Otros',
      calculado: summary.otrosCalculado,
      contado: otrosNum,
      icon: Wallet,
    },
  ];

  const totalContado = methodRows.reduce((s, r) => s + r.contado, 0);
  const totalCalculado = methodRows.reduce((s, r) => s + r.calculado, 0);
  const totalDiferencia = totalContado - totalCalculado;

  if (!open) return null;

  const diffClass = (val: number) =>
    Math.abs(val) < 0.01
      ? 'text-slate-500 dark:text-slate-400'
      : val > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400';

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const retained =
        pettyAction === 'dejar'
          ? Number(Math.max(0, Number(pettyLeaveAmt || 0)).toFixed(2))
          : 0;
      const withdrawn =
        pettyAction === 'retirar'
          ? Number(Math.max(0, openingPettyCash || efectivoContado).toFixed(2))
          : 0;
      const pettySummaryText =
        pettyAction === 'dejar'
          ? `Caja chica retenida: $${retained.toFixed(2)}`
          : 'Caja chica retirada (queda en $0.00)';

      const detail: CashCutDetail = {
        periodo: summary.periodoLabel,
        notas: notes.trim() || undefined,
        denominaciones: hasAnyDenom ? denomCounts : undefined,
        metodos: methodRows.map((r) => ({
          metodo: r.label,
          calculado: Number(r.calculado.toFixed(2)),
          contado: Number(r.contado.toFixed(2)),
          diferencia: Number((r.contado - r.calculado).toFixed(2)),
        })),
        totalCalculado: Number(totalCalculado.toFixed(2)),
        totalContado: Number(totalContado.toFixed(2)),
        totalDiferencia: Number(totalDiferencia.toFixed(2)),
        efectivoEntradas: Number(summary.efectivoIn.toFixed(2)),
        efectivoSalidas: Number(summary.efectivoOut.toFixed(2)),
        numVentas: summary.numVentas,
        fondo_apertura: Number(openingPettyCash.toFixed(2)),
        caja_chica_accion: pettyAction,
        caja_chica_retenida: retained,
        caja_chica_retirada: withdrawn,
      };
      await onConfirmCut({
        monto: Number(efectivoContado.toFixed(2)),
        concepto: `Corte de Caja (${username}${registerLabel ? ` · ${registerLabel}` : ''}) · ${pettySummaryText}`,
        corte_detalle: detail,
      });
      setDenomCounts({});
      setManualEfectivo('');
      setContadoDebito('0');
      setContadoCredito('0');
      setContadoTransfer('0');
      setContadoOtros('0');
      setNotes('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header bar */}
        <div className="flex items-center justify-between bg-blue-700 px-4 py-3 text-white no-print">
          <div>
            <h3 className="text-base font-bold">Corte de caja</h3>
            <div className="text-[11px] text-blue-100">
              {companyName} · {username}
              {registerLabel ? ` · ${registerLabel}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex h-9 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-xs font-semibold hover:bg-white/25"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/15"
              aria-label="Cerrar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* Period selector */}
          <div className="flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="flex flex-wrap gap-1.5">
              {([
                { id: 'hoy', label: 'Hoy' },
                { id: 'ultimo_corte', label: 'Desde último corte' },
                { id: 'fecha', label: 'Por fecha' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodMode(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    periodMode === opt.id
                      ? 'bg-blue-700 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {periodMode === 'fecha' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            )}
          </div>

          {/* Currency summary badge */}
          <div className="flex items-center justify-between rounded-xl border border-blue-500/40 bg-blue-50 px-4 py-2.5 dark:bg-blue-950/30">
            <div className="flex items-center gap-2.5">
              <span className="text-xl" aria-hidden="true">🇲🇽</span>
              <div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">MXN</div>
                <div className="font-mono text-sm font-bold text-blue-700 tabular-nums dark:text-blue-300">
                  ${efectivoContado.toFixed(2)}
                </div>
              </div>
            </div>
            <div className="text-right text-[11px] text-slate-600 dark:text-slate-300">
              <div>{summary.periodoLabel}</div>
              <div>
                Entradas: <strong className="text-emerald-600">${summary.efectivoIn.toFixed(2)}</strong> · Salidas:{' '}
                <strong className="text-red-600">-${summary.efectivoOut.toFixed(2)}</strong>
              </div>
            </div>
          </div>

          {/* Efectivo card with expandable denomination counter */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
            <div className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Banknote className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                    <span>Efectivo</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDenomOpen((o) => !o)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline dark:text-blue-400 no-print"
                  >
                    <span>Contado (Billetes y Monedas)</span>
                    {denomOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="min-w-[190px] space-y-1 text-right">
                  <div className="text-[11px] text-slate-500">Contado</div>
                  {hasAnyDenom ? (
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums dark:text-white">
                      ${denomTotal.toFixed(2)}
                    </div>
                  ) : (
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={manualEfectivo}
                      onChange={(e) => setManualEfectivo(e.target.value)}
                      className="w-36 border-b border-slate-300 bg-transparent text-right font-mono text-base font-bold outline-none tabular-nums focus:border-blue-600 dark:border-slate-700"
                    />
                  )}
                  <div className="text-xs text-slate-500">
                    Calculado por el sistema{' '}
                    <span className="font-mono font-bold text-blue-600 tabular-nums dark:text-blue-400">
                      ${summary.efectivoCalculado.toFixed(2)}
                    </span>
                  </div>
                  <div className={`text-xs font-bold tabular-nums ${diffClass(efectivoContado - summary.efectivoCalculado)}`}>
                    Diferencia ${(efectivoContado - summary.efectivoCalculado).toFixed(2)}
                  </div>
                </div>
              </div>
            </div>

            {denomOpen && (
              <div className="border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                  <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-100 px-3 py-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    <span>Cantidad</span>
                    <span>Denominación</span>
                    <span>Total</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {MXN_DENOMINATIONS.map((denom) => {
                      const key = String(denom);
                      const count = Number(denomCounts[key] || 0);
                      const rowTotal = denom * count;
                      return (
                        <div key={key} className="grid grid-cols-3 items-center px-2 py-1 text-xs">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={count === 0 ? '' : count}
                            placeholder="0"
                            onChange={(e) => {
                              const nextVal = Math.max(0, Math.floor(Number(e.target.value || 0)));
                              setDenomCounts((prev) => ({ ...prev, [key]: nextVal }));
                            }}
                            className="h-8 w-full rounded-md bg-transparent text-center font-mono font-semibold outline-none focus:bg-blue-50 dark:focus:bg-blue-950/30"
                          />
                          <div className="text-center font-mono font-medium text-slate-700 tabular-nums dark:text-slate-200">
                            ${denom.toFixed(2)}
                          </div>
                          <div className="rounded bg-slate-100 py-1 text-center font-mono font-semibold text-slate-600 tabular-nums dark:bg-slate-900 dark:text-slate-300">
                            ${rowTotal.toFixed(2)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Other payment methods */}
          {([
            {
              label: 'Tarjeta de débito',
              icon: CreditCard,
              val: contadoDebito,
              setVal: setContadoDebito,
              calc: summary.debitoCalculado,
            },
            {
              label: 'Tarjeta de crédito',
              icon: CreditCard,
              val: contadoCredito,
              setVal: setContadoCredito,
              calc: summary.creditoCalculado,
            },
            {
              label: 'Transferencia',
              icon: ArrowLeftRight,
              val: contadoTransfer,
              setVal: setContadoTransfer,
              calc: summary.transferenciaCalculado,
            },
            {
              label: 'Cheque / Otros',
              icon: Wallet,
              val: contadoOtros,
              setVal: setContadoOtros,
              calc: summary.otrosCalculado,
            },
          ]).map((row) => {
            const Icon = row.icon;
            const num = Number(row.val || 0);
            const diff = num - row.calc;
            return (
              <div
                key={row.label}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Icon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <span>{row.label}</span>
                </div>
                <div className="min-w-[190px] space-y-1 text-right">
                  <div className="text-[11px] text-slate-500">Contado</div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={row.val}
                    onChange={(e) => row.setVal(e.target.value)}
                    className="w-36 border-b border-slate-300 bg-transparent text-right font-mono text-base font-bold outline-none tabular-nums focus:border-blue-600 dark:border-slate-700"
                  />
                  <div className="text-xs text-slate-500">
                    Calculado por el sistema{' '}
                    <span className="font-mono font-bold text-blue-600 tabular-nums dark:text-blue-400">
                      ${row.calc.toFixed(2)}
                    </span>
                  </div>
                  <div className={`text-xs font-bold tabular-nums ${diffClass(diff)}`}>
                    Diferencia ${diff.toFixed(2)}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Petty Cash (Caja Chica) Closing Decision */}
          <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-50/70 p-4 dark:border-amber-500/25 dark:bg-amber-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-300">
                Estado de Caja Chica al Cerrar
              </div>
              <span className="font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-400">
                Fondo de apertura: ${openingPettyCash.toFixed(2)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPettyAction('dejar')}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  pettyAction === 'dejar'
                    ? 'border-emerald-600 bg-emerald-600/15 font-bold text-emerald-900 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <div>Dejar caja chica en caja</div>
                <div className="mt-0.5 text-[10px] font-normal opacity-80">
                  Se conserva fondo para el siguiente turno
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPettyAction('retirar')}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  pettyAction === 'retirar'
                    ? 'border-red-600 bg-red-600/15 font-bold text-red-900 dark:text-red-200'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <div>Retirar todo (Caja queda en $0.00)</div>
                <div className="mt-0.5 text-[10px] font-normal opacity-80">
                  No queda fondo en caja al cerrar
                </div>
              </button>
            </div>
            {pettyAction === 'dejar' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="text-xs font-medium text-amber-900 dark:text-amber-200">
                  Monto que queda en caja chica:
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={pettyLeaveAmt}
                  onChange={(e) => setPettyLeaveAmt(e.target.value)}
                  className="h-9 w-32 rounded-lg border border-amber-300 bg-white px-2.5 text-right font-mono text-sm font-bold outline-none focus:border-emerald-600 dark:border-amber-700 dark:bg-slate-950"
                />
              </div>
            )}
            <div className="flex items-center justify-between border-t border-amber-300/60 pt-2 text-[11px] font-bold dark:border-amber-700/40">
              <span>Efectivo neto a retirar / entregar del corte:</span>
              <span className="font-mono text-sm text-slate-900 dark:text-white">
                $
                {Math.max(
                  0,
                  efectivoContado - (pettyAction === 'dejar' ? Number(pettyLeaveAmt || 0) : 0)
                ).toFixed(2)}
              </span>
            </div>
          </div>

          {showNotes && (
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observaciones del corte (ej. billete roto, retiro para cambio, aclaración...)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          )}
        </div>

        {/* Footer totals & action */}
        <div className="space-y-2.5 border-t border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
          <div className="space-y-0.5 text-right text-xs">
            <div>
              Total Contado:{' '}
              <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                ${totalContado.toFixed(2)}
              </span>
            </div>
            <div>
              Total Calculado por el sistema:{' '}
              <span className="font-mono font-bold text-blue-600 tabular-nums dark:text-blue-400">
                ${totalCalculado.toFixed(2)}
              </span>
            </div>
            <div className={`font-bold ${diffClass(totalDiferencia)}`}>
              Total Diferencia: <span className="font-mono tabular-nums">${totalDiferencia.toFixed(2)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              title="Agregar comentario al corte"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 text-blue-600 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/30"
            >
              <MessageSquareText className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleConfirm()}
              className="min-h-[44px] flex-1 rounded-xl bg-emerald-600 text-sm font-bold tracking-wide text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving ? 'GUARDANDO CORTE...' : 'REALIZAR CORTE DE CAJA'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
