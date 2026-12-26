import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  ExternalLink,
  Layers,
  LayoutGrid,
  Mail,
  MessageCircle,
  Monitor,
  Plus,
  Printer,
  Save,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { PosCatalogConfigPanel } from './PosCatalogConfigPanel';
import { PosTicketFormatPanel } from './PosTicketFormatPanel';
import type {
  DigitalDispatchLog,
  PosCatalogConfig,
  PosDashboardLayoutId,
  PosSettingsConfig,
  PublicCompany,
} from '../types/erp';

export const POS_DASHBOARD_LAYOUTS: Array<{
  id: PosDashboardLayoutId;
  name: string;
  desc: string;
  tag: string;
}> = [
  { id: 'clasico', name: '1. Clásico Dividido', desc: 'Catálogo a la izquierda y ticket a la derecha (7/5).', tag: 'Equilibrado' },
  { id: 'invertido', name: '2. Ticket Izquierda', desc: 'Ideal para pantallas zurdas o mostrador invertido.', tag: 'Invertido' },
  { id: 'supermercado', name: '3. Supermercado Rápido', desc: 'Escáner prominente y tabla amplia de cobro arriba.', tag: 'Escáner' },
  { id: 'tactil_pro', name: '4. Táctil Touch Pro', desc: 'Botones grandes de 4 columnas + barra inferior de cobro.', tag: 'Touch' },
  { id: 'compacto_lista', name: '5. Lista Ultra Compacta', desc: 'Renglones densos para catálogos de cientos de refacciones.', tag: 'Refaccionaria' },
  { id: 'ejecutivo_kpi', name: '6. Ejecutivo con KPIs', desc: 'Franja de ventas del día, tickets, promedio y caja arriba.', tag: 'Gerencial' },
  { id: 'boutique_visual', name: '7. Boutique Visual', desc: 'Tarjetas con fotografía protagonista y checkout editorial.', tag: 'Galería' },
  { id: 'terminal_oscuro', name: '8. Terminal Alto Contraste', desc: 'Teclado numérico rápido y total destacado gigante.', tag: 'NumPad' },
  { id: 'flujo_horizontal', name: '9. Panorámico Horizontal', desc: 'Catálogo deslizable arriba y carrito ancho abajo.', tag: 'Widescreen' },
  { id: 'express_mostrador', name: '10. Express Mostrador', desc: 'Botones de efectivo rápido ($20–$1000) y cambio inmediato.', tag: 'Rápido' },
];

interface PosSettingsHubProps {
  company: PublicCompany;
  catalogConfig: PosCatalogConfig;
  settings: PosSettingsConfig;
  canEdit: boolean;
  onCatalogSaved: (next: PosCatalogConfig) => void;
  onSettingsSaved: (next: PosSettingsConfig) => void;
  notify: (title: string, msg: string) => void;
}

type SettingsSubTab = 'catalogo' | 'ticket' | 'digital' | 'cajas' | 'disenos';

export const PosSettingsHub: React.FC<PosSettingsHubProps> = ({
  company,
  catalogConfig,
  settings,
  canEdit,
  onCatalogSaved,
  onSettingsSaved,
  notify,
}) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>('catalogo');
  const [draft, setDraft] = useState<PosSettingsConfig>(settings);
  const [saving, setSaving] = useState(false);
  const [dispatchLogs, setDispatchLogs] = useState<DigitalDispatchLog[]>([]);

  // New register / branch quick inputs
  const [newRegNum, setNewRegNum] = useState('');
  const [newRegName, setNewRegName] = useState('');
  const [newRegBranch, setNewRegBranch] = useState(settings.branches[0]?.nombre || 'Matriz');
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchAddr, setNewBranchAddr] = useState('');
  const [newBranchPhone, setNewBranchPhone] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (subTab === 'digital') {
      void apiRequest<DigitalDispatchLog[]>('/api/pos/dispatch-logs')
        .then((rows) => setDispatchLogs(Array.isArray(rows) ? rows : []))
        .catch(() => undefined);
    }
  }, [subTab]);

  const saveAllSettings = async (override?: PosSettingsConfig) => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const payload = override || draft;
      const saved = await apiRequest<PosSettingsConfig>('/api/pos/settings', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setDraft(saved);
      onSettingsSaved(saved);
      notify('Configuración Guardada', 'Los ajustes de Punto de Venta se aplicaron correctamente.');
    } catch (err) {
      notify('Error al guardar', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const openWhatsAppWebLogin = () => {
    const anchor = document.createElement('a');
    anchor.href = 'https://web.whatsapp.com/';
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    const next: PosSettingsConfig = {
      ...draft,
      digitalDispatch: {
        ...draft.digitalDispatch,
        whatsappLinked: true,
        whatsappLastLinkedAt: new Date().toLocaleString('es-MX'),
      },
    };
    setDraft(next);
    void saveAllSettings(next);
  };

  const addRegister = () => {
    if (!newRegName.trim() && !newRegNum.trim()) return;
    const num = newRegNum.trim() || String(draft.registers.length + 1);
    const nextReg = {
      id: `caja_${Date.now()}`,
      numero: num,
      nombre: newRegName.trim() || `Caja ${num}`,
      sucursal: newRegBranch.trim() || draft.branches[0]?.nombre || 'Matriz',
      activa: true,
    };
    setDraft((prev) => ({ ...prev, registers: [...prev.registers, nextReg] }));
    setNewRegNum('');
    setNewRegName('');
  };

  const addBranch = () => {
    if (!newBranchName.trim()) return;
    const nextBranch = {
      id: `bodega_${Date.now()}`,
      nombre: newBranchName.trim(),
      direccion: newBranchAddr.trim(),
      telefono: newBranchPhone.trim(),
      esPrincipal: draft.branches.length === 0,
    };
    setDraft((prev) => ({ ...prev, branches: [...prev.branches, nextBranch] }));
    setNewBranchName('');
    setNewBranchAddr('');
    setNewBranchPhone('');
  };

  const subTabs: Array<{ id: SettingsSubTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'catalogo', label: 'Catálogo', icon: Layers },
    { id: 'ticket', label: 'Formato Ticket', icon: Printer },
    { id: 'digital', label: 'WhatsApp y Gmail', icon: MessageCircle },
    { id: 'cajas', label: 'Cajas y Bodegas', icon: Monitor },
    { id: 'disenos', label: '10 Dashboards POS', icon: LayoutGrid },
  ];

  const renderWireframe = (id: PosDashboardLayoutId) => {
    const isDark = id === 'terminal_oscuro';
    return (
      <div
        className={`flex h-20 w-full flex-col gap-1 overflow-hidden rounded-lg border p-1.5 ${
          isDark
            ? 'border-slate-700 bg-slate-950'
            : 'border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-950'
        }`}
      >
        {(id === 'ejecutivo_kpi' || id === 'supermercado') && (
          <div className="flex gap-1">
            <div className="h-2.5 flex-1 rounded bg-blue-600/70" />
            <div className="h-2.5 flex-1 rounded bg-emerald-500/70" />
            <div className="h-2.5 flex-1 rounded bg-amber-500/70" />
          </div>
        )}
        {id === 'flujo_horizontal' ? (
          <>
            <div className="grid h-7 grid-cols-4 gap-1">
              <div className="rounded bg-white dark:bg-slate-800" />
              <div className="rounded bg-white dark:bg-slate-800" />
              <div className="rounded bg-white dark:bg-slate-800" />
              <div className="rounded bg-white dark:bg-slate-800" />
            </div>
            <div className="flex flex-1 gap-1">
              <div className="flex-[2] rounded bg-white dark:bg-slate-800" />
              <div className="flex-1 rounded bg-emerald-500/80" />
            </div>
          </>
        ) : (
          <div className={`flex flex-1 gap-1 ${id === 'invertido' ? 'flex-row-reverse' : ''}`}>
            <div
              className={`grid flex-[1.5] gap-1 ${
                id === 'compacto_lista'
                  ? 'grid-cols-1'
                  : id === 'tactil_pro'
                  ? 'grid-cols-4'
                  : id === 'boutique_visual'
                  ? 'grid-cols-2'
                  : 'grid-cols-3'
              }`}
            >
              {Array.from({ length: id === 'compacto_lista' ? 4 : id === 'tactil_pro' ? 8 : 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`rounded ${
                    isDark ? 'bg-slate-800' : 'bg-white dark:bg-slate-800'
                  } ${id === 'boutique_visual' ? 'border border-blue-500/30' : ''}`}
                />
              ))}
            </div>
            <div className="flex flex-1 flex-col justify-between rounded bg-white p-1 dark:bg-slate-900">
              <div className="space-y-0.5">
                <div className="h-1.5 w-3/4 rounded bg-slate-300 dark:bg-slate-700" />
                <div className="h-1.5 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              {id === 'express_mostrador' && (
                <div className="grid grid-cols-3 gap-0.5">
                  <div className="h-2 rounded bg-amber-400/70" />
                  <div className="h-2 rounded bg-amber-400/70" />
                  <div className="h-2 rounded bg-amber-400/70" />
                </div>
              )}
              <div className="h-2.5 w-full rounded bg-blue-600" />
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Catálogo */}
      {subTab === 'catalogo' && (
        <PosCatalogConfigPanel
          config={catalogConfig}
          canEdit={canEdit}
          onSaved={onCatalogSaved}
          notify={notify}
        />
      )}

      {/* 2. Formato Ticket (exacto a las imágenes) */}
      {subTab === 'ticket' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <PosTicketFormatPanel
            company={company}
            value={draft.ticketFormat}
            canEdit={canEdit}
            onChange={(ticketFormat) => setDraft((prev) => ({ ...prev, ticketFormat }))}
            onSave={() => saveAllSettings()}
            saving={saving}
          />
        </div>
      )}

      {/* 3. Envío Digital: WhatsApp Web & Gmail */}
      {subTab === 'digital' && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Envío Digital — Evitar Imprimir Ticket
              </h3>
              <p className="text-xs text-slate-500">
                Envía tickets, cotizaciones y futuras facturas por WhatsApp Web y Gmail desde el Punto de Venta.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveAllSettings()}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-50/70 p-4 dark:bg-emerald-950/20">
            <div>
              <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                Modo Sin Papel (Priorizar envío digital sobre impresión)
              </div>
              <div className="text-xs text-emerald-700/80 dark:text-emerald-400/80">
                Al terminar una venta, destaca los botones de WhatsApp y Gmail en lugar de imprimir automáticamente.
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={draft.digitalDispatch.evitarImpresionAutomatica}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  digitalDispatch: {
                    ...prev.digitalDispatch,
                    evitarImpresionAutomatica: e.target.checked,
                  },
                }))
              }
              className="h-5 w-5 rounded accent-emerald-600"
            />
          </label>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* WhatsApp Web Card */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  <MessageCircle className="h-5 w-5" />
                  <span>WhatsApp Web / Empresa</span>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    draft.digitalDispatch.whatsappLinked
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {draft.digitalDispatch.whatsappLinked ? 'Vinculado' : 'Sin vincular'}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.digitalDispatch.whatsappEnabled}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: { ...prev.digitalDispatch, whatsappEnabled: e.target.checked },
                    }))
                  }
                />
                Habilitar envío por WhatsApp en tickets y cotizaciones
              </label>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Número de WhatsApp de la empresa (con lada)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  placeholder="Ej. 5215512345678"
                  value={draft.digitalDispatch.whatsappPhone}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: { ...prev.digitalDispatch, whatsappPhone: e.target.value },
                    }))
                  }
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Plantilla de mensaje ({'{cliente}'}, {'{empresa}'}, {'{documento}'}, {'{folio}'}, {'{total}'})
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={draft.digitalDispatch.whatsappTemplate}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: { ...prev.digitalDispatch, whatsappTemplate: e.target.value },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <button
                type="button"
                onClick={openWhatsAppWebLogin}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <ExternalLink className="h-4 w-4" />
                Iniciar Sesión / Abrir WhatsApp Web
              </button>
              {draft.digitalDispatch.whatsappLastLinkedAt && (
                <div className="text-center text-[10px] text-slate-500">
                  Última vinculación abierta: {draft.digitalDispatch.whatsappLastLinkedAt}
                </div>
              )}
            </div>

            {/* Gmail Card */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center gap-2 text-sm font-bold text-red-600 dark:text-red-400">
                <Mail className="h-5 w-5" />
                <span>Correo Gmail Asignado</span>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.digitalDispatch.gmailEnabled}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: { ...prev.digitalDispatch, gmailEnabled: e.target.checked },
                    }))
                  }
                />
                Habilitar envío por Gmail en tickets y cotizaciones
              </label>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Correo Gmail emisor de la empresa
                </label>
                <input
                  type="email"
                  disabled={!canEdit}
                  placeholder="ventas.tuempresa@gmail.com"
                  value={draft.digitalDispatch.gmailAddress}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: { ...prev.digitalDispatch, gmailAddress: e.target.value },
                    }))
                  }
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">Asunto</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={draft.digitalDispatch.gmailSubjectTemplate}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: {
                        ...prev.digitalDispatch,
                        gmailSubjectTemplate: e.target.value,
                      },
                    }))
                  }
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Mensaje del correo
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={draft.digitalDispatch.gmailTemplate}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      digitalDispatch: { ...prev.digitalDispatch, gmailTemplate: e.target.value },
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Recent Dispatch History */}
          {dispatchLogs.length > 0 && (
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                Historial reciente de envíos digitales ({dispatchLogs.length})
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto text-[11px]">
                {dispatchLogs.slice(0, 15).map((l) => (
                  <div
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-950"
                  >
                    <span>
                      <strong className={l.canal === 'whatsapp' ? 'text-emerald-600' : 'text-red-500'}>
                        {l.canal === 'whatsapp' ? 'WhatsApp' : 'Gmail'}
                      </strong>{' '}
                      · {l.tipo} #{l.folio} → {l.destino || l.cliente}
                    </span>
                    <span className="font-mono text-slate-500">{l.fecha_hora}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Cajas y Bodegas */}
      {subTab === 'cajas' && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cajas Registradas y Bodegas / Sucursales
              </h3>
              <p className="text-xs text-slate-500">
                Al entrar por primera vez a Ventas o Caja, cada usuario elegirá su número/nombre de caja de esta lista.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveAllSettings()}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Guardando...' : 'Guardar Cajas y Bodegas'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Cajas */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Monitor className="h-4 w-4 text-blue-600" />
                <span>Cajas de Cobro ({draft.registers.length})</span>
              </div>
              {canEdit && (
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    placeholder="#"
                    value={newRegNum}
                    onChange={(e) => setNewRegNum(e.target.value)}
                    className="col-span-2 h-9 rounded-lg border border-slate-200 bg-white px-2 text-center font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="Nombre de caja"
                    value={newRegName}
                    onChange={(e) => setNewRegName(e.target.value)}
                    className="col-span-5 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="Sucursal"
                    value={newRegBranch}
                    onChange={(e) => setNewRegBranch(e.target.value)}
                    className="col-span-3 h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={addRegister}
                    className="col-span-2 flex h-9 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              )}
              <div className="space-y-2">
                {draft.registers.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="font-bold">
                        Caja #{r.numero} · {r.nombre}
                      </div>
                      <div className="text-[10px] text-slate-500">Sucursal: {r.sucursal}</div>
                    </div>
                    {canEdit && draft.registers.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            registers: prev.registers.filter((x) => x.id !== r.id),
                          }))
                        }
                        className="text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Bodegas / Sucursales */}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Building2 className="h-4 w-4 text-indigo-600" />
                <span>Bodegas y Sucursales ({draft.branches.length})</span>
              </div>
              {canEdit && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Nombre bodega / sucursal *"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={addBranch}
                      className="flex h-9 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white"
                    >
                      <Plus className="h-4 w-4" />
                      Añadir
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Dirección (opcional)"
                      value={newBranchAddr}
                      onChange={(e) => setNewBranchAddr(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      placeholder="Teléfono (opcional)"
                      value={newBranchPhone}
                      onChange={(e) => setNewBranchPhone(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                </div>
              )}
              <div className="space-y-2">
                {draft.branches.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="font-bold">{b.nombre}</div>
                      {(b.direccion || b.telefono) && (
                        <div className="text-[10px] text-slate-500">
                          {[b.direccion, b.telefono].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    {canEdit && draft.branches.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            branches: prev.branches.filter((x) => x.id !== b.id),
                          }))
                        }
                        className="text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. 10 Dashboards POS */}
      {subTab === 'disenos' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                10 Diseños de Dashboard para Punto de Venta
              </h3>
              <p className="text-xs text-slate-500">
                Cada diseño conserva el 100% de las funciones y respeta los colores del tema activo en tu sistema.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveAllSettings()}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Aplicando...' : 'Guardar Diseño'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {POS_DASHBOARD_LAYOUTS.map((l) => {
              const selected = draft.dashboardLayout === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => {
                    const next = { ...draft, dashboardLayout: l.id };
                    setDraft(next);
                    if (canEdit) void saveAllSettings(next);
                  }}
                  className={`flex flex-col gap-2 rounded-2xl border p-3 text-left transition-all ${
                    selected
                      ? 'border-blue-600 bg-blue-600/10 ring-2 ring-blue-600/30'
                      : 'border-slate-200 bg-slate-50 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950'
                  }`}
                >
                  {renderWireframe(l.id)}
                  <div className="flex items-start justify-between gap-1">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{l.name}</div>
                      <span className="mt-0.5 inline-block rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {l.tag}
                      </span>
                    </div>
                    {selected && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] leading-snug text-slate-500">{l.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
