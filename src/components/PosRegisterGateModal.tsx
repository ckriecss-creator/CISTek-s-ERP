import React, { useEffect, useState } from 'react';
import { Banknote, Building2, Check, Monitor, X } from 'lucide-react';
import type { PosRegisterDef } from '../types/erp';

interface PosRegisterGateModalProps {
  open: boolean;
  registers: PosRegisterDef[];
  currentRegisterId?: string;
  username: string;
  canDismiss: boolean;
  lastRetainedByRegister?: Record<string, number>;
  initialPettyCash?: number;
  onSelect: (
    reg: PosRegisterDef,
    rememberDevice: boolean,
    pettyCash: number,
    recordOpeningEntry: boolean
  ) => void;
  onClose: () => void;
}

export const PosRegisterGateModal: React.FC<PosRegisterGateModalProps> = ({
  open,
  registers,
  currentRegisterId,
  username,
  canDismiss,
  lastRetainedByRegister = {},
  initialPettyCash = 0,
  onSelect,
  onClose,
}) => {
  const activeList = registers.filter((r) => r.activa !== false);
  const [selectedId, setSelectedId] = useState<string>(
    currentRegisterId || activeList[0]?.id || ''
  );
  const [remember, setRemember] = useState(true);
  const [pettyCash, setPettyCash] = useState<string>(
    initialPettyCash > 0 ? String(initialPettyCash) : ''
  );
  const [recordOpening, setRecordOpening] = useState(!canDismiss);

  useEffect(() => {
    if (!open) return;
    const targetId = currentRegisterId || activeList[0]?.id || '';
    setSelectedId(targetId);
    const retained = lastRetainedByRegister[targetId];
    if (retained !== undefined && retained > 0) {
      setPettyCash(String(retained));
    } else if (initialPettyCash > 0) {
      setPettyCash(String(initialPettyCash));
    } else {
      setPettyCash('');
    }
    setRecordOpening(!canDismiss);
  }, [open, currentRegisterId]);

  if (!open) return null;

  const chosen = activeList.find((r) => r.id === selectedId) || activeList[0];
  const lastRetained = chosen ? lastRetainedByRegister[chosen.id] : undefined;
  const parsedPetty = Math.max(0, Number(pettyCash || 0));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400">
              <Monitor className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Selecciona tu Caja y Caja Chica
              </h3>
              <p className="text-xs text-slate-500">
                Hola <strong className="text-slate-700 dark:text-slate-300">{username}</strong>, indica en qué caja trabajarás y el fondo inicial.
              </p>
            </div>
          </div>
          {canDismiss && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="max-h-52 space-y-2 overflow-y-auto">
          {activeList.map((reg) => {
            const isSel = reg.id === (chosen?.id || '');
            const prevAmt = lastRetainedByRegister[reg.id];
            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => {
                  setSelectedId(reg.id);
                  if (prevAmt !== undefined && prevAmt > 0) {
                    setPettyCash(String(prevAmt));
                  } else if (prevAmt === 0) {
                    setPettyCash('0');
                  }
                }}
                className={`flex min-h-[56px] w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left transition-colors ${
                  isSel
                    ? 'border-blue-600 bg-blue-600/10'
                    : 'border-slate-200 bg-slate-50 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950'
                }`}
              >
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Caja #{reg.numero} · {reg.nombre}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="h-3 w-3" />
                      Sucursal: {reg.sucursal || 'Matriz'}
                    </span>
                    {prevAmt !== undefined && (
                      <span
                        className={`font-mono font-semibold ${
                          prevAmt > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        Último cierre: ${prevAmt.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                {isSel && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Manual Petty Cash (Caja Chica) Section */}
        <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-50/70 p-3.5 dark:border-emerald-500/20 dark:bg-emerald-950/20">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <Banknote className="h-4 w-4" />
              <span>Monto de Caja Chica (Fondo Inicial MXN)</span>
            </label>
            {lastRetained !== undefined && (
              <span className="font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                {lastRetained > 0 ? `Dejada: $${lastRetained.toFixed(2)}` : 'Cerró en $0.00'}
              </span>
            )}
          </div>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-2.5 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
              $
            </span>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="0.00"
              value={pettyCash}
              onChange={(e) => setPettyCash(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-emerald-300 bg-white pl-7 pr-3 font-mono text-sm font-bold text-slate-900 outline-none focus:border-emerald-600 dark:border-emerald-700/60 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-emerald-900/80 dark:text-emerald-200/80">
            <input
              type="checkbox"
              checked={recordOpening}
              onChange={(e) => setRecordOpening(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-emerald-600"
            />
            <span>Registrar entrada de apertura en Caja (si el monto es mayor a $0)</span>
          </label>
        </div>

        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="h-4 w-4 rounded accent-blue-600"
          />
          <span>Recordar esta caja en este equipo</span>
        </label>

        <button
          type="button"
          disabled={!chosen}
          onClick={() => chosen && onSelect(chosen, remember, parsedPetty, recordOpening)}
          className="mt-4 min-h-[46px] w-full rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          Confirmar Caja y Abrir Turno (${parsedPetty.toFixed(2)})
        </button>
      </div>
    </div>
  );
};
