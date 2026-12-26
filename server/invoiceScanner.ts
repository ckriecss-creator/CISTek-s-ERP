import path from 'path';
import type { GoogleGenAI } from '@google/genai';
import type { ProductItem, SupplierItem } from './types.ts';

export interface InvoiceProductMatch {
  codigo: string;
  descripcion: string;
  unidad: string;
  stock: number;
  costo_neto: number;
  impuestos: number;
  score: number;
  reason: 'codigo_exacto' | 'nombre_similar';
}

export interface ScannedInvoiceItem {
  id: string;
  codigo_proveedor: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  costo_unitario: number;
  descuento_pct: number;
  descuento_monto: number;
  impuestos_pct: number;
  importe: number;
  matchType: 'exact_code' | 'fuzzy_name' | 'unmatched';
  matchedProductCode: string | null;
  suggestedMatches: InvoiceProductMatch[];
}

export interface ScannedInvoiceResult {
  source: 'xml_cfdi' | 'ai_vision';
  proveedor: string;
  matchedProveedor: string;
  rfc_emisor: string;
  folio_factura: string;
  fecha_factura: string;
  metodo_pago: string;
  subtotal: number;
  descuento_total: number;
  iva_total: number;
  total: number;
  summary: string;
  warnings: string[];
  items: ScannedInvoiceItem[];
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function toNum(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[$,\s%]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function unescapeXml(val: string): string {
  return val
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function getAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tag.match(re);
  if (!m) return '';
  return unescapeXml((m[1] ?? m[2] ?? '').trim());
}

function normalizeText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'de', 'la', 'el', 'los', 'las', 'en', 'con', 'para', 'por', 'del', 'un', 'una', 'y', 'o', 'sin', 'al', 'a',
]);

function tokenize(s: string): string[] {
  return normalizeText(s)
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function computeSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return Math.max(0.65, Math.min(0.95, 0.55 + ratio * 0.4));
  }
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let common = 0;
  for (const w of ta) {
    if (tb.has(w)) common++;
  }
  if (common === 0) return 0;
  const jaccard = common / (ta.size + tb.size - common);
  const recall = common / Math.min(ta.size, tb.size);
  return Math.min(0.94, jaccard * 0.55 + recall * 0.45);
}

function matchProduct(
  rawCode: string,
  rawDesc: string,
  inventory: ProductItem[]
): {
  matchType: 'exact_code' | 'fuzzy_name' | 'unmatched';
  matchedProductCode: string | null;
  suggestedMatches: InvoiceProductMatch[];
} {
  const cleanCode = rawCode.trim().toLowerCase();
  if (cleanCode) {
    const exact = inventory.find(
      (p) =>
        p.codigo.trim().toLowerCase() === cleanCode ||
        (p.codigos || []).some((c) => String(c || '').trim().toLowerCase() === cleanCode)
    );
    if (exact) {
      return {
        matchType: 'exact_code',
        matchedProductCode: exact.codigo,
        suggestedMatches: [
          {
            codigo: exact.codigo,
            descripcion: exact.descripcion,
            unidad: exact.unidad || 'PZA',
            stock: Number(exact.stock || 0),
            costo_neto: Number(exact.costo_neto || 0),
            impuestos: Number(exact.impuestos ?? 16),
            score: 1,
            reason: 'codigo_exacto',
          },
        ],
      };
    }
  }

  const scored: InvoiceProductMatch[] = [];
  for (const p of inventory) {
    const score = computeSimilarity(rawDesc, p.descripcion);
    if (score >= 0.42) {
      scored.push({
        codigo: p.codigo,
        descripcion: p.descripcion,
        unidad: p.unidad || 'PZA',
        stock: Number(p.stock || 0),
        costo_neto: Number(p.costo_neto || 0),
        impuestos: Number(p.impuestos ?? 16),
        score: Number(score.toFixed(2)),
        reason: 'nombre_similar',
      });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 3);
  if (top.length > 0 && top[0].score >= 0.72) {
    return {
      matchType: 'fuzzy_name',
      matchedProductCode: top[0].codigo,
      suggestedMatches: top,
    };
  }
  return {
    matchType: 'unmatched',
    matchedProductCode: null,
    suggestedMatches: top,
  };
}

function matchSupplierName(
  rawName: string,
  rawRfc: string,
  suppliers: SupplierItem[]
): string {
  const cleanRfc = rawRfc.trim().toLowerCase();
  if (cleanRfc) {
    const byRfc = suppliers.find(
      (s) =>
        String(s.alias || '').trim().toLowerCase() === cleanRfc ||
        String(s.comentario || '').toLowerCase().includes(cleanRfc)
    );
    if (byRfc) return byRfc.nombre;
  }
  const cleanName = normalizeText(rawName);
  if (!cleanName) return '';
  let best = '';
  let bestScore = 0;
  for (const s of suppliers) {
    const nameScore = computeSimilarity(rawName, s.nombre);
    const aliasScore = s.alias ? computeSimilarity(rawName, s.alias) : 0;
    const score = Math.max(nameScore, aliasScore);
    if (score > bestScore) {
      bestScore = score;
      best = s.nombre;
    }
  }
  return bestScore >= 0.55 ? best : '';
}

function normalizeDate(raw: string): string {
  const trimmed = String(raw || '').trim();
  const isoMatch = trimmed.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmMatch = trimmed.match(/(\d{2})[/\-.](\d{2})[/\-.](\d{4})/);
  if (dmMatch) return `${dmMatch[3]}-${dmMatch[2]}-${dmMatch[1]}`;
  return new Date().toISOString().slice(0, 10);
}

function normalizePaymentMethod(raw: string): string {
  const low = normalizeText(raw);
  if (!low) return 'Efectivo';
  if (low.includes('03') || low.includes('transfer')) return 'Transferencia';
  if (low.includes('04') || low.includes('28') || low.includes('tarj')) return 'Tarjeta';
  if (low.includes('02') || low.includes('cheq')) return 'Cheque';
  if (low.includes('99') || low.includes('credito') || low.includes('ppd')) return 'Crédito';
  return 'Efectivo';
}

function normalizeUnit(raw: string): string {
  const u = String(raw || '').trim().toUpperCase();
  if (!u) return 'PZA';
  if (u === 'H87' || u.startsWith('PIEZA') || u.startsWith('PZ')) return 'PZA';
  if (u === 'KGM' || u.startsWith('KILO') || u === 'KG') return 'KG';
  if (u === 'LTR' || u.startsWith('LITRO') || u === 'LT' || u === 'L') return 'LT';
  if (u === 'MTR' || u.startsWith('METRO') || u === 'MT') return 'MT';
  if (u === 'XBX' || u.startsWith('CAJA') || u === 'CJA') return 'CAJA';
  if (u === 'XPK' || u.startsWith('PAQ')) return 'PAQ';
  if (u === 'E48' || u.startsWith('SERV')) return 'SERV';
  return u.slice(0, 12);
}

export function parseCfdiXmlInvoice(params: {
  xmlText: string;
  inventory: ProductItem[];
  suppliers: SupplierItem[];
  defaultTaxPct: number;
}): ScannedInvoiceResult {
  const { xmlText, inventory, suppliers, defaultTaxPct } = params;
  const warnings: string[] = [];

  const compMatch = xmlText.match(/<(?:cfdi:)?Comprobante\b[^>]*>/i);
  if (!compMatch) {
    throw new Error('El archivo XML no parece ser una factura CFDI válida (falta nodo Comprobante).');
  }
  const compTag = compMatch[0];
  const serie = getAttr(compTag, 'Serie');
  const folio = getAttr(compTag, 'Folio');
  const folioFactura = [serie, folio].filter(Boolean).join('-') || getAttr(compTag, 'UUID') || '';
  const fechaFactura = normalizeDate(getAttr(compTag, 'Fecha'));
  const subtotal = toNum(getAttr(compTag, 'SubTotal'), 0);
  const descuentoTotal = toNum(getAttr(compTag, 'Descuento'), 0);
  const total = toNum(getAttr(compTag, 'Total'), 0);
  const formaPago = getAttr(compTag, 'FormaPago');
  const metodoPagoRaw = getAttr(compTag, 'MetodoPago');

  const emisorMatch = xmlText.match(/<(?:cfdi:)?Emisor\b[^>]*>/i);
  const proveedor = emisorMatch ? getAttr(emisorMatch[0], 'Nombre') : '';
  const rfcEmisor = emisorMatch ? getAttr(emisorMatch[0], 'Rfc') : '';

  const impuestosRootMatch = xmlText.match(/<(?:cfdi:)?Impuestos\b[^>]*TotalImpuestosTrasladados="([^"]*)"/i);
  let ivaTotal = impuestosRootMatch ? toNum(impuestosRootMatch[1], 0) : 0;

  const items: ScannedInvoiceItem[] = [];
  const conceptoRegex = /<(?:cfdi:)?Concepto\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:cfdi:)?Concepto>)/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = conceptoRegex.exec(xmlText)) !== null) {
    const attrs = `<Concepto ${match[1]}>`;
    const body = match[2] || '';
    const noIdent = getAttr(attrs, 'NoIdentificacion');
    const claveProdServ = getAttr(attrs, 'ClaveProdServ');
    const codigoProv = noIdent || claveProdServ || '';
    const descripcion = getAttr(attrs, 'Descripcion') || `Concepto ${idx + 1}`;
    const cantidad = Math.max(0.001, toNum(getAttr(attrs, 'Cantidad'), 1));
    const unidad = normalizeUnit(getAttr(attrs, 'Unidad') || getAttr(attrs, 'ClaveUnidad') || 'PZA');
    const costoUnitario = Math.max(0, toNum(getAttr(attrs, 'ValorUnitario'), 0));
    const descuentoMonto = Math.max(0, toNum(getAttr(attrs, 'Descuento'), 0));
    const importe = Math.max(0, toNum(getAttr(attrs, 'Importe'), cantidad * costoUnitario));
    const descuentoPct = importe > 0 && descuentoMonto > 0 ? Number(((descuentoMonto / importe) * 100).toFixed(2)) : 0;

    let taxPct = defaultTaxPct;
    const trasladoMatch = body.match(/<(?:cfdi:)?Traslado\b[^>]*>/i);
    if (trasladoMatch) {
      const tasa = getAttr(trasladoMatch[0], 'TasaOCuota');
      if (tasa !== '') {
        const n = toNum(tasa, defaultTaxPct / 100);
        taxPct = n <= 1 ? Number((n * 100).toFixed(2)) : n;
      }
    }

    const matchRes = matchProduct(codigoProv, descripcion, inventory);
    items.push({
      id: `xml_${idx + 1}_${Date.now()}`,
      codigo_proveedor: codigoProv,
      descripcion,
      cantidad,
      unidad,
      costo_unitario: Number(costoUnitario.toFixed(4)),
      descuento_pct: descuentoPct,
      descuento_monto: Number(descuentoMonto.toFixed(2)),
      impuestos_pct: taxPct,
      importe: Number(importe.toFixed(2)),
      ...matchRes,
    });
    idx++;
  }

  if (items.length === 0) {
    throw new Error('La factura XML no contiene conceptos de productos (<cfdi:Concepto>).');
  }

  if (!ivaTotal && total > 0 && subtotal > 0) {
    const inferredIva = total - (subtotal - descuentoTotal);
    if (inferredIva > 0.01) ivaTotal = Number(inferredIva.toFixed(2));
  }

  const matchedProveedor = matchSupplierName(proveedor, rfcEmisor, suppliers);
  if (proveedor && !matchedProveedor) {
    warnings.push(`El proveedor "${proveedor}" no existe aún en tu catálogo; puedes registrarlo o elegir uno.`);
  }

  const unmatchedCount = items.filter((it) => it.matchType === 'unmatched').length;
  if (unmatchedCount > 0) {
    warnings.push(`${unmatchedCount} producto(s) no fueron identificados automáticamente. Vincúlalos manualmente o créalos como nuevos.`);
  }

  return {
    source: 'xml_cfdi',
    proveedor,
    matchedProveedor,
    rfc_emisor: rfcEmisor,
    folio_factura: folioFactura,
    fecha_factura: fechaFactura,
    metodo_pago: normalizePaymentMethod(formaPago || metodoPagoRaw),
    subtotal: Number(subtotal.toFixed(2)),
    descuento_total: Number(descuentoTotal.toFixed(2)),
    iva_total: Number(ivaTotal.toFixed(2)),
    total: Number((total || subtotal - descuentoTotal + ivaTotal).toFixed(2)),
    summary: `CFDI XML leído con exactitud: ${items.length} concepto(s) de ${proveedor || 'Proveedor'}.`,
    warnings,
    items,
  };
}

export async function scanInvoiceWithAi(params: {
  ai: GoogleGenAI;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  inventory: ProductItem[];
  suppliers: SupplierItem[];
  defaultTaxPct?: number;
  notes?: string;
}): Promise<ScannedInvoiceResult> {
  const { ai, fileName, mimeType, buffer, inventory, suppliers, defaultTaxPct = 16, notes = '' } = params;
  const ext = path.extname(fileName || '').toLowerCase();

  type InputPart =
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string }
    | { type: 'document'; data: string; mime_type: string };

  const inputParts: InputPart[] = [];
  const promptText = [
    `Archivo de factura/nota de compra: ${fileName || 'factura'}`,
    notes.trim() ? `Notas adicionales del usuario: ${notes.trim()}` : '',
    'Analiza la imagen o PDF de la factura/nota de remisión/ticket de proveedor y extrae todos los datos y partidas en JSON estricto.',
  ]
    .filter(Boolean)
    .join('\n');

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    inputParts.push({ type: 'text', text: promptText });
    inputParts.push({
      type: 'document',
      data: buffer.toString('base64'),
      mime_type: 'application/pdf',
    });
  } else if (IMAGE_MIME_BY_EXT[ext] || mimeType.startsWith('image/')) {
    const resolvedMime = IMAGE_MIME_BY_EXT[ext] || mimeType || 'image/jpeg';
    inputParts.push({ type: 'text', text: promptText });
    inputParts.push({
      type: 'image',
      data: buffer.toString('base64'),
      mime_type: resolvedMime,
    });
  } else {
    throw new Error('Formato no soportado. Usa XML (CFDI), PDF o imagen (JPG, PNG, WEBP).');
  }

  const systemInstruction = [
    'Eres un auditor contable experto en lectura de facturas, remisiones y tickets de proveedores en México para CISTek ERP.',
    'Extrae los datos exactos de la factura y CADA producto/concepto listado.',
    'Reglas:',
    '- proveedor: nombre comercial o razón social del emisor.',
    '- rfc_emisor: RFC si aparece, si no cadena vacía.',
    '- folio_factura: serie y folio o número de nota/factura.',
    '- fecha_factura: formato YYYY-MM-DD.',
    '- metodo_pago: Efectivo, Transferencia, Tarjeta, Cheque o Crédito (si aparece).',
    '- costo_unitario: precio unitario SIN impuesto (antes de IVA si la factura los desglosa; si solo hay total por unidad, pon ese).',
    '- descuento_pct y descuento_monto: si la partida tiene descuento por línea, indícalo; si no, 0.',
    `- impuestos_pct: porcentaje de IVA (ej. 16, 8, 0). Por defecto usa ${defaultTaxPct} si la factura no indica tasa.`,
    '- codigo_proveedor: código interno del proveedor, SKU, clave o código de barras si aparece en la fila (vacío si no hay).',
    '- No inventes productos ni incluyas filas de subtotal, IVA, total, flete o pie de página como productos.',
    '- Si algún texto o número es borroso, agrega una advertencia clara en warnings.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: inputParts,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          proveedor: { type: 'string' },
          rfc_emisor: { type: 'string' },
          folio_factura: { type: 'string' },
          fecha_factura: { type: 'string' },
          metodo_pago: { type: 'string' },
          subtotal: { type: 'number' },
          descuento_total: { type: 'number' },
          iva_total: { type: 'number' },
          total: { type: 'number' },
          summary: { type: 'string' },
          warnings: { type: 'array', items: { type: 'string' } },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                codigo_proveedor: { type: 'string' },
                descripcion: { type: 'string' },
                cantidad: { type: 'number' },
                unidad: { type: 'string' },
                costo_unitario: { type: 'number' },
                descuento_pct: { type: 'number' },
                descuento_monto: { type: 'number' },
                impuestos_pct: { type: 'number' },
                importe: { type: 'number' },
              },
              required: ['descripcion', 'cantidad', 'costo_unitario'],
            },
          },
        },
        required: ['proveedor', 'items', 'summary', 'warnings'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('La IA no devolvió datos legibles de la factura. Intenta con una foto más nítida o PDF.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Respuesta inesperada al interpretar la factura. Intenta de nuevo.');
  }

  const proveedor = String(parsed.proveedor || '').trim();
  const rfcEmisor = String(parsed.rfc_emisor || '').trim();
  const folioFactura = String(parsed.folio_factura || '').trim();
  const fechaFactura = normalizeDate(String(parsed.fecha_factura || ''));
  const subtotal = Math.max(0, toNum(parsed.subtotal, 0));
  const descuentoTotal = Math.max(0, toNum(parsed.descuento_total, 0));
  const ivaTotal = Math.max(0, toNum(parsed.iva_total, 0));
  const total = Math.max(0, toNum(parsed.total, 0));
  const warnings: string[] = Array.isArray(parsed.warnings)
    ? parsed.warnings.map((w) => String(w)).filter(Boolean)
    : [];

  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const items: ScannedInvoiceItem[] = rawItems
    .map((row, idx): ScannedInvoiceItem | null => {
      const r = (row || {}) as Record<string, unknown>;
      const descripcion = String(r.descripcion || '').trim();
      if (!descripcion) return null;
      const codigoProv = String(r.codigo_proveedor || '').trim();
      const cantidad = Math.max(0.001, toNum(r.cantidad, 1));
      const unidad = normalizeUnit(String(r.unidad || 'PZA'));
      const costoUnitario = Math.max(0, toNum(r.costo_unitario, 0));
      const descuentoPct = Math.max(0, Math.min(99, toNum(r.descuento_pct, 0)));
      const descuentoMonto = Math.max(0, toNum(r.descuento_monto, 0));
      const impuestosPct = Number.isFinite(toNum(r.impuestos_pct, defaultTaxPct))
        ? toNum(r.impuestos_pct, defaultTaxPct)
        : defaultTaxPct;
      const importe = Math.max(0, toNum(r.importe, cantidad * costoUnitario - descuentoMonto));

      const matchRes = matchProduct(codigoProv, descripcion, inventory);
      return {
        id: `ai_${idx + 1}_${Date.now()}`,
        codigo_proveedor: codigoProv,
        descripcion,
        cantidad: Number(cantidad.toFixed(3)),
        unidad,
        costo_unitario: Number(costoUnitario.toFixed(4)),
        descuento_pct: Number(descuentoPct.toFixed(2)),
        descuento_monto: Number(descuentoMonto.toFixed(2)),
        impuestos_pct: Number(impuestosPct.toFixed(2)),
        importe: Number(importe.toFixed(2)),
        ...matchRes,
      };
    })
    .filter((x): x is ScannedInvoiceItem => x !== null);

  if (items.length === 0) {
    warnings.push('No se detectaron partidas de productos en la imagen. Verifica que el área de conceptos sea legible.');
  }

  const matchedProveedor = matchSupplierName(proveedor, rfcEmisor, suppliers);
  if (proveedor && !matchedProveedor) {
    warnings.push(`El proveedor "${proveedor}" no existe en tu catálogo; puedes registrarlo o elegir otro.`);
  }
  const unmatchedCount = items.filter((it) => it.matchType === 'unmatched').length;
  if (unmatchedCount > 0) {
    warnings.push(`${unmatchedCount} producto(s) no se identificaron automáticamente. Vincúlalos manualmente o créalos como nuevos.`);
  }

  const computedTotal = items.reduce((s, it) => s + it.importe, 0);

  return {
    source: 'ai_vision',
    proveedor,
    matchedProveedor,
    rfc_emisor: rfcEmisor,
    folio_factura: folioFactura,
    fecha_factura: fechaFactura,
    metodo_pago: normalizePaymentMethod(String(parsed.metodo_pago || '')),
    subtotal: Number((subtotal || computedTotal).toFixed(2)),
    descuento_total: Number(descuentoTotal.toFixed(2)),
    iva_total: Number(ivaTotal.toFixed(2)),
    total: Number((total || computedTotal + ivaTotal - descuentoTotal).toFixed(2)),
    summary: String(parsed.summary || `Factura escaneada: ${items.length} partida(s) detectada(s).`),
    warnings,
    items,
  };
}
