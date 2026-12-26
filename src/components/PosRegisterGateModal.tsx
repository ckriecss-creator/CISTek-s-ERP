import React, { useState } from 'react';
import { Building2, Check, Monitor, X } from 'lucide-react';
import type { PosRegisterDef } from '../types/erp';

interface PosRegisterGateModalProps {
  open: boolean;
  registers: PosRegisterDef[];
  currentRegisterId?: string;
  username: string;
  canDismiss: boolean;
  onSelect: (reg: PosRegisterDef, rememberDevice: boolean) => void;
  onClose: () => void;
}

export const PosRegisterGateModal: React.FC<PosRegisterGateModalProps> = ({
  open,
  registers,
  currentRegisterId,
  username,
  canDismiss,
  onSelect,
  onClose,
}) => {
  const activeList = registers.filter((r) => r.activa !== false);
  const [selectedId, setSelectedId] = useState<string>(
    currentRegisterId || activeList[0]?.id || ''
  );
  const [remember, setRemember] = useState(true);

  if (!open) return null;

  const chosen = activeList.find((r) => r.id === selectedId) || activeList[0];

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
                Selecciona tu Caja Activa
              </h3>
              <p className="text-xs text-slate-500">
                Hola <strong className="text-slate-700 dark:text-slate-300">{username}</strong>, indica en qué caja registrada trabajarás hoy.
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

        <div className="max-h-64 space-y-2 overflow-y-auto">
          {activeList.map((reg) => {
            const isSel = reg.id === (chosen?.id || '');
            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => setSelectedId(reg.id)}
                className={`flex min-h-[58px] w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                  isSel
                    ? 'border-blue-600 bg-blue-600/10'
                    : 'border-slate-200 bg-slate-50 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950'
                }`}
              >
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Caja #{reg.numero} · {reg.nombre}
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-slate-500">
                    <Building2 className="h-3 w-3" />
                    <span>Sucursal: {reg.sucursal || 'Matriz'}</span>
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

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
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
          onClick={() => chosen && onSelect(chosen, remember)}
          className="mt-4 min-h-[46px] w-full rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          Confirmar Caja Activa
        </button>
      </div>
    </div>
  );
};
