import React, { useRef, useState } from 'react';
import { BellRing, Trash2, Upload, Volume2, X } from 'lucide-react';
import {
  dispatchSystemNotification,
  DEFAULT_NOTIFICATION_DURATION_SECONDS,
} from '../lib/notifications';
import {
  clearCustomSound,
  DEFAULT_SOUND_BY_CATEGORY,
  getCustomSound,
  playSoundForCategory,
  saveCustomSoundDataUrl,
  SOUND_CATALOG,
  type SoundCategory,
} from '../lib/soundCatalog';
import type { UserPreferences } from '../types/erp';

interface PreferencesModalProps {
  open: boolean;
  userId?: string;
  prefs: UserPreferences;
  onSave: (prefs: UserPreferences) => Promise<void>;
  onClose: () => void;
}

const SOUND_ROWS: Array<{
  category: SoundCategory;
  prefKey: 'sound_alert' | 'sound_urgent' | 'sound_calendar' | 'sound_chat';
  label: string;
  hint: string;
}> = [
  {
    category: 'alert',
    prefKey: 'sound_alert',
    label: 'Alertas (Generador y Tareas)',
    hint: 'Por default: Campana Clásica',
  },
  {
    category: 'urgent',
    prefKey: 'sound_urgent',
    label: 'Alertas Urgentes (Prioridad Alta)',
    hint: 'Por default: Alarma Urgente Doble',
  },
  {
    category: 'calendar',
    prefKey: 'sound_calendar',
    label: 'Alertas de Calendario',
    hint: 'Por default: Timbre de Calendario',
  },
  {
    category: 'chat',
    prefKey: 'sound_chat',
    label: 'Mensajes (Chat General / Directo)',
    hint: 'Por default: Chime Suave',
  },
];

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  open,
  userId,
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
  const [notifDuration, setNotifDuration] = useState<number>(
    prefs.notif_duration || DEFAULT_NOTIFICATION_DURATION_SECONDS
  );
  const [soundAlert, setSoundAlert] = useState<string>(
    prefs.sound_alert || DEFAULT_SOUND_BY_CATEGORY.alert
  );
  const [soundUrgent, setSoundUrgent] = useState<string>(
    prefs.sound_urgent || DEFAULT_SOUND_BY_CATEGORY.urgent
  );
  const [soundCalendar, setSoundCalendar] = useState<string>(
    prefs.sound_calendar || DEFAULT_SOUND_BY_CATEGORY.calendar
  );
  const [soundChat, setSoundChat] = useState<string>(
    prefs.sound_chat || DEFAULT_SOUND_BY_CATEGORY.chat
  );
  const [customNames, setCustomNames] = useState<Record<SoundCategory, string | null>>(() => ({
    alert: getCustomSound(userId, 'alert')?.name || null,
    urgent: getCustomSound(userId, 'urgent')?.name || null,
    calendar: getCustomSound(userId, 'calendar')?.name || null,
    chat: getCustomSound(userId, 'chat')?.name || null,
  }));
  const [uploadError, setUploadError] = useState('');
  const [saving, setSaving] = useState(false);

  const fileInputRefs = useRef<Record<SoundCategory, HTMLInputElement | null>>({
    alert: null,
    urgent: null,
    calendar: null,
    chat: null,
  });

  if (!open) return null;

  const getSoundVal = (cat: SoundCategory): string => {
    if (cat === 'alert') return soundAlert;
    if (cat === 'urgent') return soundUrgent;
    if (cat === 'calendar') return soundCalendar;
    return soundChat;
  };

  const setSoundVal = (cat: SoundCategory, val: string) => {
    if (cat === 'alert') setSoundAlert(val);
    else if (cat === 'urgent') setSoundUrgent(val);
    else if (cat === 'calendar') setSoundCalendar(val);
    else setSoundChat(val);
  };

  const handleUploadCustomSound = (category: SoundCategory, file?: File | null) => {
    if (!file) return;
    setUploadError('');
    if (file.size > 1024 * 1024) {
      setUploadError('El archivo de audio debe pesar máximo 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const dataUrl = String(reader.result || '');
        saveCustomSoundDataUrl(userId, category, file.name, dataUrl);
        setCustomNames((prev) => ({ ...prev, [category]: file.name }));
        setSoundVal(category, '__custom__');
        playSoundForCategory({ category, soundId: '__custom__', userId });
      } catch (err) {
        setUploadError((err as Error).message);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearCustomSound = (category: SoundCategory) => {
    clearCustomSound(userId, category);
    setCustomNames((prev) => ({ ...prev, [category]: null }));
    setSoundVal(category, DEFAULT_SOUND_BY_CATEGORY[category]);
  };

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
        notif_duration: Math.max(3, Math.min(60, Number(notifDuration || 10))),
        sound_alert: soundAlert,
        sound_urgent: soundUrgent,
        sound_calendar: soundCalendar,
        sound_chat: soundChat,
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
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Personalizar Entorno y Alertas
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Apariencia */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tema Visual
              </label>
              <select
                value={tema}
                onChange={(e) => setTema(e.target.value as 'dark' | 'light')}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="dark">Modo Oscuro</option>
                <option value="light">Modo Claro</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Formato de Reloj
              </label>
              <select
                value={formatoHora}
                onChange={(e) => setFormatoHora(e.target.value as '12' | '24')}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="12">12 Horas (AM / PM)</option>
                <option value="24">24 Horas</option>
              </select>
            </div>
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
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="layout-left">Izquierda (Panel Clásico)</option>
              <option value="layout-right">Derecha (Panel Inverso)</option>
              <option value="layout-bottom">Abajo (Barra Horizontal)</option>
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

          {/* Notificaciones y Sonidos (20 sonidos + PC / Android) */}
          <div className="space-y-4 rounded-2xl border border-blue-500/25 bg-blue-50/40 p-4 dark:bg-blue-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                <BellRing className="h-4 w-4" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Alertas y Sonidos (Windows y Android)
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  void dispatchSystemNotification({
                    title: 'Prueba de Notificación Visible',
                    body: `Permanecerá visible ${notifDuration} segundos con tu sonido seleccionado.`,
                    priority: 'Media',
                    soundId: soundAlert,
                    userId,
                    durationSeconds: notifDuration,
                    tag: 'cistek-test-notif',
                  })
                }
                className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
              >
                Probar aviso
              </button>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label className="font-medium text-slate-700 dark:text-slate-200">
                  Tiempo visible en pantalla
                </label>
                <span className="font-mono font-bold text-blue-600 tabular-nums dark:text-blue-400">
                  {notifDuration} segundos
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={60}
                value={notifDuration}
                onChange={(e) => setNotifDuration(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Por default 10 segundos para todas las notificaciones en Windows y Android.
              </p>
            </div>

            {uploadError && (
              <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {uploadError}
              </div>
            )}

            <div className="space-y-3">
              {SOUND_ROWS.map((row) => {
                const value = getSoundVal(row.category);
                const customName = customNames[row.category];
                return (
                  <div
                    key={row.category}
                    className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {row.label}
                        </div>
                        <div className="text-[10px] text-slate-500">{row.hint}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          ref={(el) => {
                            fileInputRefs.current[row.category] = el;
                          }}
                          type="file"
                          accept="audio/mpeg,audio/wav,audio/ogg,audio/*"
                          className="hidden"
                          onChange={(e) => {
                            handleUploadCustomSound(row.category, e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRefs.current[row.category]?.click()}
                          title="Subir sonido desde tu ordenador (.mp3, .wav, .ogg)"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Upload className="h-3 w-3" />
                          <span>PC</span>
                        </button>
                        {customName && (
                          <button
                            type="button"
                            onClick={() => handleClearCustomSound(row.category)}
                            title="Quitar audio personalizado"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={value}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setSoundVal(row.category, nextVal);
                          playSoundForCategory({
                            category: row.category,
                            soundId: nextVal,
                            userId,
                          });
                        }}
                        className="min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      >
                        {customName && (
                          <option value="__custom__">Personalizado: {customName}</option>
                        )}
                        {SOUND_CATALOG.map((snd) => (
                          <option key={snd.id} value={snd.id}>
                            {snd.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          playSoundForCategory({
                            category: row.category,
                            soundId: value,
                            userId,
                          })
                        }
                        aria-label={`Probar sonido de ${row.label}`}
                        className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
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
