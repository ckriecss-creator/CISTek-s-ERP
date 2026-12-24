import path from 'path';
import type { GoogleGenAI } from '@google/genai';
import * as XLSX from 'xlsx';

export interface ExtractedProductCandidate {
  codigo: string;
  codigos: string[];
  descripcion: string;
  caracteristicas?: string;
  departamento: string;
  categoria: string;
  unidad: string;
  impuestos: number;
  costo_neto: number;
  precio_1: number;
  precio_2: number;
  precio_3: number;
  precio_4: number;
  stock: number;
  control_inventario: boolean;
}

export interface AiProductAnalysisResult {
  products: ExtractedProductCandidate[];
  summary: string;
  warnings: string[];
}

const TEXT_EXTENSIONS = new Set(['.csv', '.tsv', '.txt', '.json', '.xml']);
const EXCEL_EXTENSIONS = new Set(['.xlsx', '.xls', '.ods']);
const EXCEL_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.spreadsheet',
]);
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function toFiniteNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[$,\s]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function sanitizeCode(raw: unknown, idx: number): string {
  const s = String(raw ?? '')
    .trim()
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 64);
  return s || `IMP-${Date.now().toString().slice(-5)}-${idx + 1}`;
}

export async function analyzeProductsDocumentWithAi(params: {
  ai: GoogleGenAI;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  defaultTaxPct?: number;
  notes?: string;
}): Promise<AiProductAnalysisResult> {
  const { ai, fileName, mimeType, buffer, defaultTaxPct = 16, notes = '' } = params;
  const ext = path.extname(fileName || '').toLowerCase();

  const systemInstruction = [
    'Eres un especialista en migración de catálogos de inventario y punto de venta para CISTek ERP (México).',
    'Analiza el documento adjunto exportado de otro sistema (Excel .xlsx/.xls/.ods, CSV, TSV, TXT, JSON, XML, PDF o captura de pantalla/imagen).',
    'Extrae TODOS los productos/artículos reales que encuentres y devuélvelos en JSON estricto.',
    'Reglas importantes:',
    '- codigo: SKU, código principal o código de barras. Si no existe, genera uno corto único tipo "ART-001".',
    '- codigos: lista de códigos alternos o adicionales de barra (vacía si no hay).',
    '- descripcion: nombre claro del producto o servicio (obligatorio, no vacío).',
    '- departamento y categoria: infiere si faltan o usa "General".',
    '- unidad: normaliza a PZA, KG, LT, MT, CAJA, PAQ, SERV, etc. (por defecto "PZA").',
    `- impuestos: porcentaje de IVA/impuesto numérico (ej. 16, 8, 0). Si el documento no lo especifica, usa ${defaultTaxPct}.`,
    '- costo_neto: costo unitario de compra numérico (>= 0). Si no aparece, 0.',
    '- precio_1..precio_4: precios de venta al público (con impuesto si así viene en el origen; si solo hay un precio, pon ese en precio_1 y 0 en los demás o copia los niveles que existan).',
    '- stock: existencia actual numérica (0 si no se especifica).',
    '- control_inventario: true para productos físicos, false solo si es claramente un servicio.',
    '- Ignora encabezados, totales, subtotales, líneas de pie de página o filas vacías.',
    '- Incluye un resumen breve en español y advertencias sobre precios/códigos faltantes o ambiguos.',
  ].join('\n');

  const userPromptLines = [
    `Archivo: ${fileName || 'documento'}`,
    notes.trim() ? `Indicaciones del usuario: ${notes.trim()}` : '',
    'Extrae los productos en el formato JSON especificado.',
  ].filter(Boolean);

  type InteractionInputPart =
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string }
    | { type: 'document'; data: string; mime_type: string };

  const inputParts: InteractionInputPart[] = [];
  const extraWarnings: string[] = [];

  if (EXCEL_EXTENSIONS.has(ext) || EXCEL_MIME_TYPES.has(mimeType)) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheetSections: string[] = [];
    for (const sheetName of workbook.SheetNames) {
      if (sheetSections.length >= 5) {
        extraWarnings.push(
          `El libro tiene ${workbook.SheetNames.length} hojas; se analizaron las primeras 5 hojas con datos.`
        );
        break;
      }
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
      if (!csv) continue;
      sheetSections.push(`=== HOJA: ${sheetName} ===\n${csv}`);
    }
    if (sheetSections.length === 0) {
      throw new Error('El archivo de Excel está vacío o no contiene hojas con datos de productos.');
    }
    let combinedCsv = sheetSections.join('\n\n');
    if (combinedCsv.length > 180_000) {
      combinedCsv = combinedCsv.slice(0, 180_000);
      extraWarnings.push(
        'El archivo Excel es muy extenso; se analizó solo el primer bloque de datos. Divide el catálogo en archivos más pequeños si faltan productos.'
      );
    }
    inputParts.push({
      type: 'text',
      text: `${userPromptLines.join('\n')}\n\n--- CONTENIDO DEL LIBRO EXCEL (CONVERTIDO A CSV) ---\n${combinedCsv}\n--- FIN DEL DOCUMENTO ---`,
    });
  } else if (TEXT_EXTENSIONS.has(ext) || mimeType.startsWith('text/') || mimeType === 'application/json') {
    let textContent = buffer.toString('utf8');
    // Limit huge text dumps safely to prevent exceeding context budget
    if (textContent.length > 180_000) {
      textContent = textContent.slice(0, 180_000);
      extraWarnings.push(
        'El documento es muy extenso; se analizó solo el primer bloque de texto. Divide el archivo si faltan productos.'
      );
    }
    inputParts.push({
      type: 'text',
      text: `${userPromptLines.join('\n')}\n\n--- CONTENIDO DEL DOCUMENTO ---\n${textContent}\n--- FIN DEL DOCUMENTO ---`,
    });
  } else if (ext === '.pdf' || mimeType === 'application/pdf') {
    inputParts.push({ type: 'text', text: userPromptLines.join('\n') });
    inputParts.push({
      type: 'document',
      data: buffer.toString('base64'),
      mime_type: 'application/pdf',
    });
  } else if (IMAGE_MIME_BY_EXT[ext] || mimeType.startsWith('image/')) {
    const resolvedMime = IMAGE_MIME_BY_EXT[ext] || mimeType || 'image/png';
    inputParts.push({ type: 'text', text: userPromptLines.join('\n') });
    inputParts.push({
      type: 'image',
      data: buffer.toString('base64'),
      mime_type: resolvedMime,
    });
  } else {
    throw new Error(
      'Formato no compatible. Sube Excel (.xlsx, .xls, .ods), CSV, TSV, TXT, JSON, XML, PDF o imagen/captura (PNG, JPG, WEBP) exportada desde el otro sistema.'
    );
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: systemInstruction,
    input: inputParts,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          warnings: {
            type: 'array',
            items: { type: 'string' },
          },
          products: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                codigo: { type: 'string' },
                codigos: { type: 'array', items: { type: 'string' } },
                descripcion: { type: 'string' },
                caracteristicas: { type: 'string' },
                departamento: { type: 'string' },
                categoria: { type: 'string' },
                unidad: { type: 'string' },
                impuestos: { type: 'number' },
                costo_neto: { type: 'number' },
                precio_1: { type: 'number' },
                precio_2: { type: 'number' },
                precio_3: { type: 'number' },
                precio_4: { type: 'number' },
                stock: { type: 'number' },
                control_inventario: { type: 'boolean' },
              },
              required: [
                'codigo',
                'descripcion',
                'departamento',
                'categoria',
                'unidad',
                'impuestos',
                'costo_neto',
                'precio_1',
                'stock',
                'control_inventario',
              ],
            },
          },
        },
        required: ['summary', 'warnings', 'products'],
      },
    },
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error('La IA no devolvió datos para este documento.');
  }

  let parsed: { summary?: unknown; warnings?: unknown; products?: unknown };
  try {
    parsed = JSON.parse(rawText) as { summary?: unknown; warnings?: unknown; products?: unknown };
  } catch {
    throw new Error('La respuesta de la IA no tuvo formato JSON válido.');
  }

  const rawProducts = Array.isArray(parsed.products) ? parsed.products : [];
  const products: ExtractedProductCandidate[] = [];
  rawProducts.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const descripcion = String(rec.descripcion ?? '').trim().slice(0, 240);
    if (!descripcion) return;
    const codigo = sanitizeCode(rec.codigo, idx);
    const codigos = Array.isArray(rec.codigos)
      ? Array.from(
          new Set(
            rec.codigos
              .map((c) => String(c ?? '').trim())
              .filter((c) => c && c !== codigo)
          )
        ).slice(0, 12)
      : [];
    const p1 = Math.max(0, Number(toFiniteNumber(rec.precio_1, 0).toFixed(2)));
    const p2 = Math.max(0, Number(toFiniteNumber(rec.precio_2, 0).toFixed(2)));
    const p3 = Math.max(0, Number(toFiniteNumber(rec.precio_3, 0).toFixed(2)));
    const p4 = Math.max(0, Number(toFiniteNumber(rec.precio_4, 0).toFixed(2)));

    products.push({
      codigo,
      codigos,
      descripcion,
      caracteristicas: String(rec.caracteristicas ?? '').trim().slice(0, 400),
      departamento: String(rec.departamento ?? 'General').trim().slice(0, 80) || 'General',
      categoria: String(rec.categoria ?? 'General').trim().slice(0, 80) || 'General',
      unidad: String(rec.unidad ?? 'PZA').trim().toUpperCase().slice(0, 16) || 'PZA',
      impuestos: Math.max(0, Math.min(100, Number(toFiniteNumber(rec.impuestos, defaultTaxPct).toFixed(2)))),
      costo_neto: Math.max(0, Number(toFiniteNumber(rec.costo_neto, 0).toFixed(2))),
      precio_1: p1,
      precio_2: p2,
      precio_3: p3,
      precio_4: p4,
      stock: Math.max(0, Number(toFiniteNumber(rec.stock, 0).toFixed(3))),
      control_inventario: rec.control_inventario !== false,
    });
  });

  const aiWarnings = Array.isArray(parsed.warnings)
    ? parsed.warnings.map((w) => String(w).trim()).filter(Boolean).slice(0, 12)
    : [];
  const warnings = [...extraWarnings, ...aiWarnings].slice(0, 15);

  return {
    products,
    summary: String(parsed.summary ?? `Se detectaron ${products.length} producto(s).`).trim(),
    warnings,
  };
}
