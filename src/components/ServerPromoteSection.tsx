import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Laptop,
  RefreshCw,
  Server,
  Smartphone,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { apiRequest, getAuthToken } from '../lib/api';
import {
  getCustomServerBaseUrl,
  getEffectiveServerOrigin,
  isElectronApp,
  isNativeCapacitorApp,
  normalizeBaseUrl,
  setCustomServerBaseUrl,
} from '../lib/serverConnection';
import type { PublicCompany } from '../types/erp';

interface ServerStatusInfo {
  ok: boolean;
  host: string;
  port: number;
  lanUrls: string[];
  tailscaleUrls: string[];
  connectedClients: number;
  version: string;
  companyId: string;
  companyName: string;
  companiesCount: number;
  uploadsCount: number;
  uploadsSizeBytes: number;
  jsonFilesCount: number;
}

interface PromoteResult {
  ok: boolean;
  sourceOrigin: string;
  restoredFiles: number;
  restoredUsers: number;
  downloadedUploads: number;
  failedUploads: number;
  prePromoteBackup: string;
  localServerInfo: {
    host: string;
    port: number;
    lanUrls: string[];
    tailscaleUrls: string[];
    version: string;
  };
}

interface ServerPromoteSectionProps {
  company: PublicCompany;
  notify: (title: string, msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const ServerPromoteSection: React.FC<ServerPromoteSectionProps> = ({ company, notify }) => {
  const isElectron = isElectronApp();
  const isAndroid = isNativeCapacitorApp();
  const customRemote = getCustomServerBaseUrl();
  const activeOrigin = getEffectiveServerOrigin();
  const isLocalHostOrigin = (() => {
    try {
      const h = new URL(activeOrigin).hostname.toLowerCase();
      return h === 'localhost' || h === '127.0.0.1';
    } catch {
      return false;
    }
  })();

  const isLocalNodeServer = !isAndroid && (isElectron || isLocalHostOrigin);
  const isCurrentlyPointingRemote = Boolean(customRemote) && !(() => {
    try {
      const h = new URL(customRemote).hostname.toLowerCase();
      return h === 'localhost' || h === '127.0.0.1';
    } catch {
      return false;
    }
  })();

  const [status, setStatus] = useState<ServerStatusInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [sourceUrl, setSourceUrl] = useState(customRemote || '');
  const [sourceToken, setSourceToken] = useState('');
  const [includeUploads, setIncludeUploads] = useState(true);
  const [promoting, setPromoting] = useState(false);
  const [promoteError, setPromoteError] = useState('');
  const [promoteResult, setPromoteResult] = useState<PromoteResult | null>(null);

  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const data = await apiRequest<ServerStatusInfo>('/api/server/status');
      setStatus(data);
    } catch {
      setStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus, company.id]);

  const roleBadge = (() => {
    if (isAndroid && !customRemote) {
      return {
        label: 'Modo Local Android',
        desc: 'Este celular guarda sus datos de forma local sin conectarse a una PC servidor.',
        tone: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
        Icon: Smartphone,
      };
    }
    if (isCurrentlyPointingRemote) {
      return {
        label: 'Cliente conectado a servidor remoto',
        desc: 'Este equipo está usando la base de datos y archivos de otra PC/servidor en la red.',
        tone: 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300',
        Icon: Wifi,
      };
    }
    if (isElectron || isLocalHostOrigin) {
      return {
        label: 'Este equipo ES el servidor principal',
        desc: 'Los datos, usuarios y archivos de Almacén viven en este equipo (puerto 3000).',
        tone: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        Icon: Server,
      };
    }
    return {
      label: 'Servidor Web / Nube activo',
      desc: 'Estás trabajando sobre el servidor donde está hospedada esta dirección web.',
      tone: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
      Icon: HardDrive,
    };
  })();

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/backup/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `cistek-respaldo-${company.id}-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('Respaldo Exportado', 'Se descargó la copia completa con usuarios, registros y lista de archivos.');
    } catch (err) {
      notify('Error al exportar', (err as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await apiRequest<{ restoredFiles: number; restoredUsers: number }>(
        '/api/backup/restore',
        {
          method: 'POST',
          body: JSON.stringify(parsed),
        }
      );
      notify(
        'Respaldo Restaurado',
        `Se restauraron ${res.restoredFiles} secciones y ${res.restoredUsers} usuario(s) en este servidor.`
      );
      void fetchStatus();
    } catch (err) {
      notify('Error al restaurar', (err as Error).message);
    } finally {
      setRestoring(false);
    }
  };

  const handlePromoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoteError('');
    setPromoteResult(null);

    const normalizedSource = normalizeBaseUrl(sourceUrl);
    if (!normalizedSource) {
      setPromoteError('Ingresa la dirección IP o URL del servidor actual desde donde se jalarán los archivos.');
      return;
    }

    const activeToken = getAuthToken() || '';
    const tokenToPullFromSource = sourceToken.trim() || activeToken;

    setPromoting(true);
    try {
      const targetEndpoint = isElectron
        ? 'http://127.0.0.1:3000/api/server/promote-from-remote'
        : '/api/server/promote-from-remote';

      const res = await fetch(targetEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
        },
        body: JSON.stringify({
          sourceUrl: normalizedSource,
          sourceToken: tokenToPullFromSource,
          includeUploads,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? ((await res.json()) as PromoteResult & { error?: string })
        : { error: `Respuesta inesperada del servidor local (HTTP ${res.status}).` };

      if (!res.ok || !('ok' in payload) || !payload.ok) {
        const msg =
          res.status === 401 || res.status === 403
            ? 'Este equipo local requiere iniciar sesión como Administrador local para sobrescribir sus archivos. Primero descarga el respaldo completo abajo o abre sesión directamente en http://127.0.0.1:3000.'
            : (payload as { error?: string }).error || 'No se pudo completar la migración.';
        setPromoteError(msg);
        return;
      }

      // Clear custom remote URL so this device now operates as the active primary server
      setCustomServerBaseUrl(null);
      setPromoteResult(payload as PromoteResult);
      notify(
        'Equipo Convertido en Servidor',
        `Se jalaron ${payload.restoredFiles} secciones, ${payload.restoredUsers} usuario(s) y ${payload.downloadedUploads} archivo(s) de Almacén.`
      );
      void fetchStatus();
    } catch (err) {
      setPromoteError(
        `No se pudo contactar el servidor local de este equipo. Asegúrate de ejecutar la app de escritorio PC (.exe) antes de promoverlo. Detalle: ${(err as Error).message}`
      );
    } finally {
      setPromoting(false);
    }
  };

  const BadgeIcon = roleBadge.Icon;

  return (
    <section className="space-y-4 rounded-2xl border border-indigo-500/30 bg-white p-5 shadow-xs dark:border-indigo-500/25 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <Server className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Servidor Principal y Migración de Datos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              El servidor es el equipo donde viven tus bases de datos, usuarios y archivos de Almacén; los demás equipos se conectan a esa dirección.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void fetchStatus()}
          disabled={loadingStatus}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* CURRENT SERVER ROLE BANNER */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${roleBadge.tone}`}>
        <div className="flex items-center gap-2.5">
          <BadgeIcon className="h-5 w-5 shrink-0" />
          <div>
            <div className="text-sm font-bold">{roleBadge.label}</div>
            <div className="text-[11px] opacity-90">{roleBadge.desc}</div>
          </div>
        </div>
        <div className="rounded-lg bg-black/5 px-2.5 py-1 font-mono text-[11px] font-semibold dark:bg-white/10">
          {activeOrigin}
        </div>
      </div>

      {/* LIVE STATS */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Equipo Servidor</div>
          <div className="mt-0.5 truncate text-sm font-bold text-slate-900 dark:text-white">
            {status?.host || '—'}
          </div>
          <div className="text-[10px] text-slate-500">Puerto {status?.port || 3000}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Secciones Activas</div>
          <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
            {status ? `${status.jsonFilesCount} archivos` : '—'}
          </div>
          <div className="text-[10px] text-slate-500">{status?.companyName || company.nombre}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Almacén / Subidos</div>
          <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
            {status ? `${status.uploadsCount} archivos` : '—'}
          </div>
          <div className="text-[10px] text-slate-500">
            {status ? formatBytes(status.uploadsSizeBytes) : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Conectados</div>
          <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
            {status ? status.connectedClients : '—'}
          </div>
          <div className="text-[10px] text-slate-500">Versión v{status?.version || '—'}</div>
        </div>
      </div>

      {/* NETWORK ADDRESSES */}
      {status && (status.tailscaleUrls.length > 0 || status.lanUrls.length > 0) && (
        <div className="flex flex-wrap gap-2 text-[11px]">
          {status.tailscaleUrls.map((u) => (
            <span
              key={u}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono font-semibold text-emerald-700 dark:text-emerald-300"
            >
              Tailscale: {u}
            </span>
          ))}
          {status.lanUrls.map((u) => (
            <span
              key={u}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Red local: {u}
            </span>
          ))}
        </div>
      )}

      {/* ACTIONS */}
      <div className="flex flex-wrap gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => {
            setSourceUrl(customRemote || '');
            setPromoteError('');
            setPromoteResult(null);
            setModalOpen(true);
          }}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Laptop className="h-4 w-4" />
          <span>Convertir este equipo en servidor</span>
        </button>

        <button
          type="button"
          onClick={() => void handleExportBackup()}
          disabled={exporting}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-4 w-4" />
          <span>{exporting ? 'Exportando...' : 'Descargar respaldo completo (.json)'}</span>
        </button>

        <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
          <Upload className="h-4 w-4" />
          <span>{restoring ? 'Restaurando...' : 'Restaurar respaldo aquí'}</span>
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleRestoreFile(e)}
            disabled={restoring}
            className="hidden"
          />
        </label>
      </div>

      {!isLocalNodeServer && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          Nota: Un navegador web o celular Android no puede abrir el puerto 3000 como servidor principal para otras PCs. Para convertir una computadora en el servidor principal, abre <strong>CISTek ERP (.exe)</strong> en esa PC y pulsa <strong>&ldquo;Convertir este equipo en servidor&rdquo;</strong>. Desde aquí sí puedes descargar o restaurar el respaldo completo.
        </p>
      )}

      {/* PROMOTE MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <ArrowDownToLine className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Convertir este equipo en servidor
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Jala todos los archivos activos, usuarios, ventas e inventario hacia este equipo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {promoteResult ? (
              <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-50/70 p-4 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                  <span>¡Este equipo ya es tu servidor principal!</span>
                </div>
                <ul className="space-y-1 pl-1">
                  <li>• Origen: <span className="font-mono">{promoteResult.sourceOrigin}</span></li>
                  <li>• Secciones JSON restauradas: <strong>{promoteResult.restoredFiles}</strong></li>
                  <li>• Usuarios migrados: <strong>{promoteResult.restoredUsers}</strong></li>
                  <li>• Archivos de Almacén descargados: <strong>{promoteResult.downloadedUploads}</strong>{promoteResult.failedUploads > 0 ? ` (${promoteResult.failedUploads} omitidos)` : ''}</li>
                  <li>• Copia previa de seguridad: <span className="font-mono">{promoteResult.prePromoteBackup}</span></li>
                </ul>
                <p className="text-[11px] opacity-90">
                  Ahora ve a la sección de <strong>Tailscale / QR</strong> abajo para compartir la dirección de este equipo con tus otros celulares y PCs.
                </p>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="mt-1 min-h-[40px] w-full rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Listo
                </button>
              </div>
            ) : (
              <form onSubmit={handlePromoteSubmit} className="space-y-3.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                    <Database className="h-3.5 w-3.5 text-indigo-500" />
                    Antes de sobrescribir, se guardará un respaldo de seguridad automático local.
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Dirección del servidor actual (origen de los datos)
                  </label>
                  <input
                    type="text"
                    required
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="Ej. http://100.85.12.34:3000 o http://192.168.1.50:3000"
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Token del servidor de origen (opcional)
                  </label>
                  <input
                    type="password"
                    value={sourceToken}
                    onChange={(e) => setSourceToken(e.target.value)}
                    placeholder="Déjalo vacío para usar tu sesión actual"
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeUploads}
                    onChange={(e) => setIncludeUploads(e.target.checked)}
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>Jalar también archivos subidos (Almacén, logos y fotos de productos)</span>
                </label>

                {promoteError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-50/80 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    {promoteError}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    disabled={promoting}
                    className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={promoting}
                    className="min-h-[42px] flex-[1.6] rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {promoting ? 'Jalando archivos y activando servidor...' : 'Jalar archivos y convertir en servidor'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
