import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ClientItem,
  PosDigitalDispatchConfig,
  PosTicketFormatConfig,
  PublicCompany,
  QuoteRecord,
  SaleRecord,
} from '../types/erp';

interface PosReceiptModalProps {
  open: boolean;
  company: PublicCompany;
  sale?: SaleRecord | null;
  quote?: QuoteRecord | null;
  client?: ClientItem | null;
  ticketFormat: PosTicketFormatConfig;
  digitalDispatch: PosDigitalDispatchConfig;
  username: string;
  onClose: () => void;
  notify: (title: string, msg: string) => void;
}

export const PosReceiptModal: React.FC<PosReceiptModalProps> = ({
  open,
  company,
  sale,
  quote,
  client,
  ticketFormat,
  digitalDispatch,
  username,
  onClose,
  notify,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [copied, setCopied] = useState(false);

  const isQuote = Boolean(quote && !sale);
  const folio = sale?.id ?? quote?.id ?? 0;
  const total = sale?.total ?? quote?.total ?? 0;
  const clienteName = sale?.cliente ?? quote?.cliente ?? 'Mostrador';
  const docLabel = isQuote ? 'Cotización' : 'Ticket';

  useEffect(() => {
    if (!open) return;
    setPhoneInput(client?.telefonos?.[0] || digitalDispatch.whatsappPhone || '');
    setEmailInput(client?.correos?.[0] || '');
    if (ticketFormat.mostrarCodigoQR) {
      const targetUrl =
        ticketFormat.paginaWeb?.trim() ||
        `https://cistek-erp.app/${isQuote ? 'cotizacion' : 'ticket'}/${encodeURIComponent(company.id)}/${folio}`;
      void QRCode.toDataURL(targetUrl, { width: 120, margin: 1 })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(''));
    } else {
      setQrDataUrl('');
    }
  }, [open, folio, isQuote, client, company.id, ticketFormat.mostrarCodigoQR, ticketFormat.paginaWeb, digitalDispatch.whatsappPhone]);

  if (!open || (!sale && !quote)) return null;

  const lines = sale
    ? sale.productos.map((l) => ({
        codigo: l.codigo,
        descripcion: l.descripcion,
        cantidad: l.cantidad,
        precio: l.precio_venta,
      }))
    : (quote?.productos || []).map((l, idx) => ({
        codigo: `COT-${idx + 1}`,
        descripcion: l.descripcion,
        cantidad: l.cantidad,
        precio: l.precio_venta,
      }));

  const buildPlainText = () => {
    const header = `*${ticketFormat.encabezado || company.nombre}*`;
    const meta = [
      `${docLabel} #${folio}`,
      `Fecha: ${sale?.fecha_registro || quote?.fecha_registro || ''}`,
      `Cliente: ${clienteName}`,
      ticketFormat.mostrarTelefono && ticketFormat.telefonoEmpresa
        ? `Tel: ${ticketFormat.telefonoEmpresa}`
        : '',
      sale?.caja_nombre ? `Caja: ${sale.caja_nombre}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const itemsTxt = lines
      .map(
        (l) =>
          `• ${l.cantidad}x ${ticketFormat.mostrarClaveProducto ? `[${l.codigo}] ` : ''}${l.descripcion} — $${(l.cantidad * l.precio).toFixed(2)}`
      )
      .join('\n');
    const extras = sale?.gastos_adicionales?.length
      ? '\n' + sale.gastos_adicionales.map((g) => `+ ${g.concepto}: $${g.monto.toFixed(2)}`).join('\n')
      : '';
    const customMsg = (digitalDispatch.whatsappTemplate || '')
      .replaceAll('{cliente}', clienteName)
      .replaceAll('{empresa}', ticketFormat.encabezado || company.nombre)
      .replaceAll('{documento}', docLabel)
      .replaceAll('{folio}', String(folio))
      .replaceAll('{total}', total.toFixed(2))
      .replaceAll('{saludo}', ticketFormat.saludoDigital || '');

    return `${customMsg}\n\n${header}\n${meta}\n\n${itemsTxt}${extras}\n\n*TOTAL: $${total.toFixed(2)} MXN*\n${ticketFormat.piePagina || ''}`;
  };

  const logDispatch = async (canal: 'whatsapp' | 'gmail', destino: string) => {
    try {
      await apiRequest('/api/pos/send-receipt', {
        method: 'POST',
        body: JSON.stringify({
          tipo: isQuote ? 'cotizacion' : 'ticket',
          folio,
          canal,
          destino,
          cliente: clienteName,
          total,
        }),
      });
    } catch {
      // Non-blocking audit log
    }
  };

  const handleSendWhatsApp = async () => {
    const cleanPhone = phoneInput.replace(/[^\d]/g, '');
    const text = encodeURIComponent(buildPlainText());
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone.length === 10 ? `52${cleanPhone}` : cleanPhone}?text=${text}`
      : `https://web.whatsapp.com/send?text=${text}`;
    await logDispatch('whatsapp', cleanPhone || 'WhatsApp Web');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    notify('WhatsApp Listo', `Se abrió WhatsApp para enviar ${docLabel} #${folio}.`);
  };

  const handleSendGmail = async () => {
    const subject = encodeURIComponent(
      (digitalDispatch.gmailSubjectTemplate || '{documento} #{folio} — {empresa}')
        .replaceAll('{documento}', docLabel)
        .replaceAll('{folio}', String(folio))
        .replaceAll('{empresa}', ticketFormat.encabezado || company.nombre)
    );
    const body = encodeURIComponent(buildPlainText());
    const to = encodeURIComponent(emailInput.trim());
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subject}&body=${body}`;
    await logDispatch('gmail', emailInput.trim() || digitalDispatch.gmailAddress || 'Gmail');
    const anchor = document.createElement('a');
    anchor.href = gmailUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    notify('Gmail Abierto', `Correo redactado para ${docLabel} #${folio}.`);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      notify('Copiado', 'Comprobante copiado al portapapeles.');
    } catch {
      notify('Error', 'No se pudo copiar el texto.');
    }
  };

  const ivaEst = total - total / 1.16;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
        <div className="mb-3 flex items-center justify-between no-print">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {digitalDispatch.evitarImpresionAutomatica
              ? `${docLabel} Digital (Sin Papel)`
              : `${docLabel} #${folio}`}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Ticket Content */}
        <div className="mx-auto max-w-[320px] rounded-xl border border-dashed border-slate-300 bg-white p-4 font-mono text-[11px]">
          {ticketFormat.mostrarLogotipo && (
            <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 font-sans text-sm font-black text-blue-700">
              {(ticketFormat.encabezado || company.nombre || 'C').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="text-center">
            <h3 className="text-sm font-extrabold uppercase">
              {ticketFormat.encabezado || company.nombre}
            </h3>
            {ticketFormat.direccionEmpresa && (
              <p className="text-[10px] text-slate-600">{ticketFormat.direccionEmpresa}</p>
            )}
            {ticketFormat.mostrarTelefono && ticketFormat.telefonoEmpresa && (
              <p className="text-[10px] text-slate-600">Tel: {ticketFormat.telefonoEmpresa}</p>
            )}
            {ticketFormat.paginaWeb && (
              <p className="text-[10px] text-blue-700">{ticketFormat.paginaWeb}</p>
            )}
            {ticketFormat.mostrarAlmacen && sale?.caja_nombre && (
              <p className="text-[10px] font-semibold">{sale.caja_nombre}</p>
            )}
          </div>

          <div className="my-2 border-y border-dashed border-slate-400 py-1.5 text-[10px]">
            <div className="flex justify-between">
              <span className="font-bold">
                {docLabel} #{folio}
              </span>
              <span>{sale?.fecha_registro || quote?.fecha_registro}</span>
            </div>
            {ticketFormat.mostrarCodigoDocumento && (
              <div>Cód Doc: {isQuote ? 'CT' : 'TK'}-{folio}</div>
            )}
            {ticketFormat.mostrarUsuario && <div>Cajero: {sale?.registrado_por || username}</div>}
            {ticketFormat.mostrarVendedor && (sale?.vendedor || username) && (
              <div>Vendedor: {sale?.vendedor || username}</div>
            )}
            <div>Cliente: {clienteName}</div>
            {ticketFormat.mostrarDomicilioCliente && client?.domicilios?.[0]?.direccion && (
              <div className="text-slate-600">Dom: {client.domicilios[0].direccion}</div>
            )}
            {isQuote && quote?.vigencia && <div>Vigencia: {quote.vigencia}</div>}
          </div>

          <div className="space-y-1 text-[10px]">
            {lines.map((l, i) => (
              <div key={i} className="flex justify-between gap-2">
                <span className="truncate">
                  {l.cantidad}x {ticketFormat.mostrarClaveProducto ? `[${l.codigo}] ` : ''}
                  {l.descripcion}
                </span>
                <span className="shrink-0 font-semibold">${(l.cantidad * l.precio).toFixed(2)}</span>
              </div>
            ))}
            {sale?.gastos_adicionales?.map((g, i) => (
              <div key={i} className="flex justify-between text-slate-600">
                <span>{g.concepto}</span>
                <span>${g.monto.toFixed(2)}</span>
              </div>
            ))}
          </div>

          <div className="my-2 border-y border-dashed border-slate-400 py-1.5">
            {ticketFormat.mostrarLeyendaImpuestos && (
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>IVA incluido (est. 16%)</span>
                <span>${ivaEst.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-black">
              <span>TOTAL</span>
              <span>${total.toFixed(2)} MXN</span>
            </div>
            {sale?.metodo_pago && (
              <div className="text-[10px] text-slate-600">Pago: {sale.metodo_pago}</div>
            )}
          </div>

          {ticketFormat.mostrarComentario && sale?.comentario && (
            <p className="mb-2 text-[10px] italic text-slate-600">Nota: {sale.comentario}</p>
          )}

          {ticketFormat.mostrarCodigoQR && qrDataUrl && (
            <div className="my-2 flex flex-col items-center gap-1">
              <img src={qrDataUrl} alt="QR" className="h-24 w-24" />
              <span className="flex items-center gap-1 text-[9px] text-slate-500">
                <QrCode className="h-3 w-3" /> Tienda en línea y Autofactura
              </span>
            </div>
          )}

          <p className="mt-2 text-center text-[10px] font-bold">
            {ticketFormat.piePagina || 'Gracias Por Su Preferencia'}
          </p>
        </div>

        {/* Digital Delivery Controls (WhatsApp Web & Gmail) */}
        <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 no-print">
          <div className="text-[11px] font-bold text-slate-700">
            Enviar Digitalmente (Evitar Imprimir Papel)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              placeholder="WhatsApp cliente (10 díg.)"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs"
            />
            <input
              type="email"
              placeholder="Correo Gmail cliente"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {digitalDispatch.whatsappEnabled && (
              <button
                type="button"
                onClick={() => void handleSendWhatsApp()}
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp Web
              </button>
            )}
            {digitalDispatch.gmailEnabled && (
              <button
                type="button"
                onClick={() => void handleSendGmail()}
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
              >
                <Mail className="h-4 w-4" />
                Enviar Gmail
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar texto del comprobante'}
          </button>
        </div>

        {/* Footer Actions */}
        <div className="mt-3 flex gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${
              digitalDispatch.evitarImpresionAutomatica
                ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            <Printer className="h-4 w-4" />
            Imprimir 80mm / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] flex-1 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
