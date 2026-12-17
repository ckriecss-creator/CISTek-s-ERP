import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { UserPreferences } from '../types/erp';

interface PreferencesModalProps {
  open: boolean;
  prefs: UserPreferences;
  onSave: (prefs: UserPreferences) => Promise<void>;
  onClose: () => void;
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  prefs,
  onSave,
  onClose,
}) => {
  const [tema, setTema] = useState<'dark' | 'light'>(prefs.tema || 'dark');
  const [layout, setLayout] = useState<'layout-left' | 'layout-right' | 'layout-bottom'>(
    prefs.layout || 'layout-left'
  );
  const [chatSize, setChatSize] = useState<number>(prefs.chat_size || 13);
  const [formatoHora, setFormatoHora] = useState<'12' | '24'>(prefs.formato_hora || '12');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...prefs,
        tema,
        layout,
        chat_size: chatSize,
        formato_hora: formatoHora,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Personalizar Entorno</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Tema Visual
            </label>
            <select
              value={tema}
              onChange={(e) => setTema(e.target.value as 'dark' | 'light')}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="dark">Modo Oscuro</option>
              <option value="light">Modo Claro</option>
            </select>
          </div>

          <div className="hidden lg:block">
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Ubicación del Menú en PC
            </label>
            <select
              value={layout}
              onChange={(e) =>
                setLayout(e.target.value as 'layout-left' | 'layout-right' | 'layout-bottom')
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="layout-left">Izquierda (Panel Clásico)</option>
              <option value="layout-right">Derecha (Panel Inverso)</option>
              <option value="layout-bottom">Abajo (Barra Horizontal)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Formato de Reloj
            </label>
            <select
              value={formatoHora}
              onChange={(e) => setFormatoHora(e.target.value as '12' | '24')}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="12">12 Horas (AM / PM)</option>
              <option value="24">24 Horas</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Tamaño de Texto en Chat ({chatSize}px)
            </label>
            <input
              type="range"
              min={11}
              max={18}
              value={chatSize}
              onChange={(e) => setChatSize(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>
        </div>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Guardando...' : 'Aplicar Cambios'}
          </button>
        </div>
      </form>
    </div>
  );
};
