import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Mail,
  MessageCircle,
  Printer,
  QrCode,
  Save,
  Smartphone,
} from 'lucide-react';
import type { PosTicketFormatConfig, PublicCompany } from '../types/erp';

interface PosTicketFormatPanelProps {
  company: PublicCompany;
  value: PosTicketFormatConfig;
  canEdit: boolean;
  onChange: (next: PosTicketFormatConfig) => void;
  onSave: () => Promise<void>;
  saving?: boolean;
}

const SwitchRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: (v: boolean) => void;
}> = ({ label, hint, checked, disabled, onToggle }) => (
  <div className="space-y-1">
    <button
      type="button"
      disabled={disabled}
      onClick={() => onToggle(!checked)}
      className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left transition-colors hover:border-blue-400 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900"
    >
      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{label}</span>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
    {hint && (
      <p className="px-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{hint}</p>
    )}
  </div>
);

export const PosTicketFormatPanel: React.FC<PosTicketFormatPanelProps> = ({
  company,
  value,
  canEdit,
  onChange,
  onSave,
  saving,
}) => {
  const [qrPreview, setQrPreview] = useState<string>('');

  useEffect(() => {
    if (!value.mostrarCodigoQR) {
      setQrPreview('');
      return;
    }
    const targetUrl =
      value.paginaWeb?.trim() ||
      `https://cistek-erp.app/ticket?empresa=${encodeURIComponent(company.id)}`;
    void QRCode.toDataURL(targetUrl, { width: 120, margin: 1 })
      .then(setQrPreview)
      .catch(() => setQrPreview(''));
  }, [value.mostrarCodigoQR, value.paginaWeb, company.id]);

  const setField = <K extends keyof PosTicketFormatConfig>(
    key: K,
    val: PosTicketFormatConfig[K]
  ) => {
    onChange({ ...value, [key]: val });
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left: Exact Formato Ticket Form matching user screenshots */}
      <div className="space-y-5 xl:col-span-7">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Printer className="h-4 w-4 text-blue-600" />
              <span>Formato Ticket y Cotización</span>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onSave()}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Guardando...' : 'GUARDAR'}
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <label className="block text-[11px] font-medium text-slate-500">Encabezado</label>
              <input
                type="text"
                disabled={!canEdit}
                value={value.encabezado}
                onChange={(e) => setField('encabezado', e.target.value)}
                placeholder="Ej. Refaccionaria Mara"
                className="mt-0.5 w-full border-b border-slate-200 bg-transparent pb-1 text-sm font-semibold text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:text-white"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <label className="block text-[11px] font-medium text-slate-500">Pie de página</label>
              <input
                type="text"
                disabled={!canEdit}
                value={value.piePagina}
                onChange={(e) => setField('piePagina', e.target.value)}
                placeholder="Gracias Por Su Preferencia"
                className="mt-0.5 w-full border-b border-slate-200 bg-transparent pb-1 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:text-white"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <label className="block text-[11px] font-medium text-slate-500">Página web</label>
              <input
                type="text"
                disabled={!canEdit}
                value={value.paginaWeb}
                onChange={(e) => setField('paginaWeb', e.target.value)}
                placeholder="https://tuempresa.com"
                className="mt-0.5 w-full border-b border-slate-200 bg-transparent pb-1 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <label className="block text-[11px] font-medium text-slate-500">
                  Teléfono de la empresa
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={value.telefonoEmpresa}
                  onChange={(e) => setField('telefonoEmpresa', e.target.value)}
                  placeholder="Ej. 55 1234 5678"
                  className="mt-0.5 w-full border-b border-slate-200 bg-transparent pb-1 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:text-white"
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <label className="block text-[11px] font-medium text-slate-500">
                  Dirección / Sucursal
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={value.direccionEmpresa}
                  onChange={(e) => setField('direccionEmpresa', e.target.value)}
                  placeholder="Calle, número, colonia, ciudad"
                  className="mt-0.5 w-full border-b border-slate-200 bg-transparent pb-1 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:text-white"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <label className="block text-[11px] font-medium text-slate-500">
                Saludo personalizado (tickets digitales y cotizaciones)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={value.saludoDigital}
                onChange={(e) => setField('saludoDigital', e.target.value)}
                placeholder="¡Hola! Te compartimos tu comprobante de compra."
                className="mt-0.5 w-full border-b border-slate-200 bg-transparent pb-1 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:text-white"
              />
            </div>
          </div>

          {/* SUCURSAL */}
          <div className="mt-5 space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Sucursal
            </div>
            <SwitchRow
              label="Almacén"
              checked={value.mostrarAlmacen}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarAlmacen', v)}
            />
            <SwitchRow
              label="Logotipo"
              checked={value.mostrarLogotipo}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarLogotipo', v)}
            />
            <SwitchRow
              label="Teléfono"
              checked={value.mostrarTelefono}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarTelefono', v)}
            />
          </div>

          {/* GENERAL */}
          <div className="mt-5 space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              General
            </div>
            <SwitchRow
              label="Usuario"
              checked={value.mostrarUsuario}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarUsuario', v)}
            />
            <SwitchRow
              label="Vendedor"
              checked={value.mostrarVendedor}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarVendedor', v)}
            />
            <SwitchRow
              label="Leyenda de impuestos"
              checked={value.mostrarLeyendaImpuestos}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarLeyendaImpuestos', v)}
            />
            <SwitchRow
              label="Descuento"
              checked={value.mostrarDescuento}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarDescuento', v)}
            />
            <SwitchRow
              label="Tipo de cambio"
              checked={value.mostrarTipoCambio}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarTipoCambio', v)}
            />
            <SwitchRow
              label="Código QR"
              hint="El código QR impreso dirigirá a tus clientes a un menú con tus servicios activos: Tienda en línea y Autofactura."
              checked={value.mostrarCodigoQR}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarCodigoQR', v)}
            />
            <SwitchRow
              label="Comentario"
              checked={value.mostrarComentario}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarComentario', v)}
            />
            <SwitchRow
              label="Código del documento"
              checked={value.mostrarCodigoDocumento}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarCodigoDocumento', v)}
            />
          </div>

          {/* CLIENTE */}
          <div className="mt-5 space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Cliente
            </div>
            <SwitchRow
              label="Domicilio"
              checked={value.mostrarDomicilioCliente}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarDomicilioCliente', v)}
            />
          </div>

          {/* PRODUCTO */}
          <div className="mt-5 space-y-2">
            <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Producto
            </div>
            <SwitchRow
              label="Clave"
              checked={value.mostrarClaveProducto}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarClaveProducto', v)}
            />
            <SwitchRow
              label="Comentario"
              checked={value.mostrarComentarioProducto}
              disabled={!canEdit}
              onToggle={(v) => setField('mostrarComentarioProducto', v)}
            />
            <SwitchRow
              label="Desglosar paquetes"
              checked={value.desglosarPaquetes}
              disabled={!canEdit}
              onToggle={(v) => setField('desglosarPaquetes', v)}
            />
            <SwitchRow
              label="Desglosar lotes"
              checked={value.desglosarLotes}
              disabled={!canEdit}
              onToggle={(v) => setField('desglosarLotes', v)}
            />
          </div>

          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSave()}
              className="mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando Formato...' : 'GUARDAR'}
            </button>
          )}
        </div>
      </div>

      {/* Right: Live 80mm Thermal Ticket Preview */}
      <div className="xl:col-span-5">
        <div className="sticky top-4 rounded-2xl border border-slate-200 bg-slate-100 p-5 dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-blue-600" />
              Vista Previa Ticket 80mm
            </span>
            <span className="font-mono text-[10px] uppercase text-slate-400">En Vivo</span>
          </div>

          <div className="mx-auto w-full max-w-[300px] rounded-xl border border-dashed border-slate-300 bg-white p-5 font-mono text-[11px] text-slate-900 shadow-lg">
            {value.mostrarLogotipo && (
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 font-sans text-sm font-black text-blue-700">
                {(value.encabezado || company.nombre || 'C').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="text-center">
              <div className="text-sm font-extrabold uppercase tracking-wide">
                {value.encabezado || company.nombre}
              </div>
              {value.direccionEmpresa && (
                <div className="mt-0.5 text-[10px] text-slate-600">{value.direccionEmpresa}</div>
              )}
              {value.mostrarTelefono && value.telefonoEmpresa && (
                <div className="text-[10px] text-slate-600">Tel: {value.telefonoEmpresa}</div>
              )}
              {value.paginaWeb && (
                <div className="text-[10px] text-blue-700">{value.paginaWeb}</div>
              )}
              {value.mostrarAlmacen && (
                <div className="mt-0.5 text-[10px] font-bold">Almacén: Matriz Principal</div>
              )}
            </div>

            <div className="my-2.5 border-y border-dashed border-slate-400 py-1.5 text-[10px]">
              <div className="flex justify-between">
                <span>Folio: #1045</span>
                <span>12:45 PM</span>
              </div>
              {value.mostrarCodigoDocumento && <div>Cód Doc: TK-2026-1045</div>}
              {value.mostrarUsuario && <div>Cajero: cajero1</div>}
              {value.mostrarVendedor && <div>Vendedor: Ana López</div>}
              <div>Cliente: Mostrador</div>
              {value.mostrarDomicilioCliente && (
                <div className="text-slate-600">Dom: Av. Central #123, Col. Centro</div>
              )}
            </div>

            <div className="space-y-1.5 text-[10px]">
              <div className="flex justify-between font-bold">
                <span>CANT · DESCRIPCIÓN</span>
                <span>IMPORTE</span>
              </div>
              <div>
                <div className="flex justify-between">
                  <span>
                    2x {value.mostrarClaveProducto ? '[TP-01] ' : ''}Tapón Aceite Dir Ford
                  </span>
                  <span>$180.00</span>
                </div>
                {value.mostrarComentarioProducto && (
                  <div className="pl-3 text-[9px] italic text-slate-500">Garantía 30 días</div>
                )}
                {value.desglosarPaquetes && (
                  <div className="pl-3 text-[9px] text-slate-500">↳ Empaque x2 pzas</div>
                )}
                {value.desglosarLotes && (
                  <div className="pl-3 text-[9px] text-slate-500">↳ Lote: LT-2409</div>
                )}
              </div>
              <div className="flex justify-between">
                <span>1x {value.mostrarClaveProducto ? '[AC-05] ' : ''}Aceite Sintético 5W-30</span>
                <span>$220.00</span>
              </div>
            </div>

            <div className="my-2.5 border-y border-dashed border-slate-400 py-1.5 text-[10px]">
              {value.mostrarDescuento && (
                <div className="flex justify-between text-emerald-700">
                  <span>Descuento</span>
                  <span>-$20.00</span>
                </div>
              )}
              {value.mostrarLeyendaImpuestos && (
                <div className="flex justify-between text-slate-600">
                  <span>IVA incluido (16%)</span>
                  <span>$52.41</span>
                </div>
              )}
              <div className="mt-1 flex justify-between text-sm font-black">
                <span>TOTAL</span>
                <span>$380.00 MXN</span>
              </div>
              {value.mostrarTipoCambio && (
                <div className="flex justify-between text-[9px] text-slate-500">
                  <span>Tipo de cambio USD: $17.85</span>
                  <span>$21.29 USD</span>
                </div>
              )}
            </div>

            {value.mostrarComentario && (
              <div className="mb-2 text-[10px] italic text-slate-600">
                Nota: Revisar mercancía antes de salir.
              </div>
            )}

            {value.mostrarCodigoQR && qrPreview && (
              <div className="my-2 flex flex-col items-center gap-1">
                <img src={qrPreview} alt="QR Ticket" className="h-24 w-24" />
                <span className="flex items-center gap-1 text-[9px] text-slate-500">
                  <QrCode className="h-3 w-3" /> Tienda en línea y Autofactura
                </span>
              </div>
            )}

            <div className="mt-2 text-center text-[10px] font-bold">
              {value.piePagina || 'Gracias Por Su Preferencia'}
            </div>

            <div className="mt-3 flex items-center justify-center gap-2 border-t border-slate-200 pt-2 font-sans text-[9px] text-slate-400">
              <span className="flex items-center gap-1">
                <MessageCircle className="h-3 w-3 text-emerald-600" /> WhatsApp
              </span>
              <span>·</span>
              <span className="flex items-center gap-1">
                <Mail className="h-3 w-3 text-red-500" /> Gmail
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
