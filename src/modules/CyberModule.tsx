import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Clock,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  History,
  Lock,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Server,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { apiRequest, getAuthToken } from '../lib/api';
import { buildApiUrl } from '../lib/serverConnection';
import { CyberTerminalView } from '../components/CyberTerminalView';
import type {
  CyberRatePackage,
  CyberStatePayload,
  CyberStation,
  ModuleKey,
  UserRole,
} from '../types/erp';

interface CyberModuleProps {
  companyId: string;
  companyName: string;
  userRole: UserRole;
  hasPosAccess: boolean;
  canConfigure: boolean;
  onSelectModule: (key: ModuleKey) => void;
  notify: (title: string, msg: string) => void;
  externalState?: CyberStatePayload | null;
}

interface CyberApiResponse extends CyberStatePayload {
  serverInfo?: {
    hostname: string;
    lanUrls: string[];
  };
}

function fmtDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const CyberModule: React.FC<CyberModuleProps> = ({
  companyId,
  companyName,
  userRole,
  hasPosAccess,
  canConfigure,
  onSelectModule,
  notify,
  externalState,
}) => {
  const isAdmin = userRole === 'admin' || userRole === 'creador' || canConfigure;
  const [tab, setTab] = useState<'monitor' | 'historial' | 'config'>('monitor');
  const [data, setData] = useState<CyberStatePayload | null>(externalState || null);
  const [serverInfo, setServerInfo] = useState<{ hostname: string; lanUrls: string[] } | null>(null);
  const [loading, setLoading] = useState(!externalState);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [previewStation, setPreviewStation] = useState<CyberStation | null>(null);

  // Start time modal
  const [startModalStation, setStartModalStation] = useState<CyberStation | null>(null);
  const [startMode, setStartMode] = useState<'fijo' | 'libre'>('fijo');
  const [startMinutes, setStartMinutes] = useState('60');
  const [startClient, setStartClient] = useState('');
  const [startCustomPrice, setStartCustomPrice] = useState('');

  // Finish / charge modal
  const [finishStation, setFinishStation] = useState<CyberStation | null>(null);
  const [finishAmount, setFinishAmount] = useState('0');
  const [finishMethod, setFinishMethod] = useState('Efectivo');
  const [finishSendPos, setFinishSendPos] = useState(true);
  const [finishNotes, setFinishNotes] = useState('');

  // Transfer modal
  const [transferStation, setTransferStation] = useState<CyberStation | null>(null);
  const [transferTargetId, setTransferTargetId] = useState('');

  // Admin unlock modal
  const [unlockStation, setUnlockStation] = useState<CyberStation | null>(null);
  const [unlockMode, setUnlockMode] = useState<'fijo' | 'libre'>('fijo');
  const [unlockMinutes, setUnlockMinutes] = useState('60');

  // Add / edit station form
  const [stEditId, setStEditId] = useState<string | null>(null);
  const [stName, setStName] = useState('');
  const [stGroup, setStGroup] = useState<CyberStation['grupo']>('Cyber');
  const [stIp, setStIp] = useState('');
  const [stRate, setStRate] = useState('');
  const [stNotes, setStNotes] = useState('');

  // Config form
  const [cfgSrvName, setCfgSrvName] = useState('Servidor Principal Cyber');
  const [cfgSrvUrl, setCfgSrvUrl] = useState('');
  const [cfgRateHour, setCfgRateHour] = useState('15');
  const [cfgRateMin, setCfgRateMin] = useState('0.25');
  const [cfgMinCharge, setCfgMinCharge] = useState('5');
  const [cfgMinMinutes, setCfgMinMinutes] = useState('15');
  const [cfgRounding, setCfgRounding] = useState('1');
  const [cfgLockMsg, setCfgLockMsg] = useState('');
  const [cfgPackages, setCfgPackages] = useState<CyberRatePackage[]>([]);
  const [cfgOffAdminUser, setCfgOffAdminUser] = useState('');
  const [cfgOffAdminPass, setCfgOffAdminPass] = useState('');
  const [histSearch, setHistSearch] = useState('');

  const hydrateConfigForm = useCallback((st: CyberStatePayload) => {
    setCfgSrvName(st.config.servidorNombre || 'Servidor Principal Cyber');
    setCfgSrvUrl(st.config.servidorUrl || '');
    setCfgRateHour(String(st.config.tarifaHora ?? 15));
    setCfgRateMin(String(st.config.tarifaMinuto ?? 0.25));
    setCfgMinCharge(String(st.config.cargoMinimo ?? 5));
    setCfgMinMinutes(String(st.config.minutosMinimos ?? 15));
    setCfgRounding(String(st.config.redondeoMultiplo ?? 1));
    setCfgLockMsg(st.config.mensajeBloqueo || '');
    setCfgPackages(st.config.paquetes || []);
    setCfgOffAdminUser(st.config.offlineAdminUsuario || '');
  }, []);

  const loadState = useCallback(async () => {
    try {
      const res = await apiRequest<CyberApiResponse>('/api/cyber/state');
      setData(res);
      if (res.serverInfo) setServerInfo(res.serverInfo);
      hydrateConfigForm(res);
    } catch (err) {
      notify('Cyber · Error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [hydrateConfigForm, notify]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (externalState) {
      setData(externalState);
    }
  }, [externalState]);

  useEffect(() => {
    const t = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const stations = useMemo(() => data?.stations || [], [data]);
  const sessions = useMemo(() => [...(data?.sessions || [])].reverse(), [data]);
  const config = data?.config;

  const computeLivePrice = useCallback(
    (st: CyberStation, minutes: number) => {
      const rateHr =
        st.tarifaHoraCustom && st.tarifaHoraCustom > 0
          ? st.tarifaHoraCustom
          : config?.tarifaHora || 15;
      const rateMin =
        st.tarifaHoraCustom && st.tarifaHoraCustom > 0
          ? st.tarifaHoraCustom / 60
          : config?.tarifaMinuto && config.tarifaMinuto > 0
            ? config.tarifaMinuto
            : rateHr / 60;
      let price = Math.max(0, minutes) * rateMin;
      if (minutes > 0 && price < (config?.cargoMinimo || 0)) price = config?.cargoMinimo || 0;
      const step = Math.max(0.5, config?.redondeoMultiplo || 1);
      if (price > 0) price = Math.ceil(price / step) * step;
      return Number(price.toFixed(2));
    },
    [config]
  );

  const getRemainingSec = (st: CyberStation) => {
    if (st.estado === 'pausada') return Math.max(0, Math.round(st.segundosRestantesAlPausar || 0));
    if (st.modo === 'fijo' && st.finTs) return Math.max(0, Math.round((st.finTs - nowTs) / 1000));
    return 0;
  };

  const getElapsedSec = (st: CyberStation) => {
    if (!st.inicioTs) return 0;
    const paused = Math.max(0, st.segundosPausados || 0);
    if (st.estado === 'pausada' && st.pausadoTs) {
      return Math.max(0, Math.round((st.pausadoTs - st.inicioTs) / 1000) - paused);
    }
    return Math.max(0, Math.round((nowTs - st.inicioTs) / 1000) - paused);
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const kpis = useMemo(() => {
    const active = stations.filter(
      (s) => s.estado === 'en_uso' || s.estado === 'libre' || s.estado === 'admin_libre'
    ).length;
    const available = stations.filter((s) => s.estado === 'disponible').length;
    const expired = stations.filter((s) => s.estado === 'agotada').length;
    const incomeToday = sessions
      .filter((s) => s.fecha === todayStr)
      .reduce((sum, s) => sum + Number(s.total || 0), 0);
    return { active, available, expired, total: stations.length, incomeToday };
  }, [stations, sessions, todayStr]);

  const handleDownloadBlocker = async (st: CyberStation, kind: 'windows' | 'html') => {
    try {
      const serverParam = encodeURIComponent(cfgSrvUrl.trim() || window.location.origin);
      const url = buildApiUrl(`/api/cyber/stations/${encodeURIComponent(st.id)}/download/${kind}?serverUrl=${serverParam}`);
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
      notify(
        'Bloqueador Descargado',
        kind === 'windows'
          ? `Archivo .bat listo para instalar en ${st.nombre}.`
          : `Bloqueador HTML offline listo para abrir en ${st.nombre}.`
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = await apiRequest<CyberStatePayload>('/api/cyber/config', {
        method: 'POST',
        body: JSON.stringify({
          servidorNombre: cfgSrvName,
          servidorUrl: cfgSrvUrl,
          tarifaHora: Number(cfgRateHour || 0),
          tarifaMinuto: Number(cfgRateMin || 0),
          cargoMinimo: Number(cfgMinCharge || 0),
          minutosMinimos: Number(cfgMinMinutes || 15),
          redondeoMultiplo: Number(cfgRounding || 1),
          mensajeBloqueo: cfgLockMsg,
          paquetes: cfgPackages,
          offlineAdminUsuario: cfgOffAdminUser,
          ...(cfgOffAdminPass.trim() ? { offlineAdminPassword: cfgOffAdminPass.trim() } : {}),
        }),
      });
      setData(next);
      setCfgOffAdminPass('');
      notify('Configuración Cyber Guardada', 'Servidor, tarifas y respaldo offline actualizados.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleSaveStation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = await apiRequest<CyberStatePayload>('/api/cyber/stations', {
        method: 'POST',
        body: JSON.stringify({
          id: stEditId || undefined,
          nombre: stName,
          grupo: stGroup,
          ipLabel: stIp,
          tarifaHoraCustom: stRate ? Number(stRate) : null,
          notas: stNotes,
        }),
      });
      setData(next);
      setStEditId(null);
      setStName('');
      setStIp('');
      setStRate('');
      setStNotes('');
      notify('Estación Guardada', stEditId ? 'Equipo actualizado.' : 'Equipo registrado con token único.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleDeleteStation = async (st: CyberStation) => {
    try {
      const next = await apiRequest<CyberStatePayload>(
        `/api/cyber/stations/${encodeURIComponent(st.id)}`,
        { method: 'DELETE' }
      );
      setData(next);
      notify('Estación Eliminada', `${st.nombre} fue eliminada.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleStartSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startModalStation) return;
    try {
      const mins = Math.max(1, Number(startMinutes) || 60);
      const next = await apiRequest<CyberStatePayload>(
        `/api/cyber/stations/${encodeURIComponent(startModalStation.id)}/start`,
        {
          method: 'POST',
          body: JSON.stringify({
            modo: startMode,
            minutos: mins,
            cliente: startClient.trim() || 'Cliente Mostrador',
            precioAcordado:
              startMode === 'fijo' && startCustomPrice.trim()
                ? Number(startCustomPrice)
                : undefined,
          }),
        }
      );
      setData(next);
      setStartModalStation(null);
      setStartClient('');
      setStartCustomPrice('');
      notify(
        'Equipo Iniciado',
        `${startModalStation.nombre} en ${startMode === 'libre' ? 'Tiempo Libre' : `${mins} min`}.`
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleAddTime = async (st: CyberStation, minutos: number, precioExtra?: number) => {
    try {
      const next = await apiRequest<CyberStatePayload>(
        `/api/cyber/stations/${encodeURIComponent(st.id)}/add-time`,
        {
          method: 'POST',
          body: JSON.stringify({ minutos, precioExtra }),
        }
      );
      setData(next);
      notify('Tiempo Agregado', `+${minutos} min añadidos a ${st.nombre}.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handlePauseToggle = async (st: CyberStation) => {
    try {
      const next = await apiRequest<CyberStatePayload>(
        `/api/cyber/stations/${encodeURIComponent(st.id)}/pause`,
        { method: 'POST' }
      );
      setData(next);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const openFinishModal = (st: CyberStation) => {
    const elapsedMin = Math.max(1, Math.ceil(getElapsedSec(st) / 60));
    const suggested =
      st.modo === 'admin_libre'
        ? 0
        : st.modo === 'fijo' && (st.precioAcordado || 0) > 0
          ? Number(st.precioAcordado || 0)
          : computeLivePrice(st, elapsedMin);
    setFinishStation(st);
    setFinishAmount(suggested.toFixed(2));
    setFinishMethod('Efectivo');
    setFinishSendPos(suggested > 0 && hasPosAccess);
    setFinishNotes('');
  };

  const handleFinishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishStation) return;
    try {
      const res = await apiRequest<{ state: CyberStatePayload }>(
        `/api/cyber/stations/${encodeURIComponent(finishStation.id)}/finish`,
        {
          method: 'POST',
          body: JSON.stringify({
            total: Math.max(0, Number(finishAmount || 0)),
            metodoPago: finishMethod,
            registrarEnPos: finishSendPos,
            notas: finishNotes,
          }),
        }
      );
      setData(res.state);
      setFinishStation(null);
      notify(
        'Sesión Finalizada',
        `${finishStation.nombre} liberada · Cobro $${Number(finishAmount || 0).toFixed(2)}.`
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferStation || !transferTargetId) return;
    try {
      const next = await apiRequest<CyberStatePayload>(
        `/api/cyber/stations/${encodeURIComponent(transferStation.id)}/transfer`,
        {
          method: 'POST',
          body: JSON.stringify({ targetStationId: transferTargetId }),
        }
      );
      setData(next);
      setTransferStation(null);
      setTransferTargetId('');
      notify('Equipo Transferido', 'El tiempo y cliente se movieron correctamente.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleAdminUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockStation) return;
    try {
      const next = await apiRequest<CyberStatePayload>(
        `/api/cyber/stations/${encodeURIComponent(unlockStation.id)}/admin-unlock`,
        {
          method: 'POST',
          body: JSON.stringify({
            mode: unlockMode,
            minutos: unlockMode === 'fijo' ? Math.max(5, Number(unlockMinutes) || 60) : 0,
          }),
        }
      );
      setData(next);
      setUnlockStation(null);
      notify(
        'Desbloqueo Aplicado',
        `${unlockStation.nombre} desbloqueada (${unlockMode === 'libre' ? 'Sin tiempo' : `${unlockMinutes} min`}).`
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const filteredSessions = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) =>
      [s.stationNombre, s.cliente, s.metodoPago, s.cobradoPor, s.fecha]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [sessions, histSearch]);

  if (previewStation) {
    return (
      <CyberTerminalView
        companyId={companyId}
        stationToken={previewStation.token}
        serverBaseUrl={cfgSrvUrl.trim() || window.location.origin}
        onExit={() => setPreviewStation(null)}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Main Server Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
            <Monitor className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Punto de Venta Cyber — {companyName}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <Server className="h-3.5 w-3.5" />
                {config?.servidorNombre || 'Servidor Principal Cyber'}
              </span>
              <span>·</span>
              <span className="font-mono text-[11px]">
                {serverInfo?.lanUrls?.[0] || config?.servidorUrl || window.location.origin}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadState()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Actualizar</span>
          </button>
          {hasPosAccess && (
            <button
              type="button"
              onClick={() => onSelectModule('punto_venta')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Ir a Tienda POS</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Total PCs</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
            {kpis.total}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">En Uso</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
            {kpis.active}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Disponibles</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-blue-600 tabular-nums dark:text-blue-400">
            {kpis.available}
          </div>
        </div>
        <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
          <div className="text-[11px] font-medium text-red-700 dark:text-red-300">Agotadas</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-red-600 tabular-nums dark:text-red-400">
            {kpis.expired}
          </div>
        </div>
        <div className="col-span-2 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:col-span-1">
          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Ingresos Hoy</div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-600 tabular-nums dark:text-amber-400">
            ${kpis.incomeToday.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['monitor', 'Monitor de PCs', Monitor],
            ['historial', 'Historial y Cobros', History],
            ['config', 'Servidor, Equipos y Bloqueadores', Settings],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-4 text-xs font-bold transition-colors ${
              tab === id
                ? 'border-cyan-600 bg-cyan-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: MONITOR */}
      {tab === 'monitor' && (
        <div className="space-y-4">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Cargando estaciones Cyber...
            </div>
          ) : stations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <Monitor className="mx-auto mb-3 h-10 w-10 text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Aún no tienes computadoras registradas en tu Cyber.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ve a la pestaña «Servidor, Equipos y Bloqueadores» para registrar tus PCs y descargar sus bloqueadores.
              </p>
              <button
                type="button"
                onClick={() => setTab('config')}
                className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-cyan-600 px-4 text-xs font-bold text-white hover:bg-cyan-700"
              >
                <Plus className="h-4 w-4" />
                <span>Registrar PCs</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {stations.map((st) => {
                const remSec = getRemainingSec(st);
                const elapsedSec = getElapsedSec(st);
                const isAgentOnline = Boolean(st.lastSeenTs && nowTs - st.lastSeenTs < 35_000);
                const isLow = st.estado === 'en_uso' && remSec > 0 && remSec < 300;
                const liveCost =
                  st.modo === 'admin_libre'
                    ? 0
                    : st.modo === 'fijo' && (st.precioAcordado || 0) > 0
                      ? st.precioAcordado || 0
                      : computeLivePrice(st, Math.max(1, Math.ceil(elapsedSec / 60)));

                const totalSecContracted = Math.max(1, (st.minutosContratados || 60) * 60);
                const progressPct =
                  st.modo === 'fijo' && st.estado !== 'disponible'
                    ? Math.min(100, Math.max(0, (remSec / totalSecContracted) * 100))
                    : 100;

                const statusLabel =
                  st.estado === 'disponible'
                    ? 'Disponible'
                    : st.estado === 'en_uso'
                      ? isLow
                        ? 'Por vencer'
                        : 'En uso'
                      : st.estado === 'libre'
                        ? 'Tiempo libre'
                        : st.estado === 'admin_libre'
                          ? 'Admin libre'
                          : st.estado === 'pausada'
                            ? 'Pausada'
                            : 'Agotada';

                const cardBorder =
                  st.estado === 'disponible'
                    ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    : st.estado === 'agotada'
                      ? 'border-red-500/60 bg-red-500/5'
                      : isLow
                        ? 'border-amber-500/60 bg-amber-500/5'
                        : st.estado === 'pausada'
                          ? 'border-amber-400/50 bg-amber-500/5'
                          : st.estado === 'libre' || st.estado === 'admin_libre'
                            ? 'border-blue-500/50 bg-blue-500/5'
                            : 'border-emerald-500/50 bg-emerald-500/5';

                return (
                  <div
                    key={st.id}
                    className={`flex flex-col rounded-2xl border p-4 shadow-xs transition-colors ${cardBorder}`}
                  >
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                            {st.nombre}
                          </h3>
                          <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {st.grupo}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                          {isAgentOnline ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                              <Wifi className="h-3 w-3" /> Bloqueador conectado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <WifiOff className="h-3 w-3" /> Sin conexión directa
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                          st.estado === 'disponible'
                            ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            : st.estado === 'agotada'
                              ? 'bg-red-600 text-white'
                              : isLow
                                ? 'bg-amber-500 text-white'
                                : st.estado === 'pausada'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : st.estado === 'libre' || st.estado === 'admin_libre'
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    {st.estado !== 'disponible' && (
                      <div className="mb-3 space-y-2 rounded-xl border border-slate-200/70 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                            {st.cliente || 'Cliente Mostrador'}
                          </span>
                          <span className="font-mono font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                            ${liveCost.toFixed(2)}
                          </span>
                        </div>
                        <div className="font-mono text-2xl font-extrabold tracking-wider text-slate-900 tabular-nums dark:text-white">
                          {st.modo === 'fijo' ? fmtDuration(remSec) : fmtDuration(elapsedSec)}
                        </div>
                        {st.modo === 'fijo' && (
                          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full transition-all ${
                                isLow ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Controls */}
                    <div className="mt-auto space-y-2">
                      {st.estado === 'disponible' ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setStartModalStation(st);
                              setStartMode('fijo');
                              setStartMinutes(String(config?.minutosMinimos || 60));
                              setStartCustomPrice('');
                            }}
                            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Iniciar Tiempo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStartModalStation(st);
                              setStartMode('libre');
                              setStartCustomPrice('');
                            }}
                            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            <span>Tiempo Libre</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-1.5">
                            {[15, 30, 60].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => void handleAddTime(st, m)}
                                className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                +{m === 60 ? '1h' : `${m}m`}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => void handlePauseToggle(st)}
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                              title={st.estado === 'pausada' ? 'Reanudar' : 'Pausar'}
                            >
                              {st.estado === 'pausada' ? (
                                <Play className="h-3.5 w-3.5" />
                              ) : (
                                <Pause className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTransferStation(st);
                                setTransferTargetId('');
                              }}
                              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              title="Cambiar a otra PC"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => openFinishModal(st)}
                            className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                          >
                            <DollarSign className="h-3.5 w-3.5" />
                            <span>Cobrar y Liberar (${liveCost.toFixed(2)})</span>
                          </button>
                        </>
                      )}

                      <div className="flex items-center justify-between gap-1 pt-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            setUnlockStation(st);
                            setUnlockMode('fijo');
                            setUnlockMinutes('60');
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-amber-600 hover:underline dark:text-amber-400"
                        >
                          <Unlock className="h-3 w-3" />
                          <span>Desbloquear Admin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewStation(st)}
                          className="inline-flex items-center gap-1 font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Terminal</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HISTORIAL */}
      {tab === 'historial' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Historial de Rentas y Cobros Cyber
            </h2>
            <input
              type="text"
              placeholder="Buscar PC, cliente, fecha..."
              value={histSearch}
              onChange={(e) => setHistSearch(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="max-h-[460px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
            {filteredSessions.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Sin rentas registradas aún.
              </div>
            ) : (
              <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold uppercase text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Fecha</th>
                    <th className="px-3 py-2.5">Equipo</th>
                    <th className="px-3 py-2.5">Cliente</th>
                    <th className="px-3 py-2.5">Horario</th>
                    <th className="px-3 py-2.5">Minutos</th>
                    <th className="px-3 py-2.5">Pago / Ticket</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredSessions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">{s.fecha}</td>
                      <td className="px-3 py-2.5 font-bold">{s.stationNombre}</td>
                      <td className="px-3 py-2.5">{s.cliente}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        {s.inicioHora} → {s.finHora}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{s.minutosUsados} min</td>
                      <td className="px-3 py-2.5">
                        {s.metodoPago}
                        {s.folioVenta ? (
                          <span className="ml-1.5 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                            #{s.folioVenta}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ${s.total.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CONFIG, SERVIDOR Y BLOQUEADORES */}
      {tab === 'config' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Configuracion Servidor + Tarifas + Admin Offline */}
          <form
            onSubmit={handleSaveConfig}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-5"
          >
            <div className="flex items-center gap-2 text-cyan-600 dark:text-cyan-400">
              <Server className="h-5 w-5" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Servidor Principal, Tarifas y Desbloqueo Offline
              </h2>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Nombre del Servidor Principal
              </label>
              <input
                type="text"
                value={cfgSrvName}
                onChange={(e) => setCfgSrvName(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                URL / IP del Servidor para los Bloqueadores
              </label>
              <input
                type="text"
                value={cfgSrvUrl}
                onChange={(e) => setCfgSrvUrl(e.target.value)}
                placeholder={serverInfo?.lanUrls?.[0] || window.location.origin}
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              {serverInfo?.lanUrls && serverInfo.lanUrls.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {serverInfo.lanUrls.map((url) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setCfgSrvUrl(url)}
                      className="rounded-md bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
                    >
                      Usar {url}
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-1 text-[11px] text-slate-500">
                Los bloqueadores funcionan mientras la PC servidor esté encendida. Si se va internet, mantienen la última carga configurada.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Tarifa $/Hora
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={cfgRateHour}
                  onChange={(e) => {
                    setCfgRateHour(e.target.value);
                    setCfgRateMin((Number(e.target.value || 0) / 60).toFixed(4));
                  }}
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Tarifa $/Minuto
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cfgRateMin}
                  onChange={(e) => setCfgRateMin(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Cargo Mínimo ($)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={cfgMinCharge}
                  onChange={(e) => setCfgMinCharge(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Redondeo ($)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={cfgRounding}
                  onChange={(e) => setCfgRounding(e.target.value)}
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Mensaje en Pantalla de Bloqueo
              </label>
              <textarea
                rows={2}
                value={cfgLockMsg}
                onChange={(e) => setCfgLockMsg(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {/* Offline Admin Hash Config */}
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <ShieldCheck className="h-4 w-4" />
                  Respaldo Admin Sin Internet
                </span>
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {config?.offlineAdminConfigured ? 'Configurado' : 'Pendiente'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Se guarda cifrado (SHA-256) en los bloqueadores para que si cae internet, el admin desbloquee manualmente dejando tiempo o uso libre.
              </p>
              <input
                type="text"
                value={cfgOffAdminUser}
                onChange={(e) => setCfgOffAdminUser(e.target.value)}
                placeholder="Usuario o correo admin"
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="password"
                value={cfgOffAdminPass}
                onChange={(e) => setCfgOffAdminPass(e.target.value)}
                placeholder={
                  config?.offlineAdminConfigured
                    ? 'Nueva contraseña (dejar vacío para conservar)'
                    : 'Contraseña de desbloqueo offline (mín. 4 caracteres)'
                }
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {isAdmin && (
              <button
                type="submit"
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 text-xs font-bold text-white hover:bg-cyan-700"
              >
                <Save className="h-4 w-4" />
                <span>Guardar Configuración Cyber</span>
              </button>
            )}
          </form>

          {/* Stations Registration + Blocker Downloads */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-7">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Download className="h-4 w-4 text-cyan-500" />
              <span>Estaciones Registradas y Descarga de Bloqueadores</span>
            </h2>

            <form
              onSubmit={handleSaveStation}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950"
            >
              <input
                type="text"
                required
                value={stName}
                onChange={(e) => setStName(e.target.value)}
                placeholder="Nombre (Ej. PC-01)"
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                value={stGroup}
                onChange={(e) => setStGroup(e.target.value as CyberStation['grupo'])}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="Cyber">Cyber / PC</option>
                <option value="Videojuegos">Videojuegos</option>
                <option value="VIP">VIP / Gamer</option>
                <option value="Impresiones">Impresiones</option>
              </select>
              <input
                type="text"
                value={stIp}
                onChange={(e) => setStIp(e.target.value)}
                placeholder="IP opcional"
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="number"
                min="0"
                step="0.5"
                value={stRate}
                onChange={(e) => setStRate(e.target.value)}
                placeholder="$/hr"
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 sm:col-span-2"
              >
                <Plus className="h-4 w-4" />
                <span>{stEditId ? 'Guardar' : 'Agregar'}</span>
              </button>
            </form>

            <div className="max-h-[460px] space-y-2.5 overflow-y-auto">
              {stations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
                  Registra tus equipos (PC-01, PC-02, etc.) para generar sus bloqueadores personalizados.
                </div>
              ) : (
                stations.map((st) => (
                  <div
                    key={st.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{st.nombre}</span>
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {st.grupo}
                        </span>
                        {st.tarifaHoraCustom ? (
                          <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            ${st.tarifaHoraCustom}/hr
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                        Token: {st.token.slice(0, 14)}… {st.ipLabel ? `· IP: ${st.ipLabel}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDownloadBlocker(st, 'windows')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
                        title="Descargar bloqueador para Windows (.bat / PowerShell)"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Windows (.bat)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadBlocker(st, 'html')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 text-[11px] font-bold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
                        title="Descargar bloqueador offline HTML5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Offline (.html)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewStation(st)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                        title="Probar bloqueador en pantalla"
                      >
                        <Lock className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStEditId(st.id);
                          setStName(st.nombre);
                          setStGroup(st.grupo);
                          setStIp(st.ipLabel || '');
                          setStRate(st.tarifaHoraCustom ? String(st.tarifaHoraCustom) : '');
                          setStNotes(st.notas || '');
                        }}
                        className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStation(st)}
                        className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-red-300 bg-white text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* START TIME MODAL */}
      {startModalStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleStartSubmit}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Iniciar {startModalStation.nombre}
              </h3>
              <button type="button" onClick={() => setStartModalStation(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStartMode('fijo')}
                className={`min-h-[38px] rounded-xl border text-xs font-bold ${
                  startMode === 'fijo'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Tiempo Fijo
              </button>
              <button
                type="button"
                onClick={() => setStartMode('libre')}
                className={`min-h-[38px] rounded-xl border text-xs font-bold ${
                  startMode === 'libre'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Tiempo Libre
              </button>
            </div>
            <input
              type="text"
              value={startClient}
              onChange={(e) => setStartClient(e.target.value)}
              placeholder="Cliente (opcional)"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            {startMode === 'fijo' && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(config?.paquetes || []).map((pkg) => (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => {
                        setStartMinutes(String(pkg.minutos));
                        setStartCustomPrice(String(pkg.precio));
                      }}
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      {pkg.nombre} · ${pkg.precio}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Minutos
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={startMinutes}
                      onChange={(e) => {
                        setStartMinutes(e.target.value);
                        setStartCustomPrice('');
                      }}
                      className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Precio ($)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={startCustomPrice}
                      placeholder={String(
                        computeLivePrice(startModalStation, Number(startMinutes) || 0)
                      )}
                      onChange={(e) => setStartCustomPrice(e.target.value)}
                      className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>
              </>
            )}
            <button
              type="submit"
              className="min-h-[42px] w-full rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Activar {startModalStation.nombre}
            </button>
          </form>
        </div>
      )}

      {/* FINISH / CHARGE MODAL */}
      {finishStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleFinishSubmit}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cobrar y Liberar {finishStation.nombre}
              </h3>
              <button type="button" onClick={() => setFinishStation(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Total a Cobrar ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={finishAmount}
                onChange={(e) => setFinishAmount(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-lg font-bold dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <select
              value={finishMethod}
              onChange={(e) => setFinishMethod(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Efectivo">Efectivo</option>
              <option value="Tarjeta">Tarjeta</option>
              <option value="Transferencia">Transferencia</option>
            </select>
            {hasPosAccess && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={finishSendPos}
                  onChange={(e) => setFinishSendPos(e.target.checked)}
                />
                <span>Registrar ticket automáticamente en ventas / corte de caja POS</span>
              </label>
            )}
            <input
              type="text"
              value={finishNotes}
              onChange={(e) => setFinishNotes(e.target.value)}
              placeholder="Nota opcional (impresiones, copias, etc.)"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="min-h-[42px] w-full rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Confirmar Cobro y Bloquear PC
            </button>
          </form>
        </div>
      )}

      {/* TRANSFER MODAL */}
      {transferStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleTransferSubmit}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Cambiar {transferStation.nombre}</h3>
              <button type="button" onClick={() => setTransferStation(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <select
              required
              value={transferTargetId}
              onChange={(e) => setTransferTargetId(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">Selecciona PC disponible...</option>
              {stations
                .filter((s) => s.id !== transferStation.id && s.estado === 'disponible')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre} ({s.grupo})
                  </option>
                ))}
            </select>
            <button
              type="submit"
              className="min-h-[40px] w-full rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
            >
              Mover Sesión
            </button>
          </form>
        </div>
      )}

      {/* ADMIN UNLOCK MODAL */}
      {unlockStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleAdminUnlockSubmit}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Desbloqueo Admin · {unlockStation.nombre}</h3>
              <button type="button" onClick={() => setUnlockStation(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUnlockMode('fijo')}
                className={`min-h-[36px] rounded-xl border text-xs font-bold ${
                  unlockMode === 'fijo' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Con Tiempo
              </button>
              <button
                type="button"
                onClick={() => setUnlockMode('libre')}
                className={`min-h-[36px] rounded-xl border text-xs font-bold ${
                  unlockMode === 'libre' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                Sin Tiempo
              </button>
            </div>
            {unlockMode === 'fijo' && (
              <input
                type="number"
                min="5"
                max="720"
                value={unlockMinutes}
                onChange={(e) => setUnlockMinutes(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            )}
            <button
              type="submit"
              className="min-h-[40px] w-full rounded-xl bg-amber-600 text-xs font-bold text-white hover:bg-amber-700"
            >
              Desbloquear {unlockStation.nombre}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
