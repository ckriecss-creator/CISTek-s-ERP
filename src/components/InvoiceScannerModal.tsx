import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  FileCode2,
  FileText,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  SwitchCamera,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, uploadFile } from '../lib/api';
import type {
  PosCatalogConfig,
  ProductItem,
  PurchaseLineItem,
  SupplierItem,
} from '../types/erp';

interface InvoiceProductMatch {
  codigo: string;
  descripcion: string;
  unidad: string;
  stock: number;
  costo_neto: number;
  impuestos: number;
  score: number;
  reason: 'codigo_exacto' | 'nombre_similar';
}

interface ScannedInvoiceItemApi {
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

interface ScannedInvoiceApiResult {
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
  items: ScannedInvoiceItemApi[];
}

type DraftLinkMode = 'linked' | 'new_product' | 'unlinked';

interface ScannedDraftRow {
  id: string;
  include: boolean;
  codigo_proveedor: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  costo_unitario: number;
  descuento_pct: number;
  impuestos_pct: number;
  linkMode: DraftLinkMode;
  matchType: 'exact_code' | 'fuzzy_name' | 'unmatched' | 'manual';
  linkedProductCode: string | null;
  newProductCode: string;
  suggestedMatches: InvoiceProductMatch[];
}

interface InvoiceScannerModalProps {
  open: boolean;
  inventory: ProductItem[];
  suppliers: SupplierItem[];
  catalogConfig: PosCatalogConfig;
  onClose: () => void;
  onApply: (payload: {
    proveedor: string;
    folio_factura: string;
    fecha_factura: string;
    metodo_pago: string;
    extraIva: number;
    appendMode: boolean;
    lines: PurchaseLineItem[];
    newSupplierSuggestion?: string;
    document?: {
      filename: string;
      originalName: string;
      tipo: 'factura' | 'cotizacion';
    };
  }) => void;
  onAttachManualDocument?: (doc: {
    filename: string;
    originalName: string;
    tipo: 'factura' | 'cotizacion';
    folio?: string;
    proveedor?: string;
  }) => void;
  notify: (title: string, msg: string) => void;
}

function makeSuggestedNewCode(rawProvCode: string, idx: number): string {
  const clean = rawProvCode.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  if (clean) return clean.toUpperCase();
  return `FAC-${Date.now().toString().slice(-4)}-${idx + 1}`;
}

export const InvoiceScannerModal: React.FC<InvoiceScannerModalProps> = ({
  open,
  inventory,
  suppliers,
  catalogConfig,
  onClose,
  onApply,
  onAttachManualDocument,
  notify,
}) => {
  const [step, setStep] = useState<'capture' | 'review'>('capture');
  const [captureTab, setCaptureTab] = useState<'file' | 'camera' | 'manual_pdf'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [docTipo, setDocTipo] = useState<'factura' | 'cotizacion'>('factura');
  const [manualFolio, setManualFolio] = useState('');
  const [manualProveedor, setManualProveedor] = useState('');
  const [uploadingManual, setUploadingManual] = useState(false);
  const [uploadedDocRef, setUploadedDocRef] = useState<{
    filename: string;
    originalName: string;
  } | null>(null);
  const [notes, setNotes] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [dragging, setDragging] = useState(false);

  // Camera state (PC webcam & Android APK rear camera)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  // Review state
  const [scanMeta, setScanMeta] = useState<{
    source: 'xml_cfdi' | 'ai_vision';
    summary: string;
    warnings: string[];
    rfc_emisor: string;
    subtotal: number;
    descuento_total: number;
    iva_total: number;
    total: number;
  } | null>(null);
  const [invProveedor, setInvProveedor] = useState('');
  const [invRawProveedor, setInvRawProveedor] = useState('');
  const [invFolio, setInvFolio] = useState('');
  const [invFecha, setInvFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [invMetodoPago, setInvMetodoPago] = useState('Efectivo');
  const [appendMode, setAppendMode] = useState(true);
  const [rows, setRows] = useState<ScannedDraftRow[]>([]);
  const [linkingRowId, setLinkingRowId] = useState<string | null>(null);
  const [linkSearch, setLinkSearch] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Tu navegador o dispositivo no permite cámara en vivo aquí. Usa el botón "Tomar Foto (Cámara)" o sube un archivo.'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
      } catch {
        setCameraError(
          'No se pudo acceder a la cámara. Concede el permiso de cámara o usa el botón "Tomar Foto (Cámara)" para abrir la cámara nativa del celular.'
        );
      }
    },
    [facingMode, stopCamera]
  );

  // Stop camera & revoke object URL on close or unmount
  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, stopCamera]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Reset modal when opening fresh
  useEffect(() => {
    if (open) {
      setStep('capture');
      setScanError('');
      setCameraError('');
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      setDocTipo('factura');
      setManualFolio('');
      setManualProveedor('');
      setUploadedDocRef(null);
      setNotes('');
      setScanMeta(null);
      setRows([]);
      setLinkingRowId(null);
      setLinkSearch('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Start/stop camera automatically when switching tab inside capture step
  useEffect(() => {
    if (!open || step !== 'capture') {
      stopCamera();
      return;
    }
    if (captureTab === 'camera' && !selectedFile) {
      void startCamera(facingMode);
    } else {
      stopCamera();
    }
  }, [open, step, captureTab, selectedFile, facingMode, startCamera, stopCamera]);

  const inventoryByCode = useMemo(() => {
    const m = new Map<string, ProductItem>();
    for (const p of inventory) m.set(p.codigo, p);
    return m;
  }, [inventory]);

  const applySelectedFile = (file: File | null) => {
    setScanError('');
    setUploadedDocRef(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setSelectedFile(file);
    if (file && (file.type.startsWith('image/') || file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleAttachManual = async () => {
    if (!selectedFile) {
      setScanError('Selecciona un PDF, imagen o XML de la factura o cotización.');
      return;
    }
    setUploadingManual(true);
    setScanError('');
    try {
      const uploaded = uploadedDocRef || (await uploadFile(selectedFile));
      setUploadedDocRef({ filename: uploaded.filename, originalName: uploaded.originalName });
      onAttachManualDocument?.({
        filename: uploaded.filename,
        originalName: uploaded.originalName,
        tipo: docTipo,
        folio: manualFolio.trim() || undefined,
        proveedor: manualProveedor || undefined,
      });
      notify(
        docTipo === 'cotizacion' ? 'Cotización Adjuntada' : 'Factura Adjuntada',
        `Puedes ver "${uploaded.originalName}" y capturar los productos manualmente en Compras.`
      );
      onClose();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'No se pudo subir el documento.');
    } finally {
      setUploadingManual(false);
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    // Cap max dimension at 1920px so upload is fast and still crisp for OCR
    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `factura_${Date.now()}.jpg`, { type: 'image/jpeg' });
        applySelectedFile(file);
        stopCamera();
      },
      'image/jpeg',
      0.92
    );
  };

  const handleScan = async (overrideFile?: File) => {
    const fileToScan = overrideFile || selectedFile;
    if (!fileToScan) {
      setScanError('Selecciona o captura una factura (foto, PDF o XML CFDI) primero.');
      return;
    }
    setScanning(true);
    setScanError('');
    try {
      const form = new FormData();
      form.append('file', fileToScan);
      form.append('defaultTaxPct', String(catalogConfig.ivaDefault ?? 16));
      if (notes.trim()) form.append('notes', notes.trim());

      const res = await apiRequest<ScannedInvoiceApiResult>('/api/pos/purchases/scan-invoice', {
        method: 'POST',
        body: form,
      });

      setScanMeta({
        source: res.source,
        summary: res.summary,
        warnings: res.warnings || [],
        rfc_emisor: res.rfc_emisor || '',
        subtotal: res.subtotal || 0,
        descuento_total: res.descuento_total || 0,
        iva_total: res.iva_total || 0,
        total: res.total || 0,
      });
      setInvRawProveedor(res.proveedor || '');
      setInvProveedor(res.matchedProveedor || '');
      setInvFolio(res.folio_factura || '');
      setInvFecha(res.fecha_factura || new Date().toISOString().slice(0, 10));
      setInvMetodoPago(res.metodo_pago || 'Efectivo');

      const draftRows: ScannedDraftRow[] = (res.items || []).map((it, idx) => {
        const hasMatch = Boolean(it.matchedProductCode && inventoryByCode.has(it.matchedProductCode));
        return {
          id: it.id || `row_${idx}`,
          include: true,
          codigo_proveedor: it.codigo_proveedor || '',
          descripcion: it.descripcion || '',
          cantidad: Number(it.cantidad || 1),
          unidad: it.unidad || 'PZA',
          costo_unitario: Number(it.costo_unitario || 0),
          descuento_pct: Number(it.descuento_pct || 0),
          impuestos_pct: Number.isFinite(it.impuestos_pct) ? it.impuestos_pct : catalogConfig.ivaDefault ?? 16,
          linkMode: hasMatch ? 'linked' : 'unlinked',
          matchType: hasMatch ? it.matchType : 'unmatched',
          linkedProductCode: hasMatch ? it.matchedProductCode : null,
          newProductCode: makeSuggestedNewCode(it.codigo_proveedor || '', idx),
          suggestedMatches: it.suggestedMatches || [],
        };
      });
      setRows(draftRows);
      setStep('review');
      stopCamera();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'No se pudo analizar la factura.');
    } finally {
      setScanning(false);
    }
  };

  const updateRow = (id: string, patch: Partial<ScannedDraftRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const getProvCodeConflict = (row: ScannedDraftRow): ProductItem | null => {
    const prov = row.codigo_proveedor.trim().toLowerCase();
    if (!prov) return null;
    const targetCode =
      row.linkMode === 'linked' && row.linkedProductCode
        ? row.linkedProductCode.trim().toLowerCase()
        : row.linkMode === 'new_product'
        ? row.newProductCode.trim().toLowerCase()
        : '';
    return (
      inventory.find((p) => {
        const pLow = p.codigo.trim().toLowerCase();
        if (targetCode && pLow === targetCode) return false;
        return pLow === prov || (p.codigos || []).some((c) => String(c || '').trim().toLowerCase() === prov);
      }) || null
    );
  };

  const getNewCodeConflict = (row: ScannedDraftRow): ProductItem | null => {
    if (row.linkMode !== 'new_product') return null;
    const code = row.newProductCode.trim().toLowerCase();
    if (!code) return null;
    return inventory.find((p) => p.codigo.trim().toLowerCase() === code) || null;
  };

  const linkSearchMatches = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    if (!q) return inventory.slice(0, 12);
    return inventory
      .filter(
        (p) =>
          p.descripcion.toLowerCase().includes(q) ||
          p.codigo.toLowerCase().includes(q) ||
          (p.codigos || []).some((c) => String(c || '').toLowerCase().includes(q))
      )
      .slice(0, 20);
  }, [linkSearch, inventory]);

  const includedRows = rows.filter((r) => r.include);
  const linkedCount = includedRows.filter((r) => r.linkMode === 'linked' && r.linkedProductCode).length;
  const newCount = includedRows.filter((r) => r.linkMode === 'new_product').length;
  const unlinkedCount = includedRows.filter((r) => r.linkMode === 'unlinked').length;

  const estimatedSubtotal = includedRows.reduce((acc, r) => {
    const netUnit = r.costo_unitario * (1 - r.descuento_pct / 100);
    return acc + netUnit * r.cantidad;
  }, 0);

  const estimatedIva = includedRows.reduce((acc, r) => {
    const netUnit = r.costo_unitario * (1 - r.descuento_pct / 100);
    return acc + netUnit * r.cantidad * (r.impuestos_pct / 100);
  }, 0);

  const handleConfirmImport = async () => {
    if (includedRows.length === 0) {
      notify('Sin partidas', 'Selecciona al menos una partida para agregar a Compras.');
      return;
    }
    if (unlinkedCount > 0) {
      notify(
        'Productos sin vincular',
        `Tienes ${unlinkedCount} partida(s) sin identificar. Vincúlala(s) manualmente a un producto del catálogo, márcala(s) como "Crear nuevo", o desmárcala(s).`
      );
      return;
    }

    for (const r of includedRows) {
      if (r.linkMode === 'new_product' && !r.newProductCode.trim()) {
        notify('Código requerido', `Asigna un código interno al producto nuevo "${r.descripcion}".`);
        return;
      }
      const newConflict = getNewCodeConflict(r);
      if (newConflict) {
        notify(
          'Código duplicado',
          `El código "${r.newProductCode}" ya existe en ${newConflict.descripcion}. Usa "Vincular" o cambia el código.`
        );
        return;
      }
      const provConflict = getProvCodeConflict(r);
      if (provConflict) {
        notify(
          'Código de proveedor repetido',
          `El código "${r.codigo_proveedor}" ya pertenece a ${provConflict.codigo} - ${provConflict.descripcion}. Cambia el código o vincula ese producto.`
        );
        return;
      }
    }

    const tiers =
      catalogConfig.priceTiers && catalogConfig.priceTiers.length > 0
        ? catalogConfig.priceTiers
        : [
            { nombre: 'Público', utilidadPct: 30 },
            { nombre: 'Mayoreo', utilidadPct: 25 },
            { nombre: 'Taller / Especial', utilidadPct: 20 },
            { nombre: 'Distribuidor', utilidadPct: 15 },
          ];

    const lines: PurchaseLineItem[] = includedRows.map((r) => {
      const baseCost = Math.max(0, Number(r.costo_unitario || 0));
      const discPct = Math.max(0, Math.min(99, Number(r.descuento_pct || 0)));
      const netUnit = Number((baseCost * (1 - discPct / 100)).toFixed(4));
      const discAmtPerUnit = Number((baseCost - netUnit).toFixed(4));
      const taxPct = Number.isFinite(r.impuestos_pct) ? r.impuestos_pct : catalogConfig.ivaDefault ?? 16;

      if (r.linkMode === 'linked' && r.linkedProductCode) {
        const prod = inventoryByCode.get(r.linkedProductCode);
        const utils =
          prod?.utilidades && prod.utilidades.length > 0 && !catalogConfig.applyDefaultsOnPurchase
            ? prod.utilidades
            : tiers.map((t) => Number(t.utilidadPct || 0));
        const noTaxPrices = utils.map((u) => Number((netUnit * (1 + u / 100)).toFixed(2)));
        const withTaxPrices = noTaxPrices.map((np) => Number((np * (1 + taxPct / 100)).toFixed(2)));

        return {
          codigo: prod?.codigo || r.linkedProductCode,
          descripcion: prod?.descripcion || r.descripcion,
          cantidad: Math.max(0.001, Number(r.cantidad || 1)),
          precio_compra: netUnit,
          costo_base: baseCost,
          clave_proveedor: r.codigo_proveedor.trim() || undefined,
          unidad: r.unidad || prod?.unidad || 'PZA',
          impuestos: taxPct,
          descuentos:
            discPct > 0
              ? [{ tipo: 'pct', valor: discPct, nota: 'Descuento en factura' }]
              : undefined,
          descuento_pct_total: discPct,
          descuento_monto_total: Number((discAmtPerUnit * r.cantidad).toFixed(2)),
          comentario:
            r.matchType === 'manual'
              ? `Vinculado manualmente desde factura: ${r.descripcion}`
              : `Escaneado de factura ${invFolio || ''}`.trim(),
          precios: noTaxPrices,
          precios_con_impuesto: withTaxPrices,
          utilidades: utils,
        };
      }

      // New product created automatically when purchase is saved
      const utils = tiers.map((t) => Number(t.utilidadPct || 0));
      const noTaxPrices = utils.map((u) => Number((netUnit * (1 + u / 100)).toFixed(2)));
      const withTaxPrices = noTaxPrices.map((np) => Number((np * (1 + taxPct / 100)).toFixed(2)));

      return {
        codigo: r.newProductCode.trim().toUpperCase(),
        descripcion: r.descripcion.trim(),
        cantidad: Math.max(0.001, Number(r.cantidad || 1)),
        precio_compra: netUnit,
        costo_base: baseCost,
        clave_proveedor: r.codigo_proveedor.trim() || undefined,
        unidad: r.unidad || 'PZA',
        impuestos: taxPct,
        descuentos:
          discPct > 0
            ? [{ tipo: 'pct', valor: discPct, nota: 'Descuento en factura' }]
            : undefined,
        descuento_pct_total: discPct,
        descuento_monto_total: Number((discAmtPerUnit * r.cantidad).toFixed(2)),
        comentario: `Producto nuevo desde factura ${invFolio || ''}`.trim(),
        precios: noTaxPrices,
        precios_con_impuesto: withTaxPrices,
        utilidades: utils,
      };
    });

    let docPayload:
      | { filename: string; originalName: string; tipo: 'factura' | 'cotizacion' }
      | undefined;
    if (uploadedDocRef) {
      docPayload = { ...uploadedDocRef, tipo: docTipo };
    } else if (selectedFile) {
      try {
        const up = await uploadFile(selectedFile);
        docPayload = {
          filename: up.filename,
          originalName: up.originalName,
          tipo: docTipo,
        };
      } catch {
        // Non-blocking: still import lines if file archive fails
      }
    }

    onApply({
      proveedor: invProveedor || '',
      folio_factura: invFolio.trim(),
      fecha_factura: invFecha,
      metodo_pago: invMetodoPago,
      extraIva: Number((scanMeta?.iva_total || estimatedIva || 0).toFixed(2)),
      appendMode,
      lines,
      newSupplierSuggestion: !invProveedor && invRawProveedor ? invRawProveedor : undefined,
      document: docPayload,
    });
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <ScanLine className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Escáner de Facturas — Compras
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                PC y APK: cámara en vivo, foto, PDF o XML CFDI con vinculación manual de productos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {step === 'capture' && (
            <div className="space-y-4">
              {/* Mode selector */}
              <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-100 p-1 sm:grid-cols-3 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setCaptureTab('file')}
                  className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
                    captureTab === 'file'
                      ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Upload className="h-4 w-4" />
                  <span>Escanear (IA / XML)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applySelectedFile(null);
                    setCaptureTab('camera');
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
                    captureTab === 'camera'
                      ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  <span>Cámara en Vivo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureTab('manual_pdf')}
                  className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
                    captureTab === 'manual_pdf'
                      ? 'bg-white text-amber-600 shadow-xs dark:bg-slate-800 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  <span>Subir PDF Manual</span>
                </button>
              </div>

              {(captureTab === 'file' || captureTab === 'manual_pdf') && !selectedFile && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) applySelectedFile(f);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                    dragging
                      ? 'border-blue-500 bg-blue-500/10'
                      : captureTab === 'manual_pdf'
                      ? 'border-amber-400/60 bg-amber-50/40 dark:border-amber-700/60 dark:bg-amber-950/20'
                      : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/60'
                  }`}
                >
                  {captureTab === 'manual_pdf' ? (
                    <>
                      <FileText className="mx-auto h-10 w-10 text-amber-600 dark:text-amber-400" />
                      <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                        Subir PDF de Factura o Cotización (Captura Manual)
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Adjunta el <strong>PDF</strong> o imagen de tu proveedor para verlo en Compras mientras capturas tus productos manualmente y guardarlo en el historial.
                      </p>
                      <div className="mt-4 flex justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDocTipo('factura')}
                          className={`min-h-[38px] rounded-lg px-4 text-xs font-bold transition-colors ${
                            docTipo === 'factura'
                              ? 'bg-amber-600 text-white'
                              : 'border border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          Factura
                        </button>
                        <button
                          type="button"
                          onClick={() => setDocTipo('cotizacion')}
                          className={`min-h-[38px] rounded-lg px-4 text-xs font-bold transition-colors ${
                            docTipo === 'cotizacion'
                              ? 'bg-amber-600 text-white'
                              : 'border border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          Cotización
                        </button>
                      </div>
                      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white hover:bg-amber-700">
                          <Upload className="h-4 w-4" />
                          <span>Seleccionar PDF / Imagen / XML</span>
                          <input
                            type="file"
                            accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,application/pdf,image/*,text/xml,application/xml"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) applySelectedFile(f);
                            }}
                          />
                        </label>
                        <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800">
                          <Camera className="h-4 w-4 text-amber-600" />
                          <span>Tomar Foto (Cámara APK)</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) applySelectedFile(f);
                            }}
                          />
                        </label>
                      </div>
                    </>
                  ) : (
                    <>
                      <ScanLine className="mx-auto h-10 w-10 text-blue-600 dark:text-blue-400" />
                      <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                        Captura o sube tu factura / nota de proveedor
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Soporta <strong>XML CFDI (lectura exacta sin IA)</strong>, <strong>PDF</strong> e imágenes <strong>JPG, PNG, WEBP</strong>.
                      </p>

                      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700">
                          <Camera className="h-4 w-4" />
                          <span>Tomar Foto (Cámara APK / Móvil)</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) applySelectedFile(f);
                            }}
                          />
                        </label>
                        <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800">
                          <FileText className="h-4 w-4 text-emerald-600" />
                          <span>Seleccionar Imagen, PDF o XML</span>
                          <input
                            type="file"
                            accept=".xml,.pdf,.jpg,.jpeg,.png,.webp,image/*,application/pdf,text/xml,application/xml"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) applySelectedFile(f);
                            }}
                          />
                        </label>
                      </div>
                    </>
                  )}
                </div>
              )}

              {captureTab === 'camera' && !selectedFile && (
                <div className="space-y-3">
                  <div className="relative overflow-hidden rounded-2xl border border-slate-700 bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="h-[52vh] max-h-[420px] w-full object-contain sm:h-[360px]"
                    />
                    {cameraActive && (
                      <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]">
                        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1 text-[11px] font-semibold text-white">
                          Encuadra la factura con buena luz y sin reflejos
                        </span>
                      </div>
                    )}
                    {!cameraActive && !cameraError && (
                      <div className="flex h-60 flex-col items-center justify-center gap-2 text-xs text-slate-300">
                        <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
                        <span>Abriendo cámara...</span>
                      </div>
                    )}
                  </div>

                  {cameraError && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                      <p>{cameraError}</p>
                      <label className="mt-2 inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg bg-amber-600 px-3 font-bold text-white">
                        <Camera className="h-4 w-4" />
                        <span>Abrir Cámara Nativa</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) applySelectedFile(f);
                          }}
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <SwitchCamera className="h-4 w-4" />
                      <span>Voltear cámara</span>
                    </button>
                    <button
                      type="button"
                      disabled={!cameraActive}
                      onClick={handleCaptureFrame}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4" />
                      <span>Capturar Factura</span>
                    </button>
                  </div>
                </div>
              )}

              {selectedFile && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {previewUrl && selectedFile.type.startsWith('image/') ? (
                        <img
                          src={previewUrl}
                          alt="Vista previa de factura"
                          className="h-20 w-20 shrink-0 rounded-xl border border-slate-300 object-cover dark:border-slate-700"
                        />
                      ) : selectedFile.name.toLowerCase().endsWith('.xml') ? (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600">
                          <FileCode2 className="h-8 w-8" />
                        </div>
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-amber-600/15 text-amber-600">
                          <FileText className="h-8 w-8" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {selectedFile.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {(selectedFile.size / 1024).toFixed(1)} KB ·{' '}
                          {selectedFile.name.toLowerCase().endsWith('.xml')
                            ? 'CFDI XML'
                            : selectedFile.name.toLowerCase().endsWith('.pdf')
                            ? 'Documento PDF'
                            : 'Imagen'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => applySelectedFile(null)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Cambiar</span>
                    </button>
                  </div>

                  {/* Document type + optional quick metadata for manual attachment */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Tipo de documento
                      </label>
                      <select
                        value={docTipo}
                        onChange={(e) => setDocTipo(e.target.value as 'factura' | 'cotizacion')}
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="factura">Factura</option>
                        <option value="cotizacion">Cotización</option>
                      </select>
                    </div>
                    {captureTab === 'manual_pdf' && (
                      <>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Proveedor (opcional)
                          </label>
                          <select
                            value={manualProveedor}
                            onChange={(e) => setManualProveedor(e.target.value)}
                            className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="">Elegir después en Compras</option>
                            {suppliers.map((s) => (
                              <option key={s.nombre} value={s.nombre}>
                                {s.nombre}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Folio / Referencia (opcional)
                          </label>
                          <input
                            type="text"
                            value={manualFolio}
                            onChange={(e) => setManualFolio(e.target.value)}
                            placeholder="Ej. COT-405 / F-123"
                            className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Inline PDF Preview before confirming manual upload */}
                  {previewUrl && (selectedFile.type === 'application/pdf' || selectedFile.name.toLowerCase().endsWith('.pdf')) && (
                    <div className="overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                      <iframe
                        src={previewUrl}
                        title="Vista previa PDF"
                        className="h-56 w-full"
                      />
                    </div>
                  )}

                  {captureTab !== 'manual_pdf' && !selectedFile.name.toLowerCase().endsWith('.xml') && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Indicación opcional para mejorar lectura
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Ej. Los precios ya incluyen IVA, ignorar flete, código en columna 1..."
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {captureTab === 'manual_pdf' ? (
                      <>
                        <button
                          type="button"
                          disabled={uploadingManual}
                          onClick={() => void handleAttachManual()}
                          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 sm:col-span-2"
                        >
                          {uploadingManual ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Subiendo documento...</span>
                            </>
                          ) : (
                            <>
                              <FileText className="h-4 w-4" />
                              <span>
                                Adjuntar {docTipo === 'cotizacion' ? 'Cotización' : 'Factura'} y Capturar Manualmente en Compras
                              </span>
                            </>
                          )}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={scanning || uploadingManual}
                          onClick={() => void handleScan()}
                          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          {scanning ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Analizando factura...</span>
                            </>
                          ) : (
                            <>
                              <ScanLine className="h-4 w-4" />
                              <span>Analizar y Detectar Productos</span>
                            </>
                          )}
                        </button>
                        {onAttachManualDocument && (
                          <button
                            type="button"
                            disabled={scanning || uploadingManual}
                            onClick={() => void handleAttachManual()}
                            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 text-xs font-bold text-amber-800 hover:bg-amber-500/20 disabled:opacity-60 dark:text-amber-300"
                          >
                            {uploadingManual ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                <span>Subiendo...</span>
                              </>
                            ) : (
                              <>
                                <Upload className="h-4 w-4" />
                                <span>Adjuntar para Captura Manual</span>
                              </>
                            )}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {scanError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{scanError}</span>
                </div>
              )}
            </div>
          )}

          {step === 'review' && scanMeta && (
            <div className="space-y-4">
              {/* Summary banner */}
              <div className="rounded-2xl border border-blue-500/30 bg-blue-50/70 p-4 dark:bg-blue-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      {scanMeta.source === 'xml_cfdi' ? 'CFDI XML EXACTO' : 'ESCÁNER VISUAL IA'}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {scanMeta.summary}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep('capture')}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-500/40 bg-white px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:bg-slate-900 dark:text-blue-300"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Escanear otra</span>
                  </button>
                </div>

                {scanMeta.warnings.length > 0 && (
                  <ul className="mt-2.5 space-y-1 text-xs text-amber-800 dark:text-amber-300">
                    {scanMeta.warnings.map((w, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Invoice Header Fields */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-950">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Proveedor en catálogo
                  </label>
                  <select
                    value={invProveedor}
                    onChange={(e) => setInvProveedor(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="">
                      {invRawProveedor ? `General (Factura: ${invRawProveedor})` : 'Proveedor General'}
                    </option>
                    {suppliers.map((s) => (
                      <option key={s.nombre} value={s.nombre}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Folio Factura / Nota
                  </label>
                  <input
                    type="text"
                    value={invFolio}
                    onChange={(e) => setInvFolio(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Fecha Factura
                  </label>
                  <input
                    type="date"
                    value={invFecha}
                    onChange={(e) => setInvFecha(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Método de Pago
                  </label>
                  <select
                    value={invMetodoPago}
                    onChange={(e) => setInvMetodoPago(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="Efectivo">Efectivo</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Tarjeta">Tarjeta</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Crédito">Crédito</option>
                  </select>
                </div>
              </div>

              {/* Status Counters */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {linkedCount} vinculado(s)
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-blue-500/15 px-2.5 py-1 font-bold text-blue-700 dark:text-blue-300">
                    <Plus className="h-3.5 w-3.5" />
                    {newCount} nuevo(s)
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold ${
                      unlinkedCount > 0
                        ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {unlinkedCount} sin vincular
                  </span>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={appendMode}
                    onChange={(e) => setAppendMode(e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  <span>Agregar a partidas existentes (sin reemplazar)</span>
                </label>
              </div>

              {/* Scanned Line Items */}
              <div className="space-y-3">
                {rows.map((row) => {
                  const linkedProd = row.linkedProductCode
                    ? inventoryByCode.get(row.linkedProductCode) || null
                    : null;
                  const provConflict = getProvCodeConflict(row);
                  const newCodeConflict = getNewCodeConflict(row);
                  const netUnit = row.costo_unitario * (1 - row.descuento_pct / 100);
                  const lineTotal = netUnit * row.cantidad;
                  const isSearching = linkingRowId === row.id;

                  return (
                    <div
                      key={row.id}
                      className={`rounded-2xl border p-3.5 transition-colors ${
                        !row.include
                          ? 'border-slate-200 bg-slate-50/50 opacity-55 dark:border-slate-800 dark:bg-slate-950/40'
                          : row.linkMode === 'unlinked'
                          ? 'border-red-500/40 bg-red-500/5'
                          : row.linkMode === 'new_product'
                          ? 'border-blue-500/40 bg-blue-500/5'
                          : 'border-emerald-500/35 bg-emerald-500/5'
                      }`}
                    >
                      {/* Row Top: Checkbox + Link Status + Actions */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={row.include}
                            onChange={(e) => updateRow(row.id, { include: e.target.checked })}
                            className="mt-1 h-4 w-4 shrink-0 accent-blue-600"
                          />
                          <div className="min-w-0 flex-1">
                            <input
                              type="text"
                              value={row.descripcion}
                              onChange={(e) => updateRow(row.id, { descripcion: e.target.value })}
                              className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:text-white dark:focus:bg-slate-900"
                            />
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {row.linkMode === 'linked' && linkedProd ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                  <Check className="h-3 w-3" />
                                  Vinculado: {linkedProd.codigo} — {linkedProd.descripcion}
                                  {row.matchType === 'manual' ? ' (Manual)' : row.matchType === 'exact_code' ? ' (Código exacto)' : ' (Sugerido)'}
                                </span>
                              ) : row.linkMode === 'new_product' ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-blue-600/15 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                                  <Plus className="h-3 w-3" />
                                  Se creará producto nuevo al guardar la compra
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md bg-red-600/15 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-300">
                                  <AlertTriangle className="h-3 w-3" />
                                  Producto no identificado — vincúlalo o créalo como nuevo
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                            ${lineTotal.toFixed(2)}
                          </span>
                          <button
                            type="button"
                            title="Quitar fila"
                            onClick={() => setRows((prev) => prev.filter((x) => x.id !== row.id))}
                            className="rounded-lg p-1.5 text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Editable Numeric Fields */}
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-6">
                        <div className="col-span-2 sm:col-span-1">
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Cód. Proveedor
                          </label>
                          <input
                            type="text"
                            value={row.codigo_proveedor}
                            onChange={(e) => updateRow(row.id, { codigo_proveedor: e.target.value })}
                            placeholder="Opcional"
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Cantidad
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0.001}
                            value={row.cantidad}
                            onChange={(e) =>
                              updateRow(row.id, { cantidad: Math.max(0.001, Number(e.target.value) || 0) })
                            }
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Unidad
                          </label>
                          <input
                            type="text"
                            value={row.unidad}
                            onChange={(e) => updateRow(row.id, { unidad: e.target.value.toUpperCase() })}
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Costo Unit. ($)
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            value={row.costo_unitario}
                            onChange={(e) =>
                              updateRow(row.id, { costo_unitario: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Desc. (%)
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            max={99}
                            value={row.descuento_pct}
                            onChange={(e) =>
                              updateRow(row.id, {
                                descuento_pct: Math.max(0, Math.min(99, Number(e.target.value) || 0)),
                              })
                            }
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            IVA (%)
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            value={row.impuestos_pct}
                            onChange={(e) =>
                              updateRow(row.id, { impuestos_pct: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>

                      {/* New product internal code input */}
                      {row.linkMode === 'new_product' && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-blue-500/30 bg-white/80 p-2.5 dark:bg-slate-900/70">
                          <label className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                            Código interno para el producto nuevo:
                          </label>
                          <input
                            type="text"
                            value={row.newProductCode}
                            onChange={(e) => updateRow(row.id, { newProductCode: e.target.value })}
                            className="h-8 w-44 rounded-lg border border-blue-400 bg-white px-2 font-mono text-xs uppercase dark:bg-slate-950"
                          />
                          {newCodeConflict && (
                            <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                              Ya existe en {newCodeConflict.descripcion}
                            </span>
                          )}
                        </div>
                      )}

                      {provConflict && (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            El código de proveedor &quot;{row.codigo_proveedor}&quot; ya pertenece a{' '}
                            {provConflict.codigo} - {provConflict.descripcion}.
                          </span>
                        </div>
                      )}

                      {/* Link / New Product / Suggestions Controls */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (isSearching) {
                              setLinkingRowId(null);
                            } else {
                              setLinkingRowId(row.id);
                              setLinkSearch('');
                            }
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Link2 className="h-3.5 w-3.5 text-blue-600" />
                          <span>
                            {row.linkMode === 'linked' ? 'Cambiar producto vinculado' : 'Vincular manualmente'}
                          </span>
                        </button>

                        {row.linkMode !== 'new_product' && (
                          <button
                            type="button"
                            onClick={() => {
                              updateRow(row.id, {
                                linkMode: 'new_product',
                                linkedProductCode: null,
                                matchType: 'unmatched',
                              });
                              if (isSearching) setLinkingRowId(null);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/10 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-600/20 dark:text-blue-300"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Crear como nuevo</span>
                          </button>
                        )}

                        {row.linkMode !== 'linked' && row.suggestedMatches.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-semibold text-slate-500">Sugerencias:</span>
                            {row.suggestedMatches.map((sug) => (
                              <button
                                key={sug.codigo}
                                type="button"
                                onClick={() => {
                                  updateRow(row.id, {
                                    linkMode: 'linked',
                                    linkedProductCode: sug.codigo,
                                    matchType: 'manual',
                                  });
                                  setLinkingRowId(null);
                                }}
                                className="rounded-lg border border-amber-400/60 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
                              >
                                {sug.codigo}: {sug.descripcion.slice(0, 28)} ({Math.round(sug.score * 100)}%)
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Inline Manual Catalog Linker */}
                      {isSearching && (
                        <div className="mt-3 space-y-2 rounded-xl border border-blue-500/40 bg-white p-3 dark:bg-slate-900">
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              autoFocus
                              value={linkSearch}
                              onChange={(e) => setLinkSearch(e.target.value)}
                              placeholder="Busca en tu inventario por código, código de proveedor o nombre..."
                              className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                            />
                          </div>
                          <div className="max-h-48 space-y-1 overflow-y-auto">
                            {linkSearchMatches.length === 0 ? (
                              <p className="py-4 text-center text-xs text-slate-500">
                                Sin coincidencias. Puedes usar &quot;Crear como nuevo&quot;.
                              </p>
                            ) : (
                              linkSearchMatches.map((prod) => (
                                <button
                                  key={prod.codigo}
                                  type="button"
                                  onClick={() => {
                                    updateRow(row.id, {
                                      linkMode: 'linked',
                                      linkedProductCode: prod.codigo,
                                      matchType: 'manual',
                                    });
                                    setLinkingRowId(null);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:border-blue-500 hover:bg-blue-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-blue-950/30"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate font-semibold text-slate-900 dark:text-white">
                                      {prod.descripcion}
                                    </div>
                                    <div className="font-mono text-[10px] text-slate-500">
                                      {prod.codigo} · Stock: {prod.stock} {prod.unidad || 'PZA'}
                                    </div>
                                  </div>
                                  <span className="shrink-0 rounded-md bg-blue-600 px-2 py-1 text-[10px] font-bold text-white">
                                    Vincular
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 'review' && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-xs">
              <span className="text-slate-500">Subtotal seleccionado: </span>
              <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                ${estimatedSubtotal.toFixed(2)}
              </span>
              <span className="ml-2 text-slate-500">IVA est.: </span>
              <span className="font-mono font-bold text-slate-700 tabular-nums dark:text-slate-200">
                ${estimatedIva.toFixed(2)}
              </span>
              {scanMeta && scanMeta.total > 0 && (
                <span className="ml-2 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                  (Total factura: ${scanMeta.total.toFixed(2)})
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={includedRows.length === 0}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Agregar {includedRows.length} partida(s) a Compras</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
