import React, { useCallback, useEffect, useState } from 'react';
import { Download, Monitor, RefreshCw, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { apiRequest, getAuthToken } from '../lib/api';
import { buildApiUrl } from '../lib/serverConnection';
import type { CyberStatePayload, CyberStation } from '../types/erp';

interface CyberBlockersSectionProps {
  open: boolean;
  notify?: (title: string, msg: string) => void;
}

export const CyberBlockersSection: React.FC<CyberBlockersSectionProps> = ({ open, notify }) => {
  const [state, setState] = useState<CyberStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadStations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<CyberStatePayload>('/api/cyber/state');
      setState(res);
    } catch (err) {
      setError((err as Error).message || 'No se pudieron consultar los equipos Cyber.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadStations();
  }, [open, loadStations]);

  const handleDownload = async (st: CyberStation, kind: 'windows' | 'html') => {
    const key = `${st.id}:${kind}`;
    setDownloadingId(key);
    try {
      const serverBase = state?.config?.servidorUrl?.trim() || window.location.origin;
      const serverParam = encodeURIComponent(serverBase);
      const url = buildApiUrl(
        `/api/cyber/stations/${encodeURIComponent(st.id)}/download/${kind}?serverUrl=${serverParam}`
      );
      const token = getAuthToken();
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('No se pudo descargar el bloqueador.');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      const safe = st.nombre.replace(/[^a-zA-Z0-9_-]/g, '_');
      a.download = `CISTek_Bloqueador_${safe}.${kind === 'windows' ? 'bat' : 'html'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objUrl);
      notify?.(
        'Bloqueador Descargado',
        kind === 'windows'
          ? `Archivo Windows (.bat) listo para instalar en ${st.nombre}.`
          : `Bloqueador HTML offline listo para abrir en ${st.nombre}.`
      );
    } catch (err) {
      notify?.('Cyber · Error', (err as Error).message);
    } finally {
      setDownloadingId(null);
    }
  };

  const stations = state?.stations || [];
  const nowTs = Date.now();

  return (
    <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
          <Monitor className="h-4 w-4" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Bloqueadores Cyber Registrados
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void loadStations()}
          disabled={loading}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Descarga el bloqueador vinculado a cada equipo. Opera conectado a{' '}
        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
          {state?.config?.servidorNombre || 'Servidor Principal Cyber'}
        </span>{' '}
        y mantiene la última carga si se corta internet.
      </p>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {!loading && stations.length === 0 && !error && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
          Aún no hay equipos registrados en el módulo Cyber. Regístralos en Cyber → Configuración.
        </div>
      )}

      {stations.length > 0 && (
        <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
          {stations.map((st) => {
            const isOnline = Boolean(st.lastSeenTs && nowTs - st.lastSeenTs < 35_000);
            return (
              <div
                key={st.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {st.nombre}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        isOnline
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {isOnline ? <Wifi className="h-2.5 w-2.5" /> : <WifiOff className="h-2.5 w-2.5" />}
                      {isOnline ? 'En línea' : 'Sin señal'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                    <span>{st.grupo}</span>
                    {st.ipLabel && <span className="font-mono">{st.ipLabel}</span>}
                    {state?.config?.offlineAdminConfigured && (
                      <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="h-2.5 w-2.5" />
                        Desbloqueo offline listo
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    disabled={downloadingId !== null}
                    onClick={() => void handleDownload(st, 'windows')}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Download className="h-3 w-3" />
                    <span>{downloadingId === `${st.id}:windows` ? '...' : 'Win .bat'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId !== null}
                    onClick={() => void handleDownload(st, 'html')}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Download className="h-3 w-3" />
                    <span>{downloadingId === `${st.id}:html` ? '...' : 'HTML'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
