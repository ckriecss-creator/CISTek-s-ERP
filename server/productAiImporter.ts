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
    generation_config: { thinking_level: 'low' },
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

export interface InventoryAuditStats {
  total_skus: number;
  total_unidades: number;
  valor_costo: number;
  valor_venta: number;
  sin_stock: number;
  stock_bajo: number;
  sin_costo: number;
  margen_negativo: number;
  margen_bajo: number;
  duplicados_descripcion: number;
}

export interface InventoryAiAnalysisResult {
  stats: InventoryAuditStats;
  puntaje_salud: number;
  resumen_ejecutivo: string;
  alertas_criticas: Array<{
    titulo: string;
    detalle: string;
    codigos: string[];
  }>;
  sugerencias_reabasto: Array<{
    codigo: string;
    descripcion: string;
    stock_actual: number;
    prioridad: 'Alta' | 'Media' | 'Baja';
    accion: string;
  }>;
  oportunidades_precio: Array<{
    codigo: string;
    descripcion: string;
    costo: number;
    precio_actual: number;
    margen_pct: number;
    recomendacion: string;
  }>;
  acciones_rapidas: string[];
}

interface RawInventoryLike {
  codigo?: string;
  descripcion?: string;
  departamento?: string;
  categoria?: string;
  unidad?: string;
  costo_neto?: number;
  precio_1?: number;
  precios_con_impuesto?: number[];
  stock?: number;
  control_inventario?: boolean;
  impuestos?: number;
}

export async function analyzeExistingInventoryWithAi(params: {
  ai: GoogleGenAI;
  inventario: RawInventoryLike[];
  recentSalesQtyByCode?: Record<string, number>;
  focus?: string;
}): Promise<InventoryAiAnalysisResult> {
  const { ai, inventario, recentSalesQtyByCode = {}, focus = '' } = params;

  let totalUnidades = 0;
  let valorCosto = 0;
  let valorVenta = 0;
  let sinStock = 0;
  let stockBajo = 0;
  let sinCosto = 0;
  let margenNegativo = 0;
  let margenBajo = 0;
  const descCounts = new Map<string, number>();

  const normalized = inventario.map((p) => {
    const codigo = String(p.codigo || '').trim();
    const descripcion = String(p.descripcion || '').trim();
    const stock = Number(p.stock ?? 0);
    const costo = Math.max(0, Number(p.costo_neto ?? 0));
    const precio = Math.max(
      0,
      Number(p.precio_1 ?? p.precios_con_impuesto?.[0] ?? 0)
    );
    const controla = p.control_inventario !== false;
    const margenPct =
      costo > 0 ? Number((((precio - costo) / costo) * 100).toFixed(1)) : 0;
    const sold = Number(recentSalesQtyByCode[codigo] || 0);

    if (descripcion) {
      const key = descripcion.toLowerCase();
      descCounts.set(key, (descCounts.get(key) || 0) + 1);
    }

    if (controla) {
      const safeStock = Math.max(0, stock);
      totalUnidades += safeStock;
      valorCosto += safeStock * costo;
      valorVenta += safeStock * precio;
      if (stock <= 0) sinStock += 1;
      else if (stock <= 5) stockBajo += 1;
    }
    if (costo <= 0) sinCosto += 1;
    if (costo > 0 && precio < costo) margenNegativo += 1;
    else if (costo > 0 && margenPct < 15) margenBajo += 1;

    return {
      codigo,
      descripcion: descripcion.slice(0, 80),
      depto: String(p.departamento || 'General').slice(0, 32),
      cat: String(p.categoria || 'General').slice(0, 32),
      stock: Number(stock.toFixed(2)),
      costo: Number(costo.toFixed(2)),
      precio: Number(precio.toFixed(2)),
      margen_pct: margenPct,
      controla,
      vendidos_reciente: sold,
      issueScore:
        (controla && stock <= 0 ? 5 : 0) +
        (costo > 0 && precio < costo ? 6 : 0) +
        (controla && stock > 0 && stock <= 5 ? 3 : 0) +
        (costo <= 0 ? 2 : 0) +
        (costo > 0 && margenPct < 15 ? 2 : 0) +
        (sold > 0 ? 1 : 0),
    };
  });

  const duplicadosDesc = Array.from(descCounts.values()).filter((n) => n > 1).length;

  const stats: InventoryAuditStats = {
    total_skus: normalized.length,
    total_unidades: Number(totalUnidades.toFixed(2)),
    valor_costo: Number(valorCosto.toFixed(2)),
    valor_venta: Number(valorVenta.toFixed(2)),
    sin_stock: sinStock,
    stock_bajo: stockBajo,
    sin_costo: sinCosto,
    margen_negativo: margenNegativo,
    margen_bajo: margenBajo,
    duplicados_descripcion: duplicadosDesc,
  };

  if (normalized.length === 0) {
    return {
      stats,
      puntaje_salud: 0,
      resumen_ejecutivo:
        'Tu catálogo de inventario aún no tiene productos registrados. Usa "Importar con IA" (Excel, CSV, PDF o foto) o "Nuevo Artículo" para empezar.',
      alertas_criticas: [],
      sugerencias_reabasto: [],
      oportunidades_precio: [],
      acciones_rapidas: [
        'Importar tu lista inicial de productos desde Excel o CSV con IA.',
        'Registrar precios con IVA incluido y costo neto de compra para medir márgenes.',
      ],
    };
  }

  // Prioritize problematic and active items, capped safely for fast, focused analysis
  const sample = [...normalized]
    .sort((a, b) => b.issueScore - a.issueScore || b.vendidos_reciente - a.vendidos_reciente || b.stock * b.costo - a.stock * a.costo)
    .slice(0, 180)
    .map(({ issueScore: _score, ...rest }) => rest);

  const systemInstruction = [
    'Eres un auditor experto de inventarios y rentabilidad minorista para CISTek ERP (México).',
    'Analiza las métricas globales y la muestra de productos reales proporcionada.',
    'Responde exclusivamente en JSON estricto y en español claro, directo y accionable para el dueño o encargado de tienda.',
    'Reglas:',
    '- puntaje_salud: entero de 0 a 100 evaluando stock, márgenes y calidad de datos (costos faltantes/duplicados).',
    '- resumen_ejecutivo: máximo 2-3 oraciones con hallazgos clave reales (sin inventar datos).',
    '- alertas_criticas: máximo 5 alertas reales (ej. productos con pérdida, agotados clave, costos en $0). Incluye códigos exactos.',
    '- sugerencias_reabasto: máximo 8 productos agotados o con stock bajo prioritarios.',
    '- oportunidades_precio: máximo 8 productos con margen negativo o bajo (<15%) o sin costo para corregir.',
    '- acciones_rapidas: 3 a 5 pasos concretos que el encargado puede ejecutar hoy.',
  ].join('\n');

  const promptText = [
    focus.trim() ? `Enfoque solicitado por el usuario: ${focus.trim()}` : '',
    `Métricas exactas del catálogo completo: ${JSON.stringify(stats)}`,
    `Muestra priorizada (${sample.length} de ${normalized.length} SKUs):`,
    JSON.stringify(sample),
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction: systemInstruction,
    input: [{ type: 'text', text: promptText }],
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          puntaje_salud: { type: 'number' },
          resumen_ejecutivo: { type: 'string' },
          alertas_criticas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titulo: { type: 'string' },
                detalle: { type: 'string' },
                codigos: { type: 'array', items: { type: 'string' } },
              },
              required: ['titulo', 'detalle', 'codigos'],
            },
          },
          sugerencias_reabasto: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                codigo: { type: 'string' },
                descripcion: { type: 'string' },
                stock_actual: { type: 'number' },
                prioridad: { type: 'string' },
                accion: { type: 'string' },
              },
              required: ['codigo', 'descripcion', 'stock_actual', 'prioridad', 'accion'],
            },
          },
          oportunidades_precio: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                codigo: { type: 'string' },
                descripcion: { type: 'string' },
                costo: { type: 'number' },
                precio_actual: { type: 'number' },
                margen_pct: { type: 'number' },
                recomendacion: { type: 'string' },
              },
              required: ['codigo', 'descripcion', 'costo', 'precio_actual', 'margen_pct', 'recomendacion'],
            },
          },
          acciones_rapidas: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: [
          'puntaje_salud',
          'resumen_ejecutivo',
          'alertas_criticas',
          'sugerencias_reabasto',
          'oportunidades_precio',
          'acciones_rapidas',
        ],
      },
    },
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    throw new Error('La IA no devolvió resultados para el inventario.');
  }

  let parsed: Partial<InventoryAiAnalysisResult>;
  try {
    parsed = JSON.parse(rawText) as Partial<InventoryAiAnalysisResult>;
  } catch {
    throw new Error('La respuesta de análisis de la IA no tuvo formato JSON válido.');
  }

  const clampPriority = (v: unknown): 'Alta' | 'Media' | 'Baja' => {
    const s = String(v || '').toLowerCase();
    if (s.includes('alta')) return 'Alta';
    if (s.includes('baja')) return 'Baja';
    return 'Media';
  };

  return {
    stats,
    puntaje_salud: Math.max(0, Math.min(100, Math.round(toFiniteNumber(parsed.puntaje_salud, 70)))),
    resumen_ejecutivo: String(parsed.resumen_ejecutivo || '').trim(),
    alertas_criticas: Array.isArray(parsed.alertas_criticas)
      ? parsed.alertas_criticas.slice(0, 6).map((a) => ({
          titulo: String(a?.titulo || '').trim(),
          detalle: String(a?.detalle || '').trim(),
          codigos: Array.isArray(a?.codigos) ? a.codigos.map((c) => String(c)).slice(0, 8) : [],
        }))
      : [],
    sugerencias_reabasto: Array.isArray(parsed.sugerencias_reabasto)
      ? parsed.sugerencias_reabasto.slice(0, 10).map((s) => ({
          codigo: String(s?.codigo || '').trim(),
          descripcion: String(s?.descripcion || '').trim(),
          stock_actual: toFiniteNumber(s?.stock_actual, 0),
          prioridad: clampPriority(s?.prioridad),
          accion: String(s?.accion || '').trim(),
        }))
      : [],
    oportunidades_precio: Array.isArray(parsed.oportunidades_precio)
      ? parsed.oportunidades_precio.slice(0, 10).map((o) => ({
          codigo: String(o?.codigo || '').trim(),
          descripcion: String(o?.descripcion || '').trim(),
          costo: toFiniteNumber(o?.costo, 0),
          precio_actual: toFiniteNumber(o?.precio_actual, 0),
          margen_pct: toFiniteNumber(o?.margen_pct, 0),
          recomendacion: String(o?.recomendacion || '').trim(),
        }))
      : [],
    acciones_rapidas: Array.isArray(parsed.acciones_rapidas)
      ? parsed.acciones_rapidas.map((a) => String(a || '').trim()).filter(Boolean).slice(0, 8)
      : [],
  };
}
