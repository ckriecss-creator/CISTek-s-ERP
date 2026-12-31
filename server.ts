import dotenv from 'dotenv';
import 'dotenv/config';
import crypto from 'crypto';
import dgram from 'dgram';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BASE_DIR,
  DATA_DIR,
  bootstrapDataDirs,
  loadCompanies,
  saveCompanies,
  loadCompanyUsers,
  findUserByIdentifier,
  saveUser,
  deleteUserFile,
  getCompanyFile,
  getCompanyDir,
  getCompanyUploadsDir,
  getDirSizeBytes,
  loadJson,
  saveJson,
  appendAudit,
  validateStorageQuota,
  resolveInside,
  sanitizeIdentifier,
  loadKeys,
  saveKeys,
  loadHelpdesk,
  saveHelpdesk,
  formatDate10,
  formatTime12h,
  formatDateTime12h,
  runMaintenanceCleanup,
} from './server/storage.ts';
import {
  hashPassword,
  verifyPassword,
  verifyConstantTimeText,
  signToken,
  verifyToken,
  extractBearerToken,
  requireCompanyAuth,
  requireUserAuth,
  requireAdmin,
  requireMasterCreator,
  requireCkriecsSuperAdmin,
  isMasterBootstrapped,
  ensureMasterCompanyRecord,
  sanitizeUserPublic,
  getCreatorEmails,
  isCreatorEmail,
} from './server/auth.ts';
import type { AuthedRequest } from './server/auth.ts';
import {
  MAX_RELEASE_BYTES,
  RELEASES_DIR,
  RELEASES_TMP_DIR,
  WEB_RELEASES_DIR,
  cleanupTempUploads,
  compareVersions,
  computeFileSha256,
  ensureReleaseDirs,
  extractWebBundleToDir,
  getActiveWebDistDir,
  getAppPackageVersion,
  loadReleasesManifest,
  normalizeVersion,
  saveReleasesManifest,
  scanReleasePackage,
  toPublicRelease,
  versionToCode,
} from './server/updater.ts';
import type {
  ReleasePlatform,
  ReleaseVariant,
  SystemReleaseRecord,
} from './server/updater.ts';
import {
  CYBER_CONFIG_FILE,
  CYBER_SESSIONS_FILE,
  CYBER_STATIONS_FILE,
  buildPublicCyberState,
  computeStationPrice,
  generateStandaloneHtmlBlocker,
  generateStationToken,
  generateWindowsBlockerBat,
  getStationElapsedSeconds,
  getStationRemainingSeconds,
  hashOfflineAdminCredential,
  loadCyberConfig,
  loadCyberSessions,
  loadCyberStations,
  saveCyberConfig,
  saveCyberSessions,
  saveCyberStations,
  syncExpiredStations,
} from './server/cyber.ts';
import type {
  AccountLedgerEntry,
  AccountingExpense,
  AlertItem,
  BreakStatus,
  CalendarEvent,
  CashMovement,
  ChatAiActionSummary,
  ChatMessage,
  ChatReplyRef,
  ClientItem,
  ColorThemeId,
  CompanyRecord,
  CustomAlertButton,
  DashboardLayoutId,
  CyberConfig,
  CyberRatePackage,
  CyberSessionRecord,
  CyberStation,
  DayMenu,
  FiscalData,
  GlobalUiConfig,
  GymMembership,
  GymPromotion,
  GymRoutine,
  GymRoutineVisualSpec,
  GymVisitRecord,
  HelpdeskTicket,
  CfdiRequestRecord,
  DeliveryRouteLine,
  DeliveryRouteRecord,
  DigitalDispatchLog,
  PosDashboardLayoutId,
  PosOrderRecord,
  PosSettingsConfig,
  ProductItem,
  PurchaseRecord,
  QuoteRecord,
  RentActivityMode,
  RestaurantItemCategory,
  RestaurantMenuItem,
  RestaurantOrder,
  RestaurantTable,
  ProductHistoryAction,
  ProductHistoryChange,
  ProductHistoryEntry,
  SaleRecord,
  ScaleConfig,
  SeasonalThemeId,
  AuditActionType,
  AuditEntry,
  AuditFieldChange,
  AuditModuleId,
  ModulePermissions,
  SessionLogEntry,
  SessionLogKind,
  StorageFolder,
  StorageQuotaPricing,
  StorageQuotaRequestRecord,
  SupplierItem,
  SystemConfig,
  UserRecord,
  UserRole,
} from './server/types.ts';
import {
  analyzeExistingInventoryWithAi,
  analyzeProductsDocumentWithAi,
} from './server/productAiImporter.ts';
import {
  parseCfdiXmlInvoice,
  scanInvoiceWithAi,
} from './server/invoiceScanner.ts';

const GLOBAL_UI_FILE = path.resolve(DATA_DIR, 'global_ui_config.json');
const VALID_DASHBOARD_LAYOUTS = new Set<DashboardLayoutId>([
  'clasico',
  'ejecutivo',
  'comando',
  'operativo',
  'analitico',
  'compacto',
  'tarjetas',
]);
const VALID_COLOR_THEMES = new Set<ColorThemeId>([
  'corporativo',
  'esmeralda',
  'oceano',
  'amatista',
  'ambar',
  'rubi',
  'grafito',
  'coral',
  'indigo',
  'menta',
]);
const VALID_SEASONAL_MODES = new Set<'auto' | 'none' | SeasonalThemeId>([
  'auto',
  'none',
  'patrias',
  'muertos',
  'revolucion',
  'navidad',
  'anio_nuevo',
  'reyes',
  'amor',
  'primavera',
  'nino',
  'madres',
]);

function loadGlobalUiConfig(): GlobalUiConfig {
  const raw = loadJson<Partial<GlobalUiConfig>>(GLOBAL_UI_FILE, {});
  const dashboardLayout = VALID_DASHBOARD_LAYOUTS.has(raw.dashboardLayout as DashboardLayoutId)
    ? (raw.dashboardLayout as DashboardLayoutId)
    : 'clasico';
  const globalColorTheme =
    raw.globalColorTheme && VALID_COLOR_THEMES.has(raw.globalColorTheme as ColorThemeId)
      ? (raw.globalColorTheme as ColorThemeId)
      : '';
  const seasonalMode = VALID_SEASONAL_MODES.has(raw.seasonalMode as 'auto' | 'none' | SeasonalThemeId)
    ? (raw.seasonalMode as 'auto' | 'none' | SeasonalThemeId)
    : 'auto';
  return {
    dashboardLayout,
    globalColorTheme,
    forceGlobalColorTheme: Boolean(raw.forceGlobalColorTheme && globalColorTheme),
    seasonalMode,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

function saveGlobalUiConfig(cfg: GlobalUiConfig): void {
  saveJson(GLOBAL_UI_FILE, cfg);
}
import { analyzeChatMessageForPlan } from './server/chatPlanner.ts';

const userDataEnvPath = path.join(DATA_DIR, '.env');
if (fs.existsSync(userDataEnvPath)) {
  dotenv.config({ path: userDataEnvPath, override: false });
}

function getServerGemini(): GoogleGenAI | null {
  let apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!apiKey) {
    // Re-check local .env files dynamically (helpful for self-hosted Windows/PC servers)
    for (const candidate of [userDataEnvPath, path.join(BASE_DIR, '.env')]) {
      if (fs.existsSync(candidate)) {
        dotenv.config({ path: candidate, override: false });
      }
    }
    apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  }
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd.split(',')[0] : '';
  return (raw || req.socket?.remoteAddress || '').replace(/^::ffff:/, '').trim().slice(0, 64);
}

function canUserViewSessionAudit(user: UserRecord | null | undefined, roleFallback?: UserRole): boolean {
  const r = user?.role || roleFallback;
  if (r === 'admin' || r === 'creador') return true;
  return Boolean(user?.modulos?.contabilidad || user?.modulos?.auditoria_sesiones);
}

function appendSessionLog(
  companyId: string,
  entry: {
    usuario: string;
    role: UserRole;
    tipo: SessionLogKind;
    metodo_o_motivo: string;
    minutos?: number;
    autorizado_por?: string;
    ip?: string;
    skipAudit?: boolean;
  }
): SessionLogEntry[] {
  const now = new Date();
  const rec: SessionLogEntry = {
    id: `ses_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    usuario: entry.usuario,
    role: entry.role,
    tipo: entry.tipo,
    metodo_o_motivo: entry.metodo_o_motivo,
    minutos: entry.minutos,
    autorizado_por: entry.autorizado_por,
    ip: entry.ip,
    fecha: formatDate10(now),
    fecha_hora: formatDateTime12h(now),
    ts: now.getTime(),
  };
  const logPath = getCompanyFile(companyId, 'logs/sesiones_salidas.json');
  const list = loadJson<SessionLogEntry[]>(logPath, []);
  list.push(rec);
  const trimmed = list.length > 5000 ? list.slice(-5000) : list;
  saveJson(logPath, trimmed);
  broadcastToCompany(companyId, 'actualizar_sesiones_log', trimmed);

  if (!entry.skipAudit) {
    const labelMap: Record<SessionLogKind, string> = {
      inicio_sesion: 'Inicio de Sesión',
      cierre_sesion: 'Cierre de Sesión',
      fin_turno: 'Fin de Turno',
      pausa_turno: 'Pausa de Turno',
      break_salida: 'Salida / Break',
      break_regreso: 'Regreso de Break',
      permiso_salida: 'Permiso / Otro Motivo',
      salir_empresa: 'Salida de Empresa',
    };
    const parts = [entry.metodo_o_motivo];
    if (entry.autorizado_por) parts.push(`Autorizó: ${entry.autorizado_por}`);
    if (entry.ip) parts.push(`IP: ${entry.ip}`);
    const audit = appendAudit(
      companyId,
      entry.usuario,
      labelMap[entry.tipo],
      parts.filter(Boolean).join(' · '),
      {
        usuario_role: entry.role,
        modulo: 'sesiones',
        tipo: 'sesion',
        entidad: entry.usuario,
        ip: entry.ip,
      }
    );
    broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  }
  return trimmed;
}

function recordAudit(
  companyId: string,
  req: AuthedRequest | null,
  usuario: string,
  accion: string,
  detalle: string,
  opts: {
    modulo: AuditModuleId;
    tipo: AuditActionType;
    entidad?: string;
    cambios?: AuditFieldChange[];
    role?: string;
  }
) {
  const ip = req ? getClientIp(req) : undefined;
  const role = opts.role || req?.auth?.role;
  const audit = appendAudit(companyId, usuario, accion, detalle, {
    usuario_role: role,
    modulo: opts.modulo,
    tipo: opts.tipo,
    entidad: opts.entidad,
    cambios: opts.cambios,
    ip,
  });
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  return audit;
}

function fmtAuditScalar(v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (Array.isArray(v)) {
    const out = v.map((item) => (typeof item === 'object' && item !== null ? JSON.stringify(item) : String(item))).filter(Boolean);
    return out.length > 0 ? out.join(', ') : '—';
  }
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function diffGenericFields(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  fields: Array<{ key: string; label: string; money?: boolean }>
): AuditFieldChange[] {
  const changes: AuditFieldChange[] = [];
  for (const f of fields) {
    const before = f.money
      ? `$${Number(prev[f.key] ?? 0).toFixed(2)}`
      : fmtAuditScalar(prev[f.key]);
    const after = f.money
      ? `$${Number(next[f.key] ?? 0).toFixed(2)}`
      : fmtAuditScalar(next[f.key]);
    if (before !== after) {
      changes.push({ campo: f.label, antes: before, despues: after });
    }
  }
  return changes;
}

function listEnabledModulos(modulos?: Partial<ModulePermissions>): string[] {
  if (!modulos) return [];
  const labels: Array<[keyof ModulePermissions, string]> = [
    ['archivos', 'Archivos'],
    ['punto_venta', 'POS'],
    ['ventas', 'Ventas'],
    ['inventario_compras', 'Inventario/Compras'],
    ['repartidor', 'Repartidor'],
    ['restaurante', 'Restaurante'],
    ['restaurante_meseros', 'Meseros'],
    ['restaurante_cocina', 'Cocina'],
    ['restaurante_caja', 'Caja Rest.'],
    ['gimnasio', 'Gimnasio'],
    ['gimnasio_coach', 'Gym Coach'],
    ['gimnasio_cliente', 'Gym Socio'],
    ['contabilidad', 'Contabilidad'],
    ['auditoria_sesiones', 'Auditoría Sesiones'],
    ['configuracion', 'Admin/Config'],
  ];
  const out = labels.filter(([k]) => Boolean(modulos[k])).map(([, label]) => label);
  if (modulos.extra_modulos) {
    for (const [k, v] of Object.entries(modulos.extra_modulos)) {
      if (v) out.push(`Área:${k}`);
    }
  }
  return out;
}

const POS_PRODUCT_HISTORY_FILE = 'logs/pos_productos_historial.json';

function fmtHistVal(v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (Array.isArray(v)) {
    return v
      .map((item) => {
        if (item === null || item === undefined) return '';
        if (typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          if ('prov' in obj) {
            return `${String(obj.prov || '')}: $${Number(obj.costo_sin_impuesto || 0).toFixed(2)}`;
          }
          return JSON.stringify(obj);
        }
        return String(item);
      })
      .filter(Boolean)
      .join(', ');
  }
  return String(v);
}

function diffProductFields(prev: ProductItem, next: ProductItem): ProductHistoryChange[] {
  const fields: Array<{ key: keyof ProductItem; label: string; isMoney?: boolean }> = [
    { key: 'codigo', label: 'Código' },
    { key: 'descripcion', label: 'Descripción' },
    { key: 'caracteristicas', label: 'Características' },
    { key: 'departamento', label: 'Departamento' },
    { key: 'categoria', label: 'Categoría' },
    { key: 'unidad', label: 'Unidad' },
    { key: 'control_inventario', label: 'Control Inventario' },
    { key: 'impuestos', label: 'IVA %' },
    { key: 'costo_neto', label: 'Costo Neto', isMoney: true },
    { key: 'precio_1', label: 'Precio 1', isMoney: true },
    { key: 'precios_con_impuesto', label: 'Precios c/IVA' },
    { key: 'precios', label: 'Precios s/IVA' },
    { key: 'utilidades', label: 'Utilidades %' },
    { key: 'stock', label: 'Stock' },
    { key: 'codigos', label: 'Códigos Alt.' },
    { key: 'fotos', label: 'Fotos' },
    { key: 'proveedores_costos', label: 'Proveedores/Costos' },
  ];
  const changes: ProductHistoryChange[] = [];
  for (const f of fields) {
    const a = f.isMoney ? `$${Number(prev[f.key] ?? 0).toFixed(2)}` : fmtHistVal(prev[f.key]);
    const b = f.isMoney ? `$${Number(next[f.key] ?? 0).toFixed(2)}` : fmtHistVal(next[f.key]);
    if (a !== b) {
      changes.push({ campo: f.label, antes: a, despues: b });
    }
  }
  return changes;
}

function appendPosProductHistory(
  companyId: string,
  entry: {
    accion: ProductHistoryAction;
    producto_codigo: string;
    producto_descripcion: string;
    usuario: string;
    usuario_id?: string;
    usuario_role?: string;
    origen: string;
    resumen: string;
    cambios?: ProductHistoryChange[];
  }
): ProductHistoryEntry[] {
  const now = new Date();
  const rec: ProductHistoryEntry = {
    id: `ph_${now.getTime()}_${crypto.randomBytes(3).toString('hex')}`,
    fecha: formatDate10(now),
    fecha_hora: formatDateTime12h(now),
    ts: now.getTime(),
    ...entry,
  };
  const logPath = getCompanyFile(companyId, POS_PRODUCT_HISTORY_FILE);
  const list = loadJson<ProductHistoryEntry[]>(logPath, []);
  list.unshift(rec);
  const trimmed = list.length > 5000 ? list.slice(0, 5000) : list;
  saveJson(logPath, trimmed);
  broadcastToCompany(companyId, 'actualizar_pos_productos_historial', { id: rec.id, ts: rec.ts });
  return trimmed;
}

function getFirebaseWebApiKey(): string {
  const envKey = (process.env.FIREBASE_WEB_API_KEY || '').trim();
  if (envKey) return envKey;
  const candidates = [
    path.join(DATA_DIR, 'firebase-applet-config.json'),
    path.join(BASE_DIR, 'firebase-applet-config.json'),
    path.join(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
        const key = (cfg.apiKey || '').trim();
        if (key) return key;
      }
    } catch {
      // Ignore read error
    }
  }
  return '';
}

async function verifyGoogleTokenOnServer(
  token: string
): Promise<{ email: string; name: string } | null> {
  const clean = token.trim();
  if (!clean) return null;

  try {
    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${clean}` },
    });
    if (userInfoRes.ok) {
      const profile = (await userInfoRes.json()) as {
        email?: string;
        email_verified?: boolean;
        name?: string;
      };
      const email = (profile.email || '').trim().toLowerCase();
      if (email && profile.email_verified !== false) {
        return { email, name: (profile.name || '').trim() };
      }
    }
  } catch {
    // Fallback to Firebase ID token verification
  }

  const fbApiKey = getFirebaseWebApiKey();
  if (fbApiKey && clean.includes('.')) {
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: clean }),
        }
      );
      if (lookupRes.ok) {
        const payload = (await lookupRes.json()) as {
          users?: { email?: string; emailVerified?: boolean; displayName?: string }[];
        };
        const fbUser = payload.users?.[0];
        const email = (fbUser?.email || '').trim().toLowerCase();
        if (email && fbUser?.emailVerified !== false) {
          return { email, name: (fbUser?.displayName || '').trim() };
        }
      }
    } catch {
      // Ignore lookup error
    }
  }

  return null;
}

function addMonthsAndYears(startDate: string, months: number, years: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
    ? new Date(`${startDate}T12:00:00`)
    : new Date();
  if (Number.isNaN(base.getTime())) return formatDate10(new Date());
  const d = new Date(base);
  const totalMonths = Math.max(0, Math.round(months || 0)) + Math.max(0, Math.round(years || 0)) * 12;
  if (totalMonths > 0) {
    d.setMonth(d.getMonth() + totalMonths);
  }
  return formatDate10(d);
}

function buildRentaAndModules(
  rawActividad: string | undefined,
  rawActividades: string[] | undefined,
  trialEndStr: string
): {
  renta: NonNullable<CompanyRecord['renta']>;
  modulos: CompanyRecord['modulos'];
  planLabel: string;
} {
  const acts = new Set<string>(
    Array.isArray(rawActividades) ? rawActividades.map((a) => String(a).toLowerCase()) : []
  );
  if (acts.size === 0) {
    if (rawActividad === 'ambas') {
      acts.add('tienda');
      acts.add('restaurante');
    } else if (rawActividad === 'restaurante') {
      acts.add('restaurante');
    } else if (rawActividad === 'gimnasio') {
      acts.add('gimnasio');
    } else {
      acts.add('tienda');
    }
  }

  const tiendaActiva = acts.has('tienda');
  const restActiva = acts.has('restaurante');
  const gymActiva = acts.has('gimnasio');
  if (!tiendaActiva && !restActiva && !gymActiva) {
    acts.add('tienda');
  }

  const finalTienda = acts.has('tienda');
  const finalRest = acts.has('restaurante');
  const finalGym = acts.has('gimnasio');

  let modo: RentActivityMode = 'tienda';
  if (finalTienda && finalRest && !finalGym) modo = 'ambas';
  else if (!finalTienda && finalRest && !finalGym) modo = 'restaurante';
  else if (!finalTienda && !finalRest && finalGym) modo = 'gimnasio';
  else if (finalTienda && !finalRest && !finalGym) modo = 'tienda';
  else modo = 'personalizada';

  const parts: string[] = [];
  if (finalTienda) parts.push('Tienda POS');
  if (finalRest) parts.push('Restaurante');
  if (finalGym) parts.push('Gimnasio');

  return {
    planLabel: `Prueba 30 Días (${parts.join(' + ')})`,
    renta: {
      modo,
      tienda: {
        activa: finalTienda,
        monto: finalTienda ? 499 : 0,
        pagado: finalTienda,
        vencimiento: trialEndStr,
      },
      restaurante: {
        activa: finalRest,
        monto: finalRest ? 499 : 0,
        pagado: finalRest,
        vencimiento: trialEndStr,
      },
      gimnasio: {
        activa: finalGym,
        monto: finalGym ? 499 : 0,
        pagado: finalGym,
        vencimiento: trialEndStr,
      },
    },
    modulos: {
      archivos: true,
      punto_venta: finalTienda,
      restaurante: finalRest,
      gimnasio: finalGym,
      contabilidad: true,
      configuracion: true,
      ventas: finalTienda,
      inventario_compras: finalTienda,
      restaurante_meseros: finalRest,
      restaurante_cocina: finalRest,
      restaurante_caja: finalRest,
      gimnasio_coach: finalGym,
      gimnasio_cliente: false,
    },
  };
}

bootstrapDataDirs();
cleanupTempUploads();
ensureMasterCompanyRecord();

const CREATOR_MODULES = {
  archivos: true,
  punto_venta: true,
  restaurante: true,
  gimnasio: true,
  contabilidad: true,
  configuracion: true,
  ventas: true,
  inventario_compras: true,
  restaurante_meseros: true,
  restaurante_cocina: true,
  restaurante_caja: true,
  gimnasio_coach: true,
  gimnasio_cliente: false,
};

const defaultCreatorEmail = (process.env.MASTER_ADMIN_EMAIL || 'ckriecss@gmail.com').trim().toLowerCase();

function getEnvMasterPasswords(): string[] {
  const list: string[] = [];
  const single = process.env.MASTER_ADMIN_PASSWORD?.trim();
  if (single) list.push(single);
  const multi = process.env.MASTER_ADMIN_PASSWORDS?.trim();
  if (multi) {
    for (const part of multi.split(',')) {
      const clean = part.trim();
      if (clean && !list.includes(clean)) list.push(clean);
    }
  }
  return list;
}

function verifyEnvMasterPassword(candidate: string): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  const list = getEnvMasterPasswords();
  if (list.length === 0) return false;
  for (const expected of list) {
    if (verifyConstantTimeText(clean, expected)) return true;
  }
  if (list.length >= 2) {
    const [a, b] = list;
    if (verifyConstantTimeText(clean, `${a}${b}`)) return true;
    if (verifyConstantTimeText(clean, `${b}${a}`)) return true;
  }
  return false;
}

function getCreatorProfileDefaults(email: string): { id: string; nombre: string } {
  const clean = email.trim().toLowerCase();
  if (clean === 'ckriecss@gmail.com') {
    return { id: 'creador_general', nombre: 'Cisteks' };
  }
  if (clean === 'ckriecs@gmail.com') {
    return { id: 'creador_ckriecs', nombre: 'Ckriecs' };
  }
  return {
    id: `creador_${sanitizeIdentifier(clean)}`,
    nombre: clean.split('@')[0] || 'Creador',
  };
}

function syncMasterCreatorAccounts(passwordHash: string, forceOverwrite: boolean): UserRecord[] {
  const masterCompany = ensureMasterCompanyRecord(defaultCreatorEmail, passwordHash);
  if (passwordHash && (forceOverwrite || !masterCompany.passwordHash)) {
    const companies = loadCompanies();
    const idx = companies.findIndex((c) => c.id === 'master');
    if (idx >= 0) {
      companies[idx].passwordHash = passwordHash;
      saveCompanies(companies);
    }
  }

  const masterUsers = loadCompanyUsers('master');
  const creatorEmails = getCreatorEmails();
  const synced: UserRecord[] = [];

  for (const email of creatorEmails) {
    const defaults = getCreatorProfileDefaults(email);
    let existing = masterUsers.find(
      (u) => u.role === 'creador' && u.correo?.trim().toLowerCase() === email
    );
    if (!existing && email === defaultCreatorEmail) {
      existing = masterUsers.find((u) => u.id === 'creador_general' && u.role === 'creador');
    }
    if (!existing) {
      existing = masterUsers.find((u) => u.id === defaults.id);
    }

    if (!existing) {
      const created: UserRecord = {
        id: defaults.id,
        nombre: defaults.nombre,
        nombreCompleto: 'Cisteks · Ckriecs · Creador General',
        correo: email,
        passwordHash,
        role: 'creador',
        status: 'activo',
        modulos: { ...CREATOR_MODULES },
        notas: [],
        prefs: { tema: 'dark', layout: 'layout-left', chat_size: 13, formato_hora: '12' },
      };
      saveUser('master', created);
      masterUsers.push(created);
      synced.push(created);
    } else {
      let changed = false;
      if (existing.role !== 'creador') {
        existing.role = 'creador';
        changed = true;
      }
      if (existing.correo?.trim().toLowerCase() !== email) {
        existing.correo = email;
        changed = true;
      }
      if (
        existing.nombre === 'Admin General' ||
        existing.nombre === 'Cistek' ||
        existing.nombre === 'Cistek Principal' ||
        existing.nombre === 'Ckriecs Principal'
      ) {
        existing.nombre = defaults.nombre;
        changed = true;
      }
      if (
        existing.nombreCompleto === 'Ckriecs · Administrador General' ||
        existing.nombreCompleto === 'Cistek · Administrador General'
      ) {
        existing.nombreCompleto = 'Cisteks · Ckriecs · Creador General';
        changed = true;
      }
      if (passwordHash && (forceOverwrite || !existing.passwordHash)) {
        existing.passwordHash = passwordHash;
        changed = true;
      }
      if (!existing.modulos?.gimnasio || !existing.modulos?.gimnasio_coach) {
        existing.modulos = {
          ...CREATOR_MODULES,
          ...existing.modulos,
          gimnasio: true,
          gimnasio_coach: true,
          gimnasio_cliente: false,
        };
        changed = true;
      }
      if (changed) {
        saveUser('master', existing);
      }
      synced.push(existing);
    }
  }

  return synced;
}

const startupEnvPasswords = getEnvMasterPasswords();
const existingMasterUsers = loadCompanyUsers('master');
const existingMasterComp = loadCompanies().find((c) => c.id === 'master');
const existingCreatorWithHash = existingMasterUsers.find(
  (u) => u.role === 'creador' && Boolean(u.passwordHash)
);
const existingHash = existingMasterComp?.passwordHash || existingCreatorWithHash?.passwordHash || '';
if (existingHash) {
  syncMasterCreatorAccounts(existingHash, false);
} else if (startupEnvPasswords.length > 0) {
  syncMasterCreatorAccounts(hashPassword(startupEnvPasswords[0]), false);
} else {
  // Pre-create both creator records (Cisteks & Ckriecs) without any public password bootstrap
  syncMasterCreatorAccounts('', false);
}

const app = express();
app.set('trust proxy', 1);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type,Authorization,Accept,X-Requested-With,ngrok-skip-browser-warning'
  );
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '30mb' }));

app.get('/api/server-info', (_req, res) => {
  const nets = os.networkInterfaces();
  const port = Number(process.env.PORT || 3000);
  const lanUrls: string[] = [];
  const tailscaleUrls: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        const url = `http://${net.address}:${port}`;
        const m = net.address.match(/^(\d{1,3})\.(\d{1,3})\./);
        const isTs =
          Boolean(m && Number(m[1]) === 100 && Number(m[2]) >= 64 && Number(m[2]) <= 127) ||
          /tailscale/i.test(name);
        if (isTs) {
          if (!tailscaleUrls.includes(url)) tailscaleUrls.push(url);
        } else {
          if (!lanUrls.includes(url)) lanUrls.push(url);
        }
      }
    }
  }
  const activeWeb = getActiveWebDistDir();
  res.json({
    ok: true,
    port,
    host: os.hostname(),
    lanUrls,
    tailscaleUrls,
    connectedClients: wss.clients.size,
    version: getAppPackageVersion(),
    activeWebVersion: activeWeb.version,
  });
});

const server = http.createServer(app);
server.requestTimeout = 15 * 60 * 1000;
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  } catch {
    socket.destroy();
  }
});

interface ClientSocket extends WebSocket {
  companyId?: string;
  username?: string;
  isAlive?: boolean;
}

const activeBreaks = new Map<string, Record<string, BreakStatus>>();
const onlineUsers = new Map<string, Set<string>>();

function broadcastToCompany(companyId: string, event: string, payload: unknown): void {
  const msg = JSON.stringify({ event, payload });
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.readyState === WebSocket.OPEN && cs.companyId === companyId) {
      cs.send(msg);
    }
  }
}

function broadcastToUser(companyId: string, username: string, event: string, payload: unknown): void {
  const msg = JSON.stringify({ event, payload });
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.readyState === WebSocket.OPEN && cs.companyId === companyId && cs.username === username) {
      cs.send(msg);
    }
  }
}

function broadcastToAll(event: string, payload: unknown): void {
  const msg = JSON.stringify({ event, payload });
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.readyState === WebSocket.OPEN) {
      cs.send(msg);
    }
  }
}

function emitOnlinePresence(companyId: string): void {
  const set = onlineUsers.get(companyId);
  broadcastToCompany(companyId, 'personal_online', set ? Array.from(set) : []);
}

function sameUser(a?: string | null, b?: string | null): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

function isAlertGeneral(a: AlertItem): boolean {
  return (a.destinatarios || []).some((d) => d.trim().toLowerCase() === 'general');
}

function canUserSeeAlert(a: AlertItem, username?: string | null): boolean {
  if (!username) return false;
  if (isAlertGeneral(a)) return true;
  if (sameUser(a.emisor, username)) return true;
  return (a.destinatarios || []).some((d) => sameUser(d, username));
}

function isCalendarGeneral(ev: CalendarEvent): boolean {
  const list = ev.usuarios_asignados || [];
  if (list.length === 0) return false;
  return list.some((u) => u.trim().toLowerCase() === 'general');
}

function canUserSeeCalendarEvent(ev: CalendarEvent, username?: string | null): boolean {
  if (!username) return false;
  if (isCalendarGeneral(ev)) return true;
  if (sameUser(ev.creado_por, username)) return true;
  return (ev.usuarios_asignados || []).some((u) => sameUser(u, username));
}

function canUserSeeChatMessage(m: ChatMessage, username?: string | null): boolean {
  if (!username) return false;
  if ((m.oculto_para || []).some((u) => sameUser(u, username))) return false;
  if (m.destino === 'GENERAL') return true;
  return sameUser(m.emisor, username) || sameUser(m.destino, username);
}

function canUserSeeAiAction(act: ChatAiActionSummary, username?: string | null): boolean {
  if (!username) return false;
  if (!act.privateOnly) return true;
  if (sameUser(act.createdBy, username)) return true;
  if ((act.targetUsers || []).some((u) => u.trim().toLowerCase() === 'general')) return true;
  return (act.targetUsers || []).some((u) => sameUser(u, username));
}

function filterChatMessageForUser(m: ChatMessage, username?: string | null): ChatMessage {
  if (!m.aiActions || m.aiActions.length === 0) return m;
  const visibleActions = m.aiActions.filter((act) => canUserSeeAiAction(act, username));
  if (visibleActions.length === m.aiActions.length) return m;
  return { ...m, aiActions: visibleActions.length > 0 ? visibleActions : undefined };
}

function broadcastAlertsFiltered(companyId: string, allAlerts: AlertItem[]): void {
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.readyState === WebSocket.OPEN && cs.companyId === companyId && cs.username) {
      const visible = allAlerts.filter((a) => canUserSeeAlert(a, cs.username));
      cs.send(JSON.stringify({ event: 'actualizar_alertas', payload: visible }));
    }
  }
}

function broadcastAlertSoundFiltered(companyId: string, alert: AlertItem): void {
  const msg = JSON.stringify({ event: 'recibir_alerta_sonido', payload: alert });
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (
      cs.readyState === WebSocket.OPEN &&
      cs.companyId === companyId &&
      canUserSeeAlert(alert, cs.username)
    ) {
      cs.send(msg);
    }
  }
}

function broadcastCalendarFiltered(companyId: string, allEvents: CalendarEvent[]): void {
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.readyState === WebSocket.OPEN && cs.companyId === companyId && cs.username) {
      const visible = allEvents.filter((ev) => canUserSeeCalendarEvent(ev, cs.username));
      cs.send(JSON.stringify({ event: 'actualizar_calendario', payload: visible }));
    }
  }
}

function broadcastCalendarAlarmFiltered(companyId: string, ev: CalendarEvent): void {
  const msg = JSON.stringify({ event: 'recibir_alerta_calendario', payload: ev });
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (
      cs.readyState === WebSocket.OPEN &&
      cs.companyId === companyId &&
      canUserSeeCalendarEvent(ev, cs.username)
    ) {
      cs.send(msg);
    }
  }
}

function broadcastChatEventFiltered(
  companyId: string,
  event: 'recibir_mensaje_chat' | 'chat_mensaje_actualizado',
  msg: ChatMessage
): void {
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (
      cs.readyState === WebSocket.OPEN &&
      cs.companyId === companyId &&
      canUserSeeChatMessage(msg, cs.username)
    ) {
      cs.send(JSON.stringify({ event, payload: filterChatMessageForUser(msg, cs.username) }));
    }
  }
}

wss.on('connection', (ws: ClientSocket, req) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    const token = url.searchParams.get('token') || undefined;
    const auth = verifyToken(token);
    if (!auth || auth.type !== 'user' || !auth.username) {
      ws.close(1008, 'No autorizado');
      return;
    }

    ws.companyId = auth.companyId;
    ws.username = auth.username;
    ws.isAlive = true;

    let set = onlineUsers.get(auth.companyId);
    if (!set) {
      set = new Set<string>();
      onlineUsers.set(auth.companyId, set);
    }
    set.add(auth.username);
    emitOnlinePresence(auth.companyId);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        if (!ws.companyId || !ws.username) return;
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        if (text.length > 2048) return;
        const parsed = JSON.parse(text) as { event?: string; destino?: string; typing?: boolean };
        if (parsed.event === 'typing' && parsed.destino) {
          const payload = {
            emisor: ws.username,
            destino: parsed.destino,
            typing: Boolean(parsed.typing),
          };
          if (parsed.destino === 'GENERAL') {
            broadcastToCompany(ws.companyId, 'chat_escribiendo', payload);
          } else {
            broadcastToUser(ws.companyId, parsed.destino, 'chat_escribiendo', payload);
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (!ws.companyId || !ws.username) return;
      // Check if user still has another open tab/device
      let stillConnected = false;
      for (const client of wss.clients) {
        const cs = client as ClientSocket;
        if (cs !== ws && cs.readyState === WebSocket.OPEN && cs.companyId === ws.companyId && cs.username === ws.username) {
          stillConnected = true;
          break;
        }
      }
      if (!stillConnected) {
        onlineUsers.get(ws.companyId)?.delete(ws.username);
        emitOnlinePresence(ws.companyId);
      }
    });
  } catch {
    ws.close(1011, 'Error de conexión');
  }
});

setInterval(() => {
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.isAlive === false) {
      cs.terminate();
      continue;
    }
    cs.isAlive = false;
    cs.ping();
  }
}, 30_000);

const STORAGE_PRICING_FILE = path.resolve(DATA_DIR, 'storage_pricing.json');
const STORAGE_REQUESTS_FILE = path.resolve(DATA_DIR, 'storage_quota_requests.json');

const DEFAULT_STORAGE_PRICING: StorageQuotaPricing = {
  pricePerGbMxn: 49,
  advisorName: 'Asesor Comercial CISTek',
  advisorPhone: '+52 000 000 0000',
  advisorEmail: 'ckriecss@gmail.com',
};

function loadStoragePricing(): StorageQuotaPricing {
  const saved = loadJson<Partial<StorageQuotaPricing>>(STORAGE_PRICING_FILE, {});
  return {
    pricePerGbMxn:
      typeof saved.pricePerGbMxn === 'number' && Number.isFinite(saved.pricePerGbMxn) && saved.pricePerGbMxn >= 0
        ? saved.pricePerGbMxn
        : DEFAULT_STORAGE_PRICING.pricePerGbMxn,
    advisorName: String(saved.advisorName || DEFAULT_STORAGE_PRICING.advisorName).trim(),
    advisorPhone: String(saved.advisorPhone || DEFAULT_STORAGE_PRICING.advisorPhone).trim(),
    advisorEmail: String(saved.advisorEmail || DEFAULT_STORAGE_PRICING.advisorEmail).trim(),
  };
}

function getFolderPrivacyOwner(folder: StorageFolder, allFolders: StorageFolder[]): string | null {
  const byId = new Map(allFolders.map((f) => [f.id, f]));
  let current: StorageFolder | undefined = folder;
  const visited = new Set<string>();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (current.privada) {
      return (current.creado_por || '').trim() || '__private_unowned__';
    }
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return null;
}

function isFolderVisibleToUser(folder: StorageFolder, username: string, allFolders: StorageFolder[]): boolean {
  const owner = getFolderPrivacyOwner(folder, allFolders);
  if (!owner) return true;
  return sameUser(owner, username);
}

function filterVisibleFolders(folders: StorageFolder[], username: string): StorageFolder[] {
  return folders.filter((f) => isFolderVisibleToUser(f, username, folders));
}

function broadcastAlmacenPerUser(companyId: string, folders: StorageFolder[]): void {
  for (const client of wss.clients) {
    const cs = client as ClientSocket;
    if (cs.readyState === WebSocket.OPEN && cs.companyId === companyId && cs.username) {
      cs.send(
        JSON.stringify({
          event: 'actualizar_almacen_global',
          payload: filterVisibleFolders(folders, cs.username),
        })
      );
    }
  }
}

runMaintenanceCleanup(
  (companyId, alerts) => broadcastAlertsFiltered(companyId, alerts),
  (companyId, folders) => broadcastAlmacenPerUser(companyId, folders)
);

// ==========================================
// FILE UPLOAD & SAFE SERVING
// ==========================================
const ALLOWED_UPLOAD_EXT = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.pdf',
  '.xml',
  '.txt',
  '.csv',
  '.xlsx',
  '.docx',
  '.webm',
  '.ogg',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.apk',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.post('/api/upload', requireUserAuth, upload.single('file'), (req: AuthedRequest, res) => {
  const file = req.file;
  const companyId = req.auth!.companyId;
  if (!file) {
    res.status(400).json({ error: 'Archivo faltante' });
    return;
  }

  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_UPLOAD_EXT.has(ext)) {
    res.status(400).json({ error: 'Tipo de archivo no permitido' });
    return;
  }

  if (!validateStorageQuota(companyId, file.size)) {
    res.status(413).json({ error: 'Límite de almacenamiento de la empresa excedido' });
    return;
  }

  const safeBase = sanitizeIdentifier(path.basename(file.originalname, ext));
  const filename = `${Date.now()}_${safeBase}${ext}`;
  const targetDir = getCompanyUploadsDir(companyId);
  const targetPath = resolveInside(targetDir, filename);
  fs.writeFileSync(targetPath, file.buffer);

  res.json({
    filename,
    originalName: file.originalname,
    url: `/api/uploads/${encodeURIComponent(companyId)}/${encodeURIComponent(filename)}`,
    sizeBytes: file.size,
  });
});

app.post('/api/upload-camera', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const { image, codigo, menuItemId } = req.body as {
    image?: string;
    codigo?: string;
    menuItemId?: string;
  };
  if (!image || !image.startsWith('data:image/')) {
    res.status(400).json({ error: 'Imagen base64 inválida' });
    return;
  }
  const commaIdx = image.indexOf(',');
  if (commaIdx === -1) {
    res.status(400).json({ error: 'Formato inválido' });
    return;
  }
  const buffer = Buffer.from(image.slice(commaIdx + 1), 'base64');
  if (buffer.length > 10 * 1024 * 1024) {
    res.status(413).json({ error: 'Imagen demasiado grande' });
    return;
  }
  if (!validateStorageQuota(companyId, buffer.length)) {
    res.status(413).json({ error: 'Límite de almacenamiento excedido' });
    return;
  }

  const safeCode = sanitizeIdentifier(menuItemId || codigo || 'platillo');
  const filename = `${menuItemId ? 'dish' : 'prod'}_${safeCode}_${Date.now()}.jpg`;
  const targetPath = resolveInside(getCompanyUploadsDir(companyId), filename);
  fs.writeFileSync(targetPath, buffer);

  if (menuItemId) {
    const menuPath = getCompanyFile(companyId, 'config/restaurante_menu.json');
    const menuItems = loadJson<RestaurantMenuItem[]>(menuPath, []);
    const dish = menuItems.find((d) => d.id === menuItemId);
    if (dish) {
      dish.fotos = dish.fotos || [];
      dish.fotos.push(filename);
      saveJson(menuPath, menuItems);
      broadcastToCompany(companyId, 'actualizar_menu_restaurante', menuItems);
    }
  } else {
    const invPath = getCompanyFile(companyId, 'config/inventario.json');
    const inv = loadJson<ProductItem[]>(invPath, []);
    for (const p of inv) {
      if (p.codigo === codigo) {
        p.fotos = p.fotos || [];
        p.fotos.push(filename);
        break;
      }
    }
    saveJson(invPath, inv);
    broadcastToCompany(companyId, 'actualizar_inventario', inv);
  }

  res.json({
    filename,
    url: `/api/uploads/${encodeURIComponent(companyId)}/${encodeURIComponent(filename)}`,
  });
});

app.get('/api/uploads/:companyId/:filename', (req, res) => {
  try {
    const companyId = sanitizeIdentifier(req.params.companyId);
    const filename = path.basename(req.params.filename);

    // Strictly enforce private folder ownership before serving any file
    const folders = loadJson<StorageFolder[]>(getCompanyFile(companyId, 'config/almacen.json'), []);
    const ownerFolder = folders.find((f) => (f.archivos || []).some((a) => a.filename === filename));
    if (ownerFolder) {
      const privOwner = getFolderPrivacyOwner(ownerFolder, folders);
      if (privOwner) {
        const tokenFromHeader = extractBearerToken(req);
        const tokenFromQuery = typeof req.query.t === 'string' ? req.query.t.trim() : '';
        const tokenStr = tokenFromHeader || tokenFromQuery;
        const claims = tokenStr ? verifyToken(tokenStr) : null;
        if (
          !claims ||
          claims.companyId !== companyId ||
          !claims.username ||
          !sameUser(claims.username, privOwner)
        ) {
          res.status(403).send('Archivo privado: acceso denegado');
          return;
        }
      }
    }

    const targetPath = resolveInside(getCompanyUploadsDir(companyId), filename);
    if (!fs.existsSync(targetPath)) {
      res.status(404).send('No encontrado');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(targetPath);
  } catch {
    res.status(400).send('Solicitud inválida');
  }
});

// ==========================================
// AUTHENTICATION & BOOTSTRAP
// ==========================================
// Public creator bootstrap is permanently disabled so installer recipients cannot claim the master account.
app.get('/api/auth/status', (_req, res) => {
  res.json({
    masterBootstrapped: isMasterBootstrapped(),
    envConfigured: getEnvMasterPasswords().length > 0,
    bootstrapDisabled: true,
    defaultCreatorEmail,
    creatorEmails: getCreatorEmails(),
    version: getAppPackageVersion(),
  });
});

app.post('/api/auth/bootstrap-master', (_req, res) => {
  res.status(403).json({
    error: 'El activador inicial de creador está deshabilitado por seguridad.',
  });
});

app.post('/api/auth/company-login', (req, res) => {
  const { correo, password } = (req.body || {}) as { correo?: unknown; password?: unknown };
  if (typeof correo !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Correo y contraseña requeridos' });
    return;
  }
  const cleanEmail = correo.trim().toLowerCase();
  const cleanPass = password.trim();
  if (!cleanEmail || !cleanPass) {
    res.status(400).json({ error: 'Correo y contraseña requeridos' });
    return;
  }

  const companies = loadCompanies();
  const company = companies.find((c) =>
    c.id === 'master' ? isCreatorEmail(cleanEmail) : c.correo.toLowerCase() === cleanEmail
  );
  const envMasterPass = process.env.MASTER_ADMIN_PASSWORD?.trim();
  const passwordValid =
    Boolean(company) &&
    (company!.id === 'master' && envMasterPass
      ? verifyConstantTimeText(cleanPass, envMasterPass)
      : verifyPassword(cleanPass, company!.passwordHash));
  if (!company || !passwordValid) {
    res.status(401).json({ error: 'Correo o contraseña de empresa incorrectos' });
    return;
  }

  if (company.status === 'inactivo') {
    res.status(403).json({
      error: 'Empresa suspendida o pendiente de aprobación por el administrador general.',
    });
    return;
  }

  const today = formatDate10(new Date());
  if (company.vencimiento && company.vencimiento < today) {
    res.status(403).json({
      error: 'Prueba terminada o Licencia Expirada',
      expired: true,
      correo: company.correo,
    });
    return;
  }

  const companyToken = signToken({
    type: 'company',
    companyId: company.id,
    email: company.correo,
  });

  const sysCfg = loadJson<SystemConfig>(getCompanyFile(company.id, 'config/sistema.json'), {});
  const users = loadCompanyUsers(company.id);

  res.json({
    companyToken,
    needsFirstAdmin: users.length === 0,
    company: {
      id: company.id,
      nombre: company.nombre,
      correo: company.correo,
      vencimiento: company.vencimiento,
      status: company.status,
      plan: company.plan || 'Corporativo',
      modulos: company.modulos,
      sys: sysCfg,
    },
  });
});

app.get('/api/auth/company-context/:companyId', (req, res) => {
  const companyId = sanitizeIdentifier(req.params.companyId);
  const companies = loadCompanies();
  const company = companies.find((c) => c.id === companyId);
  if (!company) {
    res.status(404).json({ error: 'Sucursal recordada no encontrada' });
    return;
  }
  if (company.status === 'inactivo') {
    res.status(403).json({
      error: 'Sucursal suspendida o inactiva. Contacta al administrador general.',
    });
    return;
  }
  const today = formatDate10(new Date());
  if (company.vencimiento && company.vencimiento < today) {
    res.status(403).json({
      error: 'Prueba terminada o Licencia Expirada',
      expired: true,
      correo: company.correo,
    });
    return;
  }

  const sysCfg = loadJson<SystemConfig>(getCompanyFile(company.id, 'config/sistema.json'), {});
  const users = loadCompanyUsers(company.id);
  const companyToken = signToken({
    type: 'company',
    companyId: company.id,
    email: company.correo,
  });

  res.json({
    companyToken,
    needsFirstAdmin: users.length === 0,
    company: {
      id: company.id,
      nombre: company.nombre,
      correo: company.correo,
      vencimiento: company.vencimiento,
      status: company.status,
      plan: company.plan || 'Corporativo',
      modulos: company.modulos,
      sys: sysCfg,
    },
  });
});

app.post('/api/auth/verify-google-email', async (req, res) => {
  const authHeader = req.headers.authorization;
  const googleToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!googleToken) {
    res.status(401).json({ error: 'Token de Google requerido para vincular Gmail' });
    return;
  }
  try {
    const profile = await verifyGoogleTokenOnServer(googleToken);
    if (!profile) {
      res.status(401).json({ error: 'Sesión de Google inválida o sin correo verificado' });
      return;
    }
    const googleEmail = profile.email;
    const linkToken = signToken(
      {
        type: 'google_setup',
        companyId: 'pending',
        email: googleEmail,
        username: profile.name.slice(0, 80),
      },
      900
    );
    res.json({
      googleEmail,
      googleName: profile.name,
      linkToken,
    });
  } catch {
    res.status(500).json({ error: 'Error al verificar correo Gmail con Google' });
  }
});

app.post('/api/auth/link-my-google', requireUserAuth, async (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const userId = req.auth!.userId;
  const username = req.auth!.username!;
  const { googleAccessToken } = (req.body || {}) as { googleAccessToken?: string };
  if (!googleAccessToken?.trim()) {
    res.status(400).json({ error: 'Token de acceso de Google requerido' });
    return;
  }
  try {
    const profile = await verifyGoogleTokenOnServer(googleAccessToken);
    if (!profile) {
      res.status(401).json({ error: 'Token de Google inválido, expirado o sin correo verificado' });
      return;
    }
    const googleEmail = profile.email;
    const users = loadCompanyUsers(companyId);
    const me =
      (userId ? users.find((u) => u.id === userId) : undefined) ||
      users.find((u) => u.nombre === username);
    if (!me) {
      res.status(404).json({ error: 'Usuario no encontrado' });
      return;
    }
    if (users.some((u) => u.id !== me.id && u.correo?.trim().toLowerCase() === googleEmail)) {
      res.status(409).json({ error: 'Ese correo Gmail ya está vinculado a otro usuario de esta empresa.' });
      return;
    }
    me.correo = googleEmail;
    saveUser(companyId, me);
    res.json({ ok: true, user: sanitizeUserPublic(me) });
  } catch {
    res.status(500).json({ error: 'No se pudo vincular el correo Gmail' });
  }
});

app.post('/api/auth/company-register', (req, res) => {
  const {
    reg_nombre,
    reg_correo,
    reg_password,
    reg_admin,
    reg_admin_pass,
    reg_admin_fullname,
    reg_admin_tel,
    reg_admin_email,
    reg_admin_dir,
    reg_actividad,
    reg_actividades,
    linkToken,
    fiscal,
  } = req.body as {
    reg_nombre?: string;
    reg_correo?: string;
    reg_password?: string;
    reg_admin?: string;
    reg_admin_pass?: string;
    reg_admin_fullname?: string;
    reg_admin_tel?: string;
    reg_admin_email?: string;
    reg_admin_dir?: string;
    reg_actividad?: string;
    reg_actividades?: string[];
    linkToken?: string;
    fiscal?: FiscalData;
  };

  let verifiedGmail = '';
  if (linkToken) {
    const linkPayload = verifyToken(linkToken);
    if (linkPayload?.type === 'google_setup' && linkPayload.email) {
      verifiedGmail = linkPayload.email.trim().toLowerCase();
    }
  }

  const nombre = (reg_nombre || '').trim();
  const linkedOrAssignedGmail = (verifiedGmail || reg_admin_email || '').trim().toLowerCase();
  const correo = (reg_correo || linkedOrAssignedGmail).trim().toLowerCase();
  const adminName = (reg_admin || '').trim();
  const adminPass = (reg_admin_pass || '').trim();
  const password = (reg_password || adminPass).trim();

  if (!nombre || !correo || !password || !adminName || !adminPass) {
    res.status(400).json({ error: 'Faltan campos obligatorios de empresa o administrador' });
    return;
  }
  if (adminPass.length < 6 || password.length < 4) {
    res.status(400).json({ error: 'La contraseña de usuario debe tener al menos 6 caracteres' });
    return;
  }

  const companies = loadCompanies();
  if (
    companies.some(
      (c) =>
        c.correo.toLowerCase() === correo ||
        (linkedOrAssignedGmail && c.correo.toLowerCase() === linkedOrAssignedGmail)
    )
  ) {
    res.status(409).json({ error: 'El correo corporativo o Gmail ya está registrado' });
    return;
  }

  const cleanFiscal: FiscalData | undefined =
    fiscal &&
    (fiscal.rfc?.trim() ||
      fiscal.razonSocial?.trim() ||
      fiscal.regimenFiscal?.trim() ||
      fiscal.codigoPostal?.trim() ||
      fiscal.direccionFiscal?.trim() ||
      fiscal.usoCfdi?.trim())
      ? {
          rfc: (fiscal.rfc || '').trim().toUpperCase(),
          razonSocial: (fiscal.razonSocial || '').trim(),
          regimenFiscal: (fiscal.regimenFiscal || '').trim(),
          codigoPostal: (fiscal.codigoPostal || '').trim(),
          direccionFiscal: (fiscal.direccionFiscal || '').trim(),
          usoCfdi: (fiscal.usoCfdi || '').trim(),
        }
      : undefined;

  const newId = `emp_${Date.now()}`;
  const trialEnd = new Date();
  trialEnd.setDate(trialEnd.getDate() + 30);
  const trialEndStr = formatDate10(trialEnd);
  const { renta, modulos, planLabel } = buildRentaAndModules(reg_actividad, reg_actividades, trialEndStr);

  const newCompany: CompanyRecord = {
    id: newId,
    nombre,
    rfc: cleanFiscal?.rfc || 'Pendiente',
    fiscal: cleanFiscal,
    correo,
    passwordHash: hashPassword(password),
    almacenaje: 0,
    vencimiento: trialEndStr,
    status: 'activo',
    plan: planLabel,
    renta,
    modulos,
  };
  companies.push(newCompany);
  saveCompanies(companies);
  getCompanyDir(newId);
  getCompanyUploadsDir(newId);

  const adminUser: UserRecord = {
    id: sanitizeIdentifier(adminName) || `usr_${Date.now()}`,
    nombre: adminName,
    nombreCompleto: (reg_admin_fullname || adminName).trim(),
    correo: linkedOrAssignedGmail || correo,
    passwordHash: hashPassword(adminPass),
    role: 'admin',
    telefono: (reg_admin_tel || '').trim(),
    direccion: (reg_admin_dir || '').trim(),
    status: 'activo',
    modulos: { ...modulos },
    notas: [],
    prefs: { tema: 'dark', layout: 'layout-left', chat_size: 13, formato_hora: '12' },
  };
  saveUser(newId, adminUser);

  const userToken = signToken({
    type: 'user',
    companyId: newId,
    userId: adminUser.id,
    username: adminUser.nombre,
    email: adminUser.correo,
    role: adminUser.role,
  });

  res.json({
    success: true,
    token: userToken,
    company: {
      id: newCompany.id,
      nombre: newCompany.nombre,
      correo: newCompany.correo,
      rfc: newCompany.rfc,
      fiscal: newCompany.fiscal,
      vencimiento: newCompany.vencimiento,
      status: newCompany.status,
      plan: newCompany.plan,
      renta: newCompany.renta,
      modulos: newCompany.modulos,
      sys: {},
    },
    user: sanitizeUserPublic(adminUser),
    message: 'Empresa y administrador creados exitosamente (30 días de prueba gratis).',
  });
});

app.post('/api/auth/create-first-admin', requireCompanyAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const users = loadCompanyUsers(companyId);
  if (users.length > 0) {
    res.status(409).json({ error: 'La empresa ya tiene usuarios configurados' });
    return;
  }

  const { nombre, password, correo } = req.body as { nombre?: string; password?: string; correo?: string };
  if (!nombre?.trim() || !password?.trim()) {
    res.status(400).json({ error: 'Usuario y contraseña requeridos' });
    return;
  }

  const comp = loadCompanies().find((c) => c.id === companyId);
  const adminUser: UserRecord = {
    id: sanitizeIdentifier(nombre.trim()) || `usr_${Date.now()}`,
    nombre: nombre.trim(),
    correo: (correo || comp?.correo || '').trim().toLowerCase(),
    passwordHash: hashPassword(password.trim()),
    role: 'admin',
    status: 'activo',
    modulos: {
      archivos: true,
      punto_venta: true,
      restaurante: true,
      contabilidad: true,
      configuracion: true,
      ventas: true,
      inventario_compras: true,
    },
    notas: [],
    prefs: { tema: 'dark', layout: 'layout-left', chat_size: 13, formato_hora: '12' },
  };
  saveUser(companyId, adminUser);
  res.json({ success: true, user: sanitizeUserPublic(adminUser) });
});

app.post('/api/auth/renew-license', (req, res) => {
  const { correo, key } = req.body as { correo?: string; key?: string };
  const cleanEmail = (correo || '').trim().toLowerCase();
  const cleanKey = (key || '').trim().toUpperCase();

  const keys = loadKeys();
  const foundIdx = keys.findIndex((k) => k.key === cleanKey && k.correo === cleanEmail);
  if (foundIdx === -1) {
    res.status(400).json({ error: 'Key inválida o no corresponde al correo ingresado' });
    return;
  }

  const companies = loadCompanies();
  const comp = companies.find((c) => c.correo.toLowerCase() === cleanEmail);
  if (!comp) {
    res.status(404).json({ error: 'Empresa no encontrada' });
    return;
  }

  const foundKey = keys[foundIdx];
  const now = new Date();
  let baseDate = comp.vencimiento ? new Date(`${comp.vencimiento}T00:00:00`) : now;
  if (Number.isNaN(baseDate.getTime()) || baseDate < now) baseDate = now;
  baseDate.setDate(baseDate.getDate() + 30 * Number(foundKey.meses || 1));

  comp.vencimiento = formatDate10(baseDate);
  comp.status = 'activo';
  comp.plan = `${foundKey.meses} Mes(es) (Key)`;
  saveCompanies(companies);
  keys.splice(foundIdx, 1);
  saveKeys(keys);

  res.json({ success: true, vencimiento: comp.vencimiento });
});

app.post('/api/auth/user-login', (req, res) => {
  const tokenPayload = verifyToken(extractBearerToken(req));
  const { identifier, password, companyId: bodyCompanyId } = (req.body || {}) as {
    identifier?: unknown;
    password?: unknown;
    companyId?: unknown;
  };
  const companyId =
    tokenPayload?.companyId || (typeof bodyCompanyId === 'string' ? sanitizeIdentifier(bodyCompanyId) : '');
  if (!companyId) {
    res.status(401).json({ error: 'Sesión de empresa requerida' });
    return;
  }
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password.trim()) {
    res.status(400).json({ error: 'Usuario o correo Gmail y contraseña requeridos' });
    return;
  }

  const companies = loadCompanies();
  const comp = companies.find((c) => c.id === companyId);
  if (!comp) {
    res.status(404).json({ error: 'Empresa no encontrada' });
    return;
  }
  if (comp.status === 'inactivo') {
    res.status(403).json({ error: 'Empresa suspendida o inactiva.' });
    return;
  }
  const today = formatDate10(new Date());
  if (comp.vencimiento && comp.vencimiento < today) {
    res.status(403).json({
      error: 'Prueba terminada o Licencia Expirada',
      expired: true,
      correo: comp.correo,
    });
    return;
  }

  const cleanPass = password.trim();
  const user = findUserByIdentifier(companyId, identifier);
  const validPass =
    Boolean(user) &&
    (user!.passwordHash
      ? verifyPassword(cleanPass, user!.passwordHash)
      : companyId === 'master' && user!.role === 'creador'
        ? verifyEnvMasterPassword(cleanPass)
        : false);
  if (!user || user.status === 'baja' || !validPass) {
    res.status(401).json({ error: 'Credenciales de empleado incorrectas' });
    return;
  }

  const userToken = signToken({
    type: 'user',
    companyId,
    userId: user.id,
    username: user.nombre,
    email: user.correo,
    role: user.role,
  });

  appendSessionLog(companyId, {
    usuario: user.nombre,
    role: user.role,
    tipo: 'inicio_sesion',
    metodo_o_motivo: 'Usuario y contraseña',
    ip: getClientIp(req),
  });

  res.json({
    token: userToken,
    company: {
      id: comp.id,
      nombre: comp.nombre,
      correo: comp.correo,
      vencimiento: comp.vencimiento,
      status: comp.status,
      plan: comp.plan || 'Corporativo',
      modulos: comp.modulos,
    },
    user: sanitizeUserPublic(user),
  });
});

app.post('/api/auth/direct-email-login', (req, res) => {
  const { correo, password, companyId: preferredCompanyId, requireUserSelect } = (req.body || {}) as {
    correo?: unknown;
    password?: unknown;
    companyId?: unknown;
    requireUserSelect?: unknown;
  };
  if (typeof correo !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Ingresa tu correo o usuario y contraseña.' });
    return;
  }
  const cleanIdentifier = correo.trim().toLowerCase();
  const cleanPass = password.trim();
  if (!cleanIdentifier || !cleanPass) {
    res.status(400).json({ error: 'Ingresa tu correo o usuario y contraseña.' });
    return;
  }
  const cleanPreferredCompanyId =
    typeof preferredCompanyId === 'string' ? sanitizeIdentifier(preferredCompanyId) : '';
  const mustPromptUser = requireUserSelect === true;

  const masterUsersPre = loadCompanyUsers('master');
  const creatorByName = masterUsersPre.find(
    (u) => u.role === 'creador' && u.nombre?.trim().toLowerCase() === cleanIdentifier
  );
  const isCreatorUsernameAlias =
    cleanIdentifier === 'cisteks' ||
    cleanIdentifier === 'cistek' ||
    cleanIdentifier === 'cistek principal' ||
    cleanIdentifier === 'ckriecs';

  // 0. Dedicated direct login path for authorized Master Creator emails or aliases (Cisteks / Ckriecs)
  if (isCreatorEmail(cleanIdentifier) || Boolean(creatorByName) || isCreatorUsernameAlias) {
    const masterComp =
      loadCompanies().find((c) => c.id === 'master') || ensureMasterCompanyRecord(defaultCreatorEmail);
    let masterUsers = masterUsersPre;
    let creator = isCreatorEmail(cleanIdentifier)
      ? masterUsers.find(
          (u) => u.role === 'creador' && u.correo?.trim().toLowerCase() === cleanIdentifier
        )
      : creatorByName ||
        (cleanIdentifier === 'ckriecs'
          ? masterUsers.find((u) => u.role === 'creador' && u.id === 'creador_ckriecs')
          : masterUsers.find((u) => u.role === 'creador' && u.id === 'creador_general')) ||
        masterUsers.find((u) => u.role === 'creador');

    const storedHash =
      creator?.passwordHash ||
      masterComp.passwordHash ||
      masterUsers.find((u) => u.role === 'creador' && Boolean(u.passwordHash))?.passwordHash ||
      '';
    const hasEnvPasswords = getEnvMasterPasswords().length > 0;

    // Respect user-changed passwordHash first; allow server env vars (including single or combined) when no hash is stored yet
    if (storedHash) {
      if (!creator && isCreatorEmail(cleanIdentifier)) {
        syncMasterCreatorAccounts(storedHash, false);
        masterUsers = loadCompanyUsers('master');
        creator = masterUsers.find(
          (u) => u.role === 'creador' && u.correo?.trim().toLowerCase() === cleanIdentifier
        );
      }
      if (!creator || creator.status === 'baja') {
        res.status(403).json({ error: 'Cuenta creadora inactiva.' });
        return;
      }
      if (
        !verifyPassword(cleanPass, creator.passwordHash || storedHash) &&
        !verifyEnvMasterPassword(cleanPass)
      ) {
        res.status(401).json({ error: 'Correo/usuario o contraseña incorrectos.' });
        return;
      }
    } else if (hasEnvPasswords) {
      if (!verifyEnvMasterPassword(cleanPass)) {
        res.status(401).json({ error: 'Correo/usuario o contraseña incorrectos.' });
        return;
      }
      const synced = syncMasterCreatorAccounts(hashPassword(cleanPass), false);
      creator =
        (isCreatorEmail(cleanIdentifier)
          ? synced.find((u) => u.correo?.trim().toLowerCase() === cleanIdentifier)
          : cleanIdentifier === 'ckriecs'
            ? synced.find((u) => u.id === 'creador_ckriecs')
            : synced.find((u) => u.id === 'creador_general')) || synced[0];
    } else {
      res.status(401).json({
        error:
          'El acceso por contraseña de creador aún no está configurado en el servidor. Entra con Google (ckriecs@gmail.com o ckriecss@gmail.com) para definir tu contraseña en Preferencias.',
      });
      return;
    }

    const sysCfg = loadJson<SystemConfig>(getCompanyFile('master', 'config/sistema.json'), {});
    const userToken = signToken({
      type: 'user',
      companyId: 'master',
      userId: creator.id,
      username: creator.nombre,
      email: creator.correo,
      role: 'creador',
    });
    appendSessionLog('master', {
      usuario: creator.nombre,
      role: 'creador',
      tipo: 'inicio_sesion',
      metodo_o_motivo: 'Correo directo (Creador)',
      ip: getClientIp(req),
    });
    res.json({
      mode: 'user',
      token: userToken,
      company: {
        id: masterComp.id,
        nombre: masterComp.nombre,
        correo: masterComp.correo,
        rfc: masterComp.rfc,
        fiscal: masterComp.fiscal,
        vencimiento: masterComp.vencimiento,
        status: masterComp.status,
        plan: masterComp.plan || 'Corporativo',
        renta: masterComp.renta,
        modulos: masterComp.modulos,
        sys: sysCfg,
      },
      user: sanitizeUserPublic(creator),
    });
    return;
  }

  const companies = loadCompanies();
  const today = formatDate10(new Date());

  const tryReturnCompanyMode = (compMatch: CompanyRecord): boolean => {
    if (compMatch.status === 'inactivo') {
      res.status(403).json({ error: 'Tu empresa está suspendida o pendiente de aprobación.' });
      return true;
    }
    if (compMatch.id !== 'master' && compMatch.vencimiento && compMatch.vencimiento < today) {
      res.status(403).json({
        error: 'Prueba terminada o Licencia Expirada',
        expired: true,
        correo: compMatch.correo,
      });
      return true;
    }
    const companyToken = signToken({
      type: 'company',
      companyId: compMatch.id,
      email: compMatch.correo,
    });
    const sysCfg = loadJson<SystemConfig>(getCompanyFile(compMatch.id, 'config/sistema.json'), {});
    const users = loadCompanyUsers(compMatch.id);
    res.json({
      mode: 'company',
      companyToken,
      needsFirstAdmin: users.length === 0,
      company: {
        id: compMatch.id,
        nombre: compMatch.nombre,
        correo: compMatch.correo,
        rfc: compMatch.rfc,
        fiscal: compMatch.fiscal,
        vencimiento: compMatch.vencimiento,
        status: compMatch.status,
        plan: compMatch.plan || 'Corporativo',
        renta: compMatch.renta,
        modulos: compMatch.modulos,
        sys: sysCfg,
      },
    });
    return true;
  };

  // If the user explicitly exited their company, entering the company email/password
  // must enter the company FIRST and ask which user is active inside that company.
  if (mustPromptUser && cleanIdentifier.includes('@')) {
    const compMatchFirst = companies.find(
      (c) =>
        c.correo.trim().toLowerCase() === cleanIdentifier && verifyPassword(cleanPass, c.passwordHash)
    );
    if (compMatchFirst) {
      tryReturnCompanyMode(compMatchFirst);
      return;
    }
  }

  // 1. Search matching active users across companies (prioritizing preferredCompanyId and email match)
  const orderedCompanies = cleanPreferredCompanyId
    ? [
        ...companies.filter((c) => c.id === cleanPreferredCompanyId),
        ...companies.filter((c) => c.id !== cleanPreferredCompanyId),
      ]
    : companies;

  const isEmailInput = cleanIdentifier.includes('@');
  const emailMatches: Array<{ comp: CompanyRecord; user: UserRecord }> = [];
  const nameMatches: Array<{ comp: CompanyRecord; user: UserRecord }> = [];

  for (const comp of orderedCompanies) {
    const users = loadCompanyUsers(comp.id);
    for (const u of users) {
      if (u.status === 'baja') continue;
      if (!verifyPassword(cleanPass, u.passwordHash)) continue;
      if (isEmailInput && u.correo?.trim().toLowerCase() === cleanIdentifier) {
        emailMatches.push({ comp, user: u });
      } else if (!isEmailInput && u.nombre?.trim().toLowerCase() === cleanIdentifier) {
        nameMatches.push({ comp, user: u });
      }
    }
  }

  const scopedNameMatches = cleanPreferredCompanyId
    ? nameMatches.filter((m) => m.comp.id === cleanPreferredCompanyId)
    : nameMatches;

  if (!isEmailInput && scopedNameMatches.length > 1) {
    res.status(409).json({
      error:
        'Hay más de una empresa con ese mismo nombre de usuario. Ingresa primero tu empresa o inicia sesión con tu correo Gmail asignado.',
    });
    return;
  }

  const chosen = emailMatches[0] || scopedNameMatches[0] || (cleanPreferredCompanyId ? undefined : nameMatches[0]);
  if (chosen) {
    const { comp, user: matchedUser } = chosen;
    if (comp.status === 'inactivo') {
      res.status(403).json({ error: 'Tu empresa está suspendida o inactiva.' });
      return;
    }
    if (comp.id !== 'master' && comp.vencimiento && comp.vencimiento < today) {
      res.status(403).json({
        error: 'Prueba terminada o Licencia Expirada',
        expired: true,
        correo: comp.correo,
      });
      return;
    }
    const userToken = signToken({
      type: 'user',
      companyId: comp.id,
      userId: matchedUser.id,
      username: matchedUser.nombre,
      email: matchedUser.correo,
      role: matchedUser.role,
    });
    appendSessionLog(comp.id, {
      usuario: matchedUser.nombre,
      role: matchedUser.role,
      tipo: 'inicio_sesion',
      metodo_o_motivo: 'Correo directo',
      ip: getClientIp(req),
    });
    const sysCfg = loadJson<SystemConfig>(getCompanyFile(comp.id, 'config/sistema.json'), {});
    res.json({
      mode: 'user',
      token: userToken,
      company: {
        id: comp.id,
        nombre: comp.nombre,
        correo: comp.correo,
        rfc: comp.rfc,
        fiscal: comp.fiscal,
        vencimiento: comp.vencimiento,
        status: comp.status,
        plan: comp.plan || 'Corporativo',
        renta: comp.renta,
        modulos: comp.modulos,
        sys: sysCfg,
      },
      user: sanitizeUserPublic(matchedUser),
    });
    return;
  }

  // 2. Fallback: match corporate company email & company password
  const compMatch = companies.find(
    (c) => c.correo.trim().toLowerCase() === cleanIdentifier && verifyPassword(cleanPass, c.passwordHash)
  );
  if (compMatch) {
    if (compMatch.status === 'inactivo') {
      res.status(403).json({ error: 'Tu empresa está suspendida o pendiente de aprobación.' });
      return;
    }
    if (compMatch.id !== 'master' && compMatch.vencimiento && compMatch.vencimiento < today) {
      res.status(403).json({
        error: 'Prueba terminada o Licencia Expirada',
        expired: true,
        correo: compMatch.correo,
      });
      return;
    }
    const companyToken = signToken({
      type: 'company',
      companyId: compMatch.id,
      email: compMatch.correo,
    });
    const sysCfg = loadJson<SystemConfig>(getCompanyFile(compMatch.id, 'config/sistema.json'), {});
    const users = loadCompanyUsers(compMatch.id);
    res.json({
      mode: 'company',
      companyToken,
      needsFirstAdmin: users.length === 0,
      company: {
        id: compMatch.id,
        nombre: compMatch.nombre,
        correo: compMatch.correo,
        rfc: compMatch.rfc,
        fiscal: compMatch.fiscal,
        vencimiento: compMatch.vencimiento,
        status: compMatch.status,
        plan: compMatch.plan || 'Corporativo',
        renta: compMatch.renta,
        modulos: compMatch.modulos,
        sys: sysCfg,
      },
    });
    return;
  }

  res.status(401).json({ error: 'Correo/usuario o contraseña incorrectos.' });
});

// Self-service password change for any authenticated user (including Cistek creator accounts)
app.post('/api/auth/change-password', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const userId = req.auth!.userId;
  const { currentPassword, newPassword } = (req.body || {}) as {
    currentPassword?: unknown;
    newPassword?: unknown;
  };
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'Ingresa tu contraseña actual y la nueva contraseña.' });
    return;
  }
  const cleanCurrent = currentPassword.trim();
  const cleanNew = newPassword.trim();
  if (cleanNew.length < 6) {
    res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    return;
  }

  const users = loadCompanyUsers(companyId);
  const user = users.find((u) => u.id === userId || u.nombre === req.auth!.username);
  if (!user || user.status === 'baja') {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  const masterComp = companyId === 'master' ? loadCompanies().find((c) => c.id === 'master') : undefined;
  const storedHash = user.passwordHash || masterComp?.passwordHash || '';
  const hasEnvPasswords = getEnvMasterPasswords().length > 0;
  // Allow an already-authenticated creator (e.g. via verified Google Sign-In) to set their first password
  // if neither a stored hash nor an env password exists yet.
  const canSetFirstCreatorPass =
    companyId === 'master' && user.role === 'creador' && !storedHash && !hasEnvPasswords;
  const currentOk = canSetFirstCreatorPass
    ? true
    : storedHash
      ? verifyPassword(cleanCurrent, storedHash) ||
        (companyId === 'master' && user.role === 'creador' && verifyEnvMasterPassword(cleanCurrent))
      : companyId === 'master' && user.role === 'creador' && hasEnvPasswords
        ? verifyEnvMasterPassword(cleanCurrent)
        : false;
  if (!currentOk) {
    res.status(401).json({ error: 'La contraseña actual no es correcta.' });
    return;
  }

  const newHash = hashPassword(cleanNew);
  user.passwordHash = newHash;
  saveUser(companyId, user);
  if (companyId === 'master' && user.role === 'creador') {
    syncMasterCreatorAccounts(newHash, true);
  }
  const audit = appendAudit(companyId, user.nombre, 'Seguridad', 'Cambió su contraseña de acceso.');
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
});

// Self-service profile photo update / removal
app.post('/api/user/profile-photo', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const userId = req.auth!.userId;
  const { foto } = (req.body || {}) as { foto?: unknown };
  const users = loadCompanyUsers(companyId);
  const user = users.find((u) => u.id === userId || u.nombre === req.auth!.username);
  if (!user || user.status === 'baja') {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  const rawFoto = typeof foto === 'string' ? foto.trim() : '';
  if (rawFoto) {
    // Allow only safe uploaded filename (no path traversal or external scheme)
    if (rawFoto.includes('..') || rawFoto.includes('/') || rawFoto.includes('\\')) {
      res.status(400).json({ error: 'Nombre de foto inválido.' });
      return;
    }
    if (!/\.(png|jpe?g|webp|gif)$/i.test(rawFoto)) {
      res.status(400).json({ error: 'Solo se permiten imágenes PNG, JPG, WEBP o GIF.' });
      return;
    }
    user.foto = rawFoto;
  } else {
    user.foto = '';
  }

  saveUser(companyId, user);
  const sanitized = sanitizeUserPublic(user);
  broadcastToCompany(companyId, 'usuario_actualizado', sanitized);
  broadcastToCompany(
    companyId,
    'usuarios_chat_actualizados',
    loadCompanyUsers(companyId)
      .filter((u) => u.status !== 'baja')
      .map((u) => ({
        id: u.id,
        nombre: u.nombre,
        correo: u.correo,
        role: u.role,
        modulos: u.modulos,
        foto: u.foto || '',
      }))
  );
  const audit = appendAudit(
    companyId,
    user.nombre,
    'Perfil',
    user.foto ? 'Actualizó su foto de perfil.' : 'Eliminó su foto de perfil.'
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ ok: true, user: sanitized });
});

// Ephemeral external-browser Google Sign-In relay (5 min TTL, single-use)
const GOOGLE_BRIDGE_TTL_MS = 5 * 60 * 1000;
const GOOGLE_BRIDGE_CODE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const googleBridgeSessions = new Map<string, { token?: string; expiresAt: number }>();

function pruneGoogleBridgeSessions() {
  const now = Date.now();
  for (const [k, v] of googleBridgeSessions.entries()) {
    if (v.expiresAt <= now) googleBridgeSessions.delete(k);
  }
  if (googleBridgeSessions.size > 200) {
    const oldestKey = googleBridgeSessions.keys().next().value;
    if (oldestKey) googleBridgeSessions.delete(oldestKey);
  }
}

app.post('/api/auth/google-browser/start', (req, res) => {
  pruneGoogleBridgeSessions();
  const { code } = (req.body || {}) as { code?: unknown };
  if (typeof code !== 'string' || !GOOGLE_BRIDGE_CODE_RE.test(code.trim())) {
    res.status(400).json({ error: 'Código de sesión inválido.' });
    return;
  }
  const cleanCode = code.trim();
  googleBridgeSessions.set(cleanCode, { expiresAt: Date.now() + GOOGLE_BRIDGE_TTL_MS });
  res.json({ ok: true, code: cleanCode });
});

app.post('/api/auth/google-browser/complete', (req, res) => {
  pruneGoogleBridgeSessions();
  const { code, accessToken } = (req.body || {}) as { code?: unknown; accessToken?: unknown };
  if (
    typeof code !== 'string' ||
    !GOOGLE_BRIDGE_CODE_RE.test(code.trim()) ||
    typeof accessToken !== 'string' ||
    !accessToken.trim()
  ) {
    res.status(400).json({ error: 'Datos de autorización incompletos.' });
    return;
  }
  const cleanCode = code.trim();
  const entry = googleBridgeSessions.get(cleanCode);
  if (!entry || entry.expiresAt <= Date.now()) {
    res.status(404).json({ error: 'Código expirado o no iniciado en este equipo.' });
    return;
  }
  entry.token = accessToken.trim();
  googleBridgeSessions.set(cleanCode, entry);
  res.json({ ok: true });
});

app.get('/api/auth/google-browser/poll/:code', (req, res) => {
  pruneGoogleBridgeSessions();
  const cleanCode = (req.params.code || '').trim();
  if (!GOOGLE_BRIDGE_CODE_RE.test(cleanCode)) {
    res.status(400).json({ ready: false, error: 'Código inválido.' });
    return;
  }
  const entry = googleBridgeSessions.get(cleanCode);
  if (!entry || entry.expiresAt <= Date.now()) {
    res.json({ ready: false, expired: true });
    return;
  }
  if (!entry.token) {
    res.json({ ready: false });
    return;
  }
  const token = entry.token;
  googleBridgeSessions.delete(cleanCode);
  res.json({ ready: true, accessToken: token });
});

app.post('/api/auth/google-login', async (req, res) => {
  const authHeader = req.headers.authorization;
  const googleToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!googleToken) {
    res.status(401).json({ error: 'Token de Google requerido' });
    return;
  }

  try {
    const profile = await verifyGoogleTokenOnServer(googleToken);
    if (!profile) {
      res.status(401).json({ error: 'Sesión de Google inválida, expirada o sin correo verificado' });
      return;
    }
    const googleEmail = profile.email;

    const { companyId: preferredCompanyId, companyName, requireUserSelect } = (req.body || {}) as {
      companyId?: string;
      companyName?: string;
      requireUserSelect?: boolean;
    };
    const mustPromptUser = requireUserSelect === true;

    // 1. Automatic Master Creator sign-in for ckriecss@gmail.com and ckriecs@gmail.com
    if (isCreatorEmail(googleEmail)) {
      const masterComp = ensureMasterCompanyRecord(defaultCreatorEmail);
      const masterUsers = loadCompanyUsers('master');
      let creator = masterUsers.find(
        (u) => u.role === 'creador' && u.correo?.trim().toLowerCase() === googleEmail
      );
      if (!creator && googleEmail === defaultCreatorEmail) {
        creator = masterUsers.find((u) => u.id === 'creador_general');
      }
      if (!creator) {
        const defaults = getCreatorProfileDefaults(googleEmail);
        const envMasterPass = process.env.MASTER_ADMIN_PASSWORD?.trim();
        const inheritedHash = envMasterPass
          ? hashPassword(envMasterPass)
          : masterComp.passwordHash ||
            masterUsers.find((u) => u.role === 'creador' && Boolean(u.passwordHash))?.passwordHash ||
            '';
        creator = {
          id: defaults.id,
          nombre: defaults.nombre,
          nombreCompleto: profile.name || 'Cistek · Administrador General',
          correo: googleEmail,
          passwordHash: inheritedHash,
          role: 'creador',
          status: 'activo',
          modulos: { ...CREATOR_MODULES },
          notas: [],
          prefs: { tema: 'dark', layout: 'layout-left', chat_size: 13, formato_hora: '12' },
        };
        saveUser('master', creator);
      }

      const token = signToken({
        type: 'user',
        companyId: 'master',
        userId: creator.id,
        username: creator.nombre,
        email: creator.correo,
        role: creator.role,
      });

      appendSessionLog('master', {
        usuario: creator.nombre,
        role: creator.role,
        tipo: 'inicio_sesion',
        metodo_o_motivo: 'Google Sign-In (Creador)',
        ip: getClientIp(req),
      });

      res.json({
        mode: 'user',
        token,
        company: {
          id: masterComp.id,
          nombre: masterComp.nombre,
          correo: masterComp.correo,
          vencimiento: masterComp.vencimiento,
          status: masterComp.status,
          plan: masterComp.plan || 'Master Ilimitado',
          modulos: masterComp.modulos,
        },
        user: sanitizeUserPublic(creator),
      });
      return;
    }

    const companies = loadCompanies();
    const today = formatDate10(new Date());

    // 2. If user is inside a selected company, match internal user by Gmail
    if (preferredCompanyId) {
      const comp = companies.find((c) => c.id === preferredCompanyId);
      if (comp && comp.status !== 'inactivo' && (!comp.vencimiento || comp.vencimiento >= today)) {
        const users = loadCompanyUsers(comp.id);
        const matched = users.find(
          (u) => u.status !== 'baja' && u.correo?.trim().toLowerCase() === googleEmail
        );
        if (matched) {
          const token = signToken({
            type: 'user',
            companyId: comp.id,
            userId: matched.id,
            username: matched.nombre,
            email: matched.correo,
            role: matched.role,
          });
          res.json({
            mode: 'user',
            token,
            company: {
              id: comp.id,
              nombre: comp.nombre,
              correo: comp.correo,
              vencimiento: comp.vencimiento,
              status: comp.status,
              plan: comp.plan || 'Corporativo',
              modulos: comp.modulos,
            },
            user: sanitizeUserPublic(matched),
          });
          return;
        }
      }
    }

    // 2b. When user explicitly exited their company, entering the company Gmail must re-enter the company
    // and prompt for the active user inside it instead of bypassing to an employee with that same Gmail.
    if (mustPromptUser) {
      const compMatchFirst = companies.find((c) => c.correo.trim().toLowerCase() === googleEmail);
      if (compMatchFirst) {
        if (compMatchFirst.status === 'inactivo') {
          res.status(403).json({ error: 'Tu empresa está suspendida o pendiente de aprobación.' });
          return;
        }
        if (compMatchFirst.vencimiento && compMatchFirst.vencimiento < today) {
          res.status(403).json({
            error: 'Prueba terminada o Licencia Expirada',
            expired: true,
            correo: compMatchFirst.correo,
          });
          return;
        }
        const companyToken = signToken({
          type: 'company',
          companyId: compMatchFirst.id,
          email: compMatchFirst.correo,
        });
        const sysCfg = loadJson<SystemConfig>(getCompanyFile(compMatchFirst.id, 'config/sistema.json'), {});
        const compUsers = loadCompanyUsers(compMatchFirst.id);
        res.json({
          mode: 'company',
          isNewCompany: false,
          companyToken,
          needsFirstAdmin: compUsers.length === 0,
          company: {
            id: compMatchFirst.id,
            nombre: compMatchFirst.nombre,
            correo: compMatchFirst.correo,
            vencimiento: compMatchFirst.vencimiento,
            status: compMatchFirst.status,
            plan: compMatchFirst.plan || 'Corporativo',
            modulos: compMatchFirst.modulos,
            sys: sysCfg,
          },
        });
        return;
      }
    }

    // 3. Search across all active companies for an employee assigned this Gmail
    for (const comp of companies) {
      if (comp.status === 'inactivo') continue;
      if (comp.vencimiento && comp.vencimiento < today) continue;
      const users = loadCompanyUsers(comp.id);
      const matchedUser = users.find(
        (u) => u.status !== 'baja' && u.correo?.trim().toLowerCase() === googleEmail
      );
      if (matchedUser) {
        const token = signToken({
          type: 'user',
          companyId: comp.id,
          userId: matchedUser.id,
          username: matchedUser.nombre,
          email: matchedUser.correo,
          role: matchedUser.role,
        });
        appendSessionLog(comp.id, {
          usuario: matchedUser.nombre,
          role: matchedUser.role,
          tipo: 'inicio_sesion',
          metodo_o_motivo: 'Google Sign-In',
          ip: getClientIp(req),
        });
        res.json({
          mode: 'user',
          token,
          company: {
            id: comp.id,
            nombre: comp.nombre,
            correo: comp.correo,
            vencimiento: comp.vencimiento,
            status: comp.status,
            plan: comp.plan || 'Corporativo',
            modulos: comp.modulos,
          },
          user: sanitizeUserPublic(matchedUser),
        });
        return;
      }
    }

    // 4. Match corporate email of a registered company
    const compMatch = companies.find((c) => c.correo.trim().toLowerCase() === googleEmail);
    if (compMatch) {
      if (compMatch.status === 'inactivo') {
        res.status(403).json({
          error: 'Tu empresa está suspendida o pendiente de aprobación.',
        });
        return;
      }
      if (compMatch.vencimiento && compMatch.vencimiento < today) {
        res.status(403).json({
          error: 'Prueba terminada o Licencia Expirada',
          expired: true,
          correo: compMatch.correo,
        });
        return;
      }
      const companyToken = signToken({
        type: 'company',
        companyId: compMatch.id,
        email: compMatch.correo,
      });
      const sysCfg = loadJson<SystemConfig>(getCompanyFile(compMatch.id, 'config/sistema.json'), {});
      const users = loadCompanyUsers(compMatch.id);
      res.json({
        mode: 'company',
        isNewCompany: false,
        companyToken,
        needsFirstAdmin: users.length === 0,
        company: {
          id: compMatch.id,
          nombre: compMatch.nombre,
          correo: compMatch.correo,
          vencimiento: compMatch.vencimiento,
          status: compMatch.status,
          plan: compMatch.plan || 'Corporativo',
          modulos: compMatch.modulos,
          sys: sysCfg,
        },
      });
      return;
    }

    // 5. Account does not exist yet: ask the user to fill company name, main user & password to activate 30-day trial
    const setupToken = signToken(
      {
        type: 'google_setup',
        companyId: 'pending',
        email: googleEmail,
        username: (profile.name || '').trim().slice(0, 80),
      },
      900
    );

    res.json({
      mode: 'needs_company_setup',
      setupToken,
      googleEmail,
      googleName: (profile.name || '').trim(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Error al validar cuenta de Google' });
  }
});

app.post('/api/auth/google-complete-setup', (req, res) => {
  const setupPayload = verifyToken(extractBearerToken(req));
  if (!setupPayload || setupPayload.type !== 'google_setup' || !setupPayload.email) {
    res.status(401).json({ error: 'Sesión de registro con Google expirada. Vuelve a iniciar sesión con Google.' });
    return;
  }

  const googleEmail = setupPayload.email.trim().toLowerCase();
  const { companyName, username, password, actividad: rawActividad, actividades, fiscal } = (req.body || {}) as {
    companyName?: string;
    username?: string;
    password?: string;
    actividad?: string;
    actividades?: string[];
    fiscal?: FiscalData;
  };

  const cleanCompany = (companyName || '').trim().slice(0, 120);
  const cleanUser = (username || '').trim().slice(0, 60);
  const cleanPass = (password || '').trim();

  if (cleanCompany.length < 2) {
    res.status(400).json({ error: 'Ingresa el nombre de tu empresa (mínimo 2 caracteres).' });
    return;
  }
  if (cleanUser.length < 2) {
    res.status(400).json({ error: 'Ingresa el nombre de usuario principal (mínimo 2 caracteres).' });
    return;
  }
  if (cleanPass.length < 6) {
    res.status(400).json({ error: 'La contraseña principal debe tener al menos 6 caracteres.' });
    return;
  }
  if (isCreatorEmail(googleEmail)) {
    res.status(409).json({ error: 'Esta cuenta pertenece al Creador General.' });
    return;
  }

  const companies = loadCompanies();
  if (companies.some((c) => c.correo.trim().toLowerCase() === googleEmail)) {
    res.status(409).json({ error: 'Ya existe una empresa registrada con este correo Google.' });
    return;
  }

  const cleanFiscal: FiscalData | undefined =
    fiscal &&
    (fiscal.rfc?.trim() ||
      fiscal.razonSocial?.trim() ||
      fiscal.regimenFiscal?.trim() ||
      fiscal.codigoPostal?.trim() ||
      fiscal.direccionFiscal?.trim() ||
      fiscal.usoCfdi?.trim())
      ? {
          rfc: (fiscal.rfc || '').trim().toUpperCase(),
          razonSocial: (fiscal.razonSocial || '').trim(),
          regimenFiscal: (fiscal.regimenFiscal || '').trim(),
          codigoPostal: (fiscal.codigoPostal || '').trim(),
          direccionFiscal: (fiscal.direccionFiscal || '').trim(),
          usoCfdi: (fiscal.usoCfdi || '').trim(),
        }
      : undefined;

  const newId = `emp_${Date.now()}`;
  const trialEnd = new Date();
  trialEnd.setDate(trialEnd.getDate() + 30);
  const trialEndStr = formatDate10(trialEnd);
  const { renta, modulos, planLabel } = buildRentaAndModules(rawActividad, actividades, trialEndStr);

  const newCompany: CompanyRecord = {
    id: newId,
    nombre: cleanCompany,
    rfc: cleanFiscal?.rfc || 'Pendiente',
    fiscal: cleanFiscal,
    correo: googleEmail,
    passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
    almacenaje: 0,
    vencimiento: trialEndStr,
    status: 'activo',
    plan: planLabel,
    createdViaGoogle: true,
    renta,
    modulos,
  };

  companies.push(newCompany);
  saveCompanies(companies);
  getCompanyDir(newId);
  getCompanyUploadsDir(newId);

  const adminUser: UserRecord = {
    id: sanitizeIdentifier(cleanUser) || `usr_${Date.now()}`,
    nombre: cleanUser,
    nombreCompleto: setupPayload.username || cleanUser,
    correo: googleEmail,
    passwordHash: hashPassword(cleanPass),
    role: 'admin',
    status: 'activo',
    modulos: { ...modulos },
    notas: [],
    prefs: { tema: 'dark', layout: 'layout-left', chat_size: 13, formato_hora: '12' },
  };
  saveUser(newId, adminUser);

  const token = signToken({
    type: 'user',
    companyId: newId,
    userId: adminUser.id,
    username: adminUser.nombre,
    email: adminUser.correo,
    role: adminUser.role,
  });

  res.json({
    mode: 'user',
    isNewCompany: true,
    token,
    company: {
      id: newCompany.id,
      nombre: newCompany.nombre,
      correo: newCompany.correo,
      rfc: newCompany.rfc,
      fiscal: newCompany.fiscal,
      vencimiento: newCompany.vencimiento,
      status: newCompany.status,
      plan: newCompany.plan,
      createdViaGoogle: true,
      renta: newCompany.renta,
      modulos: newCompany.modulos,
      sys: {},
    },
    user: sanitizeUserPublic(adminUser),
  });
});

// ==========================================
// BOOTSTRAP FULL ERP STATE
// ==========================================
app.get('/api/bootstrap', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const role = req.auth!.role!;

  const companies = loadCompanies();
  const comp = companies.find((c) => c.id === companyId);
  const users = loadCompanyUsers(companyId);
  const me =
    (req.auth!.userId ? users.find((u) => u.id === req.auth!.userId) : undefined) ||
    users.find((u) => u.nombre === username) ||
    findUserByIdentifier(companyId, username);

  // Sync internal employees as eligible POS clients automatically (like original on_join)
  const clientesPath = getCompanyFile(companyId, 'config/clientes.json');
  const clientes = loadJson<ClientItem[]>(clientesPath, []);
  let clientesChanged = false;
  for (const u of users) {
    if (u.status !== 'baja' && !clientes.some((c) => c.nombre === u.nombre)) {
      clientes.push({
        clave: `EMP-${u.nombre.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
        nombre: u.nombre,
        alias: 'Empleado Interno',
        correos: u.correo ? [u.correo] : [],
        telefonos: u.telefono ? [u.telefono] : [],
        domicilios: [],
        num_precio: 1,
        limite_credito: 5000,
        dias_credito: 30,
      });
      clientesChanged = true;
    }
  }
  if (clientesChanged) saveJson(clientesPath, clientes);

  const allChat = loadJson<ChatMessage[]>(getCompanyFile(companyId, 'chat_logs/memoria.json'), []);
  const visibleChat = allChat
    .filter((m) => canUserSeeChatMessage(m, username))
    .map((m) => filterChatMessageForUser(m, username));
  const chatSidebar: ChatMessage[] = [];
  const seenConvos = new Set<string>();
  const noLeidos: Record<string, number> = {};

  for (let i = visibleChat.length - 1; i >= 0; i--) {
    const m = visibleChat[i];
    const convo = m.destino === 'GENERAL' ? 'GENERAL' : m.emisor === username ? m.destino : m.emisor;
    if (!seenConvos.has(convo)) {
      chatSidebar.push(m);
      seenConvos.add(convo);
    }
    if (m.emisor !== username && !m.leido && (m.destino === 'GENERAL' || m.destino === username)) {
      noLeidos[convo] = (noLeidos[convo] || 0) + 1;
    }
  }
  chatSidebar.reverse();

  const canAdmin = role === 'admin' || role === 'creador';
  const canViewSessions = canUserViewSessionAudit(me, role);
  const allHelpdesk = loadHelpdesk();
  const helpdesk =
    companyId === 'master' ? allHelpdesk : allHelpdesk.filter((t) => t.empresaId === companyId);

  const gymEnabled = Boolean(comp?.modulos?.gimnasio || comp?.renta?.gimnasio?.activa || companyId === 'master');
  const isGymStaff =
    canAdmin ||
    Boolean(me?.modulos?.gimnasio_coach) ||
    (Boolean(me?.modulos?.gimnasio) && !me?.modulos?.gimnasio_cliente);

  const allGymMembers = gymEnabled ? loadJson<GymMembership[]>(getCompanyFile(companyId, 'gym/members.json'), []) : [];
  const allGymPromos = gymEnabled ? loadJson<GymPromotion[]>(getCompanyFile(companyId, 'gym/promos.json'), []) : [];
  const allGymRoutines = gymEnabled ? loadJson<GymRoutine[]>(getCompanyFile(companyId, 'gym/routines.json'), []) : [];
  const allGymVisits = gymEnabled ? loadJson<GymVisitRecord[]>(getCompanyFile(companyId, 'gym/visits.json'), []) : [];

  const gymMembers = isGymStaff
    ? allGymMembers
    : allGymMembers.filter(
        (m) =>
          (m.usuarioVinculado && m.usuarioVinculado.toLowerCase() === username.toLowerCase()) ||
          m.nombre.toLowerCase() === username.toLowerCase() ||
          (me?.correo && m.correo && m.correo.toLowerCase() === me.correo.toLowerCase())
      );

  const myMemberIds = new Set(gymMembers.map((m) => m.id));
  const myAssignedRoutineIds = new Set(gymMembers.flatMap((m) => m.rutinaIds || []));
  const gymRoutines = isGymStaff
    ? allGymRoutines
    : myAssignedRoutineIds.size > 0
    ? allGymRoutines.filter((r) => myAssignedRoutineIds.has(r.id))
    : allGymRoutines;
  const gymVisits = isGymStaff
    ? allGymVisits
    : allGymVisits.filter(
        (v) =>
          myMemberIds.has(v.memberId) ||
          (v.usuarioVinculado && v.usuarioVinculado.toLowerCase() === username.toLowerCase()) ||
          v.registradoPor.toLowerCase() === username.toLowerCase()
      );

  res.json({
    company: comp
      ? {
          id: comp.id,
          nombre: comp.nombre,
          correo: comp.correo,
          rfc: comp.rfc,
          fiscal: comp.fiscal,
          vencimiento: comp.vencimiento,
          status: comp.status,
          plan: comp.plan || 'Corporativo',
          almacenaje: comp.almacenaje,
          renta: comp.renta,
          modulos: comp.modulos,
          areas_personalizadas: Array.isArray(comp.areas_personalizadas)
            ? comp.areas_personalizadas
            : [],
        }
      : null,
    me: me ? sanitizeUserPublic(me) : null,
    sys: loadJson<SystemConfig>(getCompanyFile(companyId, 'config/sistema.json'), {}),
    usuarios: users.filter((u) => u.status !== 'baja').map((u) => ({
      id: u.id,
      nombre: u.nombre,
      correo: u.correo,
      role: u.role,
      modulos: u.modulos,
      foto: u.foto || '',
    })),
    onlineUsers: Array.from(onlineUsers.get(companyId) || []),
    breaks: activeBreaks.get(companyId) || {},
    alertas: loadJson<AlertItem[]>(getCompanyFile(companyId, 'config/alertas.json'), []).filter((a) =>
      canUserSeeAlert(a, username)
    ),
    botones: loadJson<CustomAlertButton[]>(getCompanyFile(companyId, 'config/botones.json'), []),
    chatSidebar,
    noLeidos,
    tareasCal: loadJson<CalendarEvent[]>(getCompanyFile(companyId, 'scheduled/prog.json'), []).filter((ev) =>
      canUserSeeCalendarEvent(ev, username)
    ),
    almacen: filterVisibleFolders(
      loadJson<StorageFolder[]>(getCompanyFile(companyId, 'config/almacen.json'), []),
      username
    ),
    inventario: loadJson<ProductItem[]>(getCompanyFile(companyId, 'config/inventario.json'), []),
    ventas: loadJson<SaleRecord[]>(getCompanyFile(companyId, 'logs/ventas.json'), []),
    clientes,
    proveedores: loadJson<SupplierItem[]>(getCompanyFile(companyId, 'config/proveedores.json'), []),
    compras: loadJson<PurchaseRecord[]>(getCompanyFile(companyId, 'config/compras.json'), []),
    caja: loadJson<CashMovement[]>(getCompanyFile(companyId, 'logs/caja.json'), []),
    cotizaciones: loadJson<QuoteRecord[]>(getCompanyFile(companyId, 'logs/cotizaciones.json'), []),
    cuentasClientes: loadJson<AccountLedgerEntry[]>(
      getCompanyFile(companyId, 'logs/cuentas_clientes.json'),
      []
    ),
    cuentasEmp: loadJson<AccountLedgerEntry[]>(
      getCompanyFile(companyId, 'logs/cuentas_empleados.json'),
      []
    ),
    contabilidad:
      canAdmin || Boolean(me?.modulos?.contabilidad)
        ? loadJson<AccountingExpense[]>(getCompanyFile(companyId, 'logs/contabilidad.json'), [])
        : [],
    auditoria: canViewSessions ? loadJson(getCompanyFile(companyId, 'logs/auditoria.json'), []) : [],
    sesionesLog: canViewSessions
      ? loadJson<SessionLogEntry[]>(getCompanyFile(companyId, 'logs/sesiones_salidas.json'), [])
      : [],
    priorSessionToday: (() => {
      const today10 = formatDate10(new Date());
      const allSess = loadJson<SessionLogEntry[]>(getCompanyFile(companyId, 'logs/sesiones_salidas.json'), []);
      const todayLogins = allSess.filter(
        (s) =>
          s.tipo === 'inicio_sesion' &&
          s.fecha === today10 &&
          (s.usuario || '').trim().toLowerCase() === username.trim().toLowerCase()
      );
      return todayLogins.length >= 2;
    })(),
    mesasRestaurante: loadJson<RestaurantTable[]>(
      getCompanyFile(companyId, 'logs/restaurante_mesas.json'),
      []
    ),
    pedidosRestaurante: loadJson<RestaurantOrder[]>(
      getCompanyFile(companyId, 'logs/restaurante_pedidos.json'),
      []
    ),
    menuDia: loadJson<DayMenu>(getCompanyFile(companyId, 'config/menu_dia.json'), {
      costo: 0,
      sopa: '',
      fuerte: '',
      bebida: '',
      postre: '',
    }),
    menuRestaurante: loadJson<RestaurantMenuItem[]>(
      getCompanyFile(companyId, 'config/restaurante_menu.json'),
      []
    ),
    helpdesk,
    gymMembers,
    gymPromos: allGymPromos,
    gymRoutines,
    gymVisits,
    globalUi: loadGlobalUiConfig(),
  });
});

// ==========================================
// ALERTS, CUSTOM BUTTONS, POST-ITS & PREFS
// ==========================================
app.post('/api/alerts', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const role = req.auth!.role!;
  const { asunto, prioridad, destinatarios, sonido, adjunto, fecha_limite, clientTxId, permite_progreso } =
    req.body as Partial<AlertItem>;
  if (!asunto?.trim()) {
    res.status(400).json({ error: 'Asunto requerido' });
    return;
  }

  const p = getCompanyFile(companyId, 'config/alertas.json');
  const alertas = loadJson<AlertItem[]>(p, []);
  if (clientTxId) {
    const existingAlert = alertas.find(
      (a) => a.clientTxId === clientTxId && canUserSeeAlert(a, username)
    );
    if (existingAlert) {
      res.json(existingAlert);
      return;
    }
  }

  const now = new Date();
  const resolvedDest =
    destinatarios && destinatarios.length > 0
      ? destinatarios
      : role === 'admin' || role === 'creador'
      ? ['GENERAL']
      : [username];

  const alert: AlertItem = {
    id: `${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    clientTxId,
    emisor: username,
    destinatarios: resolvedDest,
    asunto: asunto.trim(),
    prioridad: prioridad || 'Media',
    sonido: sonido || 'alerta_corporativa',
    adjunto: adjunto || '',
    hora: formatTime12h(now),
    fecha_creacion: formatDate10(now),
    fecha_limite: fecha_limite?.trim() || undefined,
    aceptado_por: null,
    atendido: false,
    estado_trabajo: 'pendiente',
    progreso_pct: 0,
    ...(typeof permite_progreso === 'boolean' ? { permite_progreso } : {}),
  };

  alertas.push(alert);
  saveJson(p, alertas);
  broadcastAlertsFiltered(companyId, alertas);
  broadcastAlertSoundFiltered(companyId, alert);
  recordAudit(
    companyId,
    req,
    username,
    'Crea Tarea / Alerta',
    `Asunto: "${alert.asunto}" · Prioridad: ${alert.prioridad} · Para: ${alert.destinatarios.join(', ')}${alert.fecha_limite ? ` · Límite: ${alert.fecha_limite}` : ''}`,
    { modulo: 'tareas', tipo: 'crear', entidad: alert.asunto }
  );
  res.json(alert);
});

app.patch('/api/alerts/:id/accept', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'config/alertas.json');
  const alertas = loadJson<AlertItem[]>(p, []);
  const now = new Date();
  const target = alertas.find((a) => a.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  if (!canUserSeeAlert(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta tarea privada' });
    return;
  }
  if (!target.aceptado_por) {
    target.aceptado_por = username;
    target.hora_aceptado = formatTime12h(now);
    target.fecha_aceptado = formatDate10(now);
    target.estado_trabajo = 'trabajando';
    target.actualizado_por = username;
    target.actualizado_hora = formatTime12h(now);
    saveJson(p, alertas);
    broadcastAlertsFiltered(companyId, alertas);
  }
  res.json({ ok: true });
});

app.patch('/api/alerts/:id/progress', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'config/alertas.json');
  const alertas = loadJson<AlertItem[]>(p, []);
  const now = new Date();
  const target = alertas.find((a) => a.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  if (!canUserSeeAlert(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta tarea privada' });
    return;
  }
  if (target.atendido) {
    res.status(400).json({ error: 'La tarea ya está finalizada' });
    return;
  }
  const { progreso_pct, estado_trabajo } = req.body as {
    progreso_pct?: number;
    estado_trabajo?: 'pendiente' | 'trabajando';
  };
  if (!target.aceptado_por) {
    target.aceptado_por = username;
    target.hora_aceptado = formatTime12h(now);
    target.fecha_aceptado = formatDate10(now);
  }
  if (typeof progreso_pct === 'number' && Number.isFinite(progreso_pct)) {
    target.progreso_pct = Math.max(0, Math.min(100, Math.round(progreso_pct)));
  }
  if (estado_trabajo === 'trabajando' || estado_trabajo === 'pendiente') {
    target.estado_trabajo = estado_trabajo;
  } else {
    target.estado_trabajo = 'trabajando';
  }
  target.actualizado_por = username;
  target.actualizado_hora = formatTime12h(now);
  saveJson(p, alertas);
  broadcastAlertsFiltered(companyId, alertas);
  res.json({ ok: true, alert: target });
});

app.patch('/api/alerts/:id/finish', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'config/alertas.json');
  const alertas = loadJson<AlertItem[]>(p, []);
  const now = new Date();
  const target = alertas.find((a) => a.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  if (!canUserSeeAlert(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta tarea privada' });
    return;
  }
  target.atendido = true;
  target.estado_trabajo = 'finalizada';
  target.progreso_pct = 100;
  target.hora_fin = formatTime12h(now);
  target.fecha_fin = formatDate10(now);
  target.finalizado_ts = now.getTime();
  target.actualizado_por = username;
  target.actualizado_hora = formatTime12h(now);
  saveJson(p, alertas);
  broadcastAlertsFiltered(companyId, alertas);
  res.json({ ok: true });
});

app.patch('/api/alerts/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const role = req.auth!.role!;
  const { asunto } = req.body as { asunto?: string };
  const p = getCompanyFile(companyId, 'config/alertas.json');
  const alertas = loadJson<AlertItem[]>(p, []);
  const target = alertas.find((a) => a.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  if (!canUserSeeAlert(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta tarea privada' });
    return;
  }
  const canEdit =
    sameUser(target.emisor, username) ||
    (isAlertGeneral(target) && (role === 'admin' || role === 'creador'));
  if (!canEdit) {
    res.status(403).json({ error: 'Solo quien asignó la tarea puede editarla' });
    return;
  }
  if (asunto?.trim()) {
    const prevAsunto = target.asunto;
    target.asunto = asunto.trim();
    saveJson(p, alertas);
    broadcastAlertsFiltered(companyId, alertas);
    if (prevAsunto !== target.asunto) {
      recordAudit(
        companyId,
        req,
        username,
        'Modifica Tarea / Alerta',
        `Editó tarea de "${prevAsunto}" a "${target.asunto}"`,
        {
          modulo: 'tareas',
          tipo: 'editar',
          entidad: target.asunto,
          cambios: [{ campo: 'Asunto', antes: prevAsunto, despues: target.asunto }],
        }
      );
    }
  }
  res.json({ ok: true });
});

app.delete('/api/alerts/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const role = req.auth!.role!;
  const p = getCompanyFile(companyId, 'config/alertas.json');
  const alertas = loadJson<AlertItem[]>(p, []);
  const target = alertas.find((a) => a.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Tarea no encontrada' });
    return;
  }
  if (!canUserSeeAlert(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta tarea privada' });
    return;
  }
  const canDelete =
    sameUser(target.emisor, username) ||
    (isAlertGeneral(target) && (role === 'admin' || role === 'creador'));
  if (!canDelete) {
    res.status(403).json({ error: 'Solo quien asignó la tarea puede eliminarla' });
    return;
  }
  const filtered = alertas.filter((a) => a.id !== req.params.id);
  saveJson(p, filtered);
  broadcastAlertsFiltered(companyId, filtered);
  recordAudit(
    companyId,
    req,
    username,
    'Elimina Tarea / Alerta',
    `Eliminó tarea "${target.asunto}" (Prioridad: ${target.prioridad}, Emisor: ${target.emisor})`,
    { modulo: 'tareas', tipo: 'eliminar', entidad: target.asunto }
  );
  res.json({ ok: true });
});

app.post('/api/alert-buttons', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const { id, nombre, prioridad, color, sonido } = req.body as Partial<CustomAlertButton>;
  if (!nombre?.trim()) {
    res.status(400).json({ error: 'Nombre requerido' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/botones.json');
  const btns = loadJson<CustomAlertButton[]>(p, []);
  const existing = id ? btns.find((b) => b.id === id) : undefined;
  if (existing) {
    existing.nombre = nombre.trim();
    existing.prioridad = prioridad || 'Media';
    existing.color = color || '#2563eb';
    existing.sonido = sonido || '';
  } else {
    btns.push({
      id: id || `${Date.now()}`,
      nombre: nombre.trim(),
      prioridad: prioridad || 'Media',
      color: color || '#2563eb',
      sonido: sonido || '',
    });
  }
  saveJson(p, btns);
  broadcastToCompany(companyId, 'actualizar_botones', btns);
  res.json(btns);
});

app.delete('/api/alert-buttons/:id', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'config/botones.json');
  const btns = loadJson<CustomAlertButton[]>(p, []).filter((b) => b.id !== req.params.id);
  saveJson(p, btns);
  broadcastToCompany(companyId, 'actualizar_botones', btns);
  res.json(btns);
});

app.post('/api/notes', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { asunto, info, clientTxId } = req.body as {
    asunto?: string;
    info?: string;
    clientTxId?: string;
  };
  if (!asunto?.trim() || !info?.trim()) {
    res.status(400).json({ error: 'Asunto e información requeridos' });
    return;
  }
  const user = findUserByIdentifier(companyId, username);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado' });
    return;
  }
  user.notas = user.notas || [];
  if (clientTxId && user.notas.some((n) => n.clientTxId === clientTxId)) {
    res.json(user.notas);
    return;
  }
  user.notas.push({
    id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    clientTxId: clientTxId?.trim() || undefined,
    asunto: asunto.trim(),
    info: info.trim(),
    fecha: formatDateTime12h(new Date()),
  });
  saveUser(companyId, user);
  broadcastToUser(companyId, username, 'actualizar_notas', user.notas);
  recordAudit(
    companyId,
    req,
    username,
    'Crea Nota / Post-It',
    `Nota "${asunto.trim()}"`,
    { modulo: 'tareas', tipo: 'crear', entidad: asunto.trim() }
  );
  res.json(user.notas);
});

app.delete('/api/notes/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const user = findUserByIdentifier(companyId, username);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado' });
    return;
  }
  const removedNote = (user.notas || []).find((n) => n.id === req.params.id);
  user.notas = (user.notas || []).filter((n) => n.id !== req.params.id);
  saveUser(companyId, user);
  broadcastToUser(companyId, username, 'actualizar_notas', user.notas);
  if (removedNote) {
    recordAudit(
      companyId,
      req,
      username,
      'Elimina Nota / Post-It',
      `Eliminó nota "${removedNote.asunto}"`,
      { modulo: 'tareas', tipo: 'eliminar', entidad: removedNote.asunto }
    );
  }
  res.json(user.notas);
});

app.post('/api/preferences', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const user = findUserByIdentifier(companyId, username);
  if (!user) {
    res.status(404).json({ error: 'Usuario no encontrado' });
    return;
  }
  const incoming = (req.body || {}) as Record<string, unknown>;
  const safePatch: Partial<NonNullable<UserRecord['prefs']>> = {
    ...(incoming as UserRecord['prefs']),
  };
  if ('tema' in incoming && (incoming.tema === 'auto' || incoming.tema === 'dark' || incoming.tema === 'light')) {
    safePatch.tema = incoming.tema;
  }
  if ('calendar_theme' in incoming && typeof incoming.calendar_theme === 'string') {
    safePatch.calendar_theme = incoming.calendar_theme.replace(/[^a-z0-9_]/gi, '').slice(0, 40) || 'auto';
  }
  if ('calendar_show_holidays' in incoming) {
    safePatch.calendar_show_holidays = Boolean(incoming.calendar_show_holidays);
  }
  const allowedSeasonal = new Set([
    'auto',
    'none',
    'patrias',
    'muertos',
    'revolucion',
    'navidad',
    'anio_nuevo',
    'reyes',
    'amor',
    'bandera',
    'primavera',
    'nino',
    'madres',
    'padre',
    'verano',
    'abuelo',
    'otono',
    'invierno',
  ]);
  if ('fondo_temporada' in incoming && typeof incoming.fondo_temporada === 'string') {
    const val = incoming.fondo_temporada.trim();
    if (allowedSeasonal.has(val)) {
      safePatch.fondo_temporada = val as NonNullable<UserRecord['prefs']>['fondo_temporada'];
    }
  }
  if ('fondo_intensidad' in incoming && (incoming.fondo_intensidad === 'suave' || incoming.fondo_intensidad === 'vivido')) {
    safePatch.fondo_intensidad = incoming.fondo_intensidad;
  }
  user.prefs = { ...(user.prefs || {}), ...safePatch };
  saveUser(companyId, user);
  broadcastToUser(companyId, username, 'prefs_actualizadas', user.prefs);
  res.json(user.prefs);
});

app.post('/api/breaks/start', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const body = (req.body || {}) as { motivo?: string; minutos?: number; tipo?: string };
  const rawMotivo = typeof body.motivo === 'string' && body.motivo.trim() ? body.motivo.trim().slice(0, 120) : 'Salida Corta';
  const rawMin = Number(body.minutos);
  const minutos = Number.isFinite(rawMin) && rawMin > 0 ? Math.min(Math.round(rawMin), 720) : 0;
  const now = new Date();
  const regresoEstimado = minutos > 0 ? formatTime12h(new Date(now.getTime() + minutos * 60000)) : undefined;
  const motivoFinal = minutos > 0 ? `${rawMotivo} (${minutos} min · regresa aprox. ${regresoEstimado})` : rawMotivo;
  const companyBreaks = activeBreaks.get(companyId) || {};
  companyBreaks[username] = { motivo: motivoFinal, hora_salida: formatTime12h(now) };
  activeBreaks.set(companyId, companyBreaks);

  const p = getCompanyFile(companyId, 'logs/breaks.json');
  const hist = loadJson<Array<Record<string, string>>>(p, []);
  hist.push({
    usuario: username,
    motivo: motivoFinal,
    accion: body.tipo === 'pausar_turno' ? 'Pausa Turno' : 'Salida',
    fecha_hora: formatDateTime12h(now),
  });
  saveJson(p, hist);
  const audit = appendAudit(
    companyId,
    username,
    body.tipo === 'pausar_turno' ? 'Pausa de Turno' : 'Estado Break',
    `Registró salida: ${motivoFinal}`
  );
  const actorStart = findUserByIdentifier(companyId, username);
  appendSessionLog(companyId, {
    usuario: username,
    role: actorStart?.role || req.auth!.role || 'user',
    tipo: body.tipo === 'pausar_turno' ? 'pausa_turno' : 'break_salida',
    metodo_o_motivo: motivoFinal,
    minutos: minutos || undefined,
    ip: getClientIp(req),
    skipAudit: true,
  });
  broadcastToCompany(companyId, 'actualizar_breaks_global', companyBreaks);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(companyBreaks);
});

app.post('/api/breaks/end', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const companyBreaks = activeBreaks.get(companyId) || {};
  delete companyBreaks[username];
  activeBreaks.set(companyId, companyBreaks);

  const p = getCompanyFile(companyId, 'logs/breaks.json');
  const hist = loadJson<Array<Record<string, string>>>(p, []);
  hist.push({
    usuario: username,
    accion: 'Regreso',
    fecha_hora: formatDateTime12h(new Date()),
  });
  saveJson(p, hist);
  const audit = appendAudit(companyId, username, 'Estado Activo', 'Regresó de su break.');
  const actorEnd = findUserByIdentifier(companyId, username);
  appendSessionLog(companyId, {
    usuario: username,
    role: actorEnd?.role || req.auth!.role || 'user',
    tipo: 'break_regreso',
    metodo_o_motivo: 'Regreso de break / pausa',
    ip: getClientIp(req),
    skipAudit: true,
  });
  broadcastToCompany(companyId, 'actualizar_breaks_global', companyBreaks);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(companyBreaks);
});

app.post('/api/auth/verify-admin', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const actorUsername = req.auth!.username || 'Usuario';
  const body = (req.body || {}) as {
    usuario?: string;
    password?: string;
    accion?: string;
    motivo?: string;
  };
  const identifier = typeof body.usuario === 'string' ? body.usuario.trim() : '';
  const cleanPass = typeof body.password === 'string' ? body.password.trim() : '';
  if (!identifier || !cleanPass) {
    res.status(400).json({ error: 'Ingresa la cuenta y contraseña de un administrador.' });
    return;
  }

  let matchedUser = findUserByIdentifier(companyId, identifier);
  let matchedCompany = companyId;
  if (
    !matchedUser ||
    matchedUser.status === 'baja' ||
    (matchedUser.role !== 'admin' && matchedUser.role !== 'creador')
  ) {
    // Also allow master creator credentials to unlock any terminal
    const masterCandidate = findUserByIdentifier('master', identifier);
    if (masterCandidate && masterCandidate.status !== 'baja' && masterCandidate.role === 'creador') {
      matchedUser = masterCandidate;
      matchedCompany = 'master';
    }
  }

  if (
    !matchedUser ||
    matchedUser.status === 'baja' ||
    (matchedUser.role !== 'admin' && matchedUser.role !== 'creador')
  ) {
    res.status(401).json({ error: 'La cuenta no corresponde a un administrador o creador activo.' });
    return;
  }

  const validPass = matchedUser.passwordHash
    ? verifyPassword(cleanPass, matchedUser.passwordHash)
    : matchedCompany === 'master' && matchedUser.role === 'creador'
      ? verifyEnvMasterPassword(cleanPass)
      : false;

  if (!validPass) {
    res.status(401).json({ error: 'Contraseña de autorización incorrecta.' });
    return;
  }

  const accion = typeof body.accion === 'string' ? body.accion.trim().slice(0, 80) : '';
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 180) : '';
  if (accion) {
    const audit = appendAudit(
      companyId,
      actorUsername,
      'Autorización Admin',
      `${accion} · Autorizado por: ${matchedUser.nombre} (${matchedUser.role})${motivo ? ` · Motivo: ${motivo}` : ''}`
    );
    broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  }

  res.json({
    ok: true,
    autorizadoPor: matchedUser.nombre,
    role: matchedUser.role,
  });
});

app.post('/api/auth/logout-reason', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const body = (req.body || {}) as {
    tipo?: string;
    motivo?: string;
    minutos?: number;
    autorizadoPor?: string;
  };
  const allowedTipos = new Set(['terminar_turno', 'pausar_turno', 'otro_motivo', 'salir_empresa']);
  const tipo = typeof body.tipo === 'string' && allowedTipos.has(body.tipo) ? body.tipo : 'terminar_turno';
  const motivo = typeof body.motivo === 'string' ? body.motivo.trim().slice(0, 180) : '';
  const rawMin = Number(body.minutos);
  const minutos = Number.isFinite(rawMin) && rawMin > 0 ? Math.min(Math.round(rawMin), 720) : 0;
  const autorizadoPor = typeof body.autorizadoPor === 'string' ? body.autorizadoPor.trim().slice(0, 80) : '';
  const now = new Date();
  const labels: Record<string, string> = {
    terminar_turno: 'Fin de Turno',
    pausar_turno: 'Pausa de Turno',
    otro_motivo: 'Otro Motivo (Permiso)',
    salir_empresa: 'Salida de Empresa',
  };
  const label = labels[tipo] || 'Salida';
  const detailParts = [label];
  if (motivo) detailParts.push(`Motivo: ${motivo}`);
  if (minutos > 0) {
    const regreso = formatTime12h(new Date(now.getTime() + minutos * 60000));
    detailParts.push(`Tiempo: ${minutos} min (regresa aprox. ${regreso})`);
  }
  if (autorizadoPor) detailParts.push(`Autorizó: ${autorizadoPor}`);

  const p = getCompanyFile(companyId, 'logs/breaks.json');
  const hist = loadJson<Array<Record<string, string>>>(p, []);
  hist.push({
    usuario: username,
    motivo: detailParts.join(' · '),
    accion: label,
    fecha_hora: formatDateTime12h(now),
  });
  saveJson(p, hist);

  if (tipo === 'pausar_turno') {
    const companyBreaks = activeBreaks.get(companyId) || {};
    companyBreaks[username] = {
      motivo: motivo || (minutos > 0 ? `Pausa de turno (${minutos} min)` : 'Pausa de turno'),
      hora_salida: formatTime12h(now),
    };
    activeBreaks.set(companyId, companyBreaks);
    broadcastToCompany(companyId, 'actualizar_breaks_global', companyBreaks);
  } else if (tipo === 'terminar_turno' || tipo === 'salir_empresa') {
    const companyBreaks = activeBreaks.get(companyId) || {};
    if (companyBreaks[username]) {
      delete companyBreaks[username];
      activeBreaks.set(companyId, companyBreaks);
      broadcastToCompany(companyId, 'actualizar_breaks_global', companyBreaks);
    }
  }

  const audit = appendAudit(companyId, username, label, detailParts.join(' · '));
  const actorOut = findUserByIdentifier(companyId, username);
  const kindMap: Record<string, SessionLogKind> = {
    terminar_turno: 'fin_turno',
    pausar_turno: 'pausa_turno',
    otro_motivo: 'permiso_salida',
    salir_empresa: 'salir_empresa',
  };
  appendSessionLog(companyId, {
    usuario: username,
    role: actorOut?.role || req.auth!.role || 'user',
    tipo: kindMap[tipo] || 'cierre_sesion',
    metodo_o_motivo: motivo || label,
    minutos: minutos || undefined,
    autorizado_por: autorizadoPor || undefined,
    ip: getClientIp(req),
    skipAudit: true,
  });
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ ok: true });
});

app.post('/api/auth/logout', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username || 'Usuario';
  const body = (req.body || {}) as { motivo?: string };
  const actor = findUserByIdentifier(companyId, username);
  appendSessionLog(companyId, {
    usuario: username,
    role: actor?.role || req.auth!.role || 'user',
    tipo: 'cierre_sesion',
    metodo_o_motivo:
      typeof body.motivo === 'string' && body.motivo.trim()
        ? body.motivo.trim().slice(0, 120)
        : 'Cierre de sesión manual',
    ip: getClientIp(req),
  });
  res.json({ ok: true });
});

app.get('/api/audit/sessions', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  if (!canUserViewSessionAudit(actor, req.auth!.role)) {
    res.status(403).json({
      error: 'No tienes permiso para ver el registro de sesiones y salidas.',
    });
    return;
  }
  const list = loadJson<SessionLogEntry[]>(
    getCompanyFile(companyId, 'logs/sesiones_salidas.json'),
    []
  );
  res.json(list);
});

app.get('/api/audit/events', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const list = loadJson<AuditEntry[]>(
    getCompanyFile(companyId, 'logs/auditoria.json'),
    []
  );
  res.json(list);
});

// ==========================================
// AI CHAT PLANNER HELPERS & BACKUP ENDPOINTS
// ==========================================
const BACKUP_SECTION_FILES = new Set<string>([
  'chat_logs/memoria.json',
  'config/alertas.json',
  'config/almacen.json',
  'config/bascula.json',
  'config/botones.json',
  'config/clientes.json',
  'config/compras.json',
  'config/inventario.json',
  'config/menu_dia.json',
  'config/pos_catalogo.json',
  'config/pos_settings.json',
  'config/proveedores.json',
  'config/restaurante_menu.json',
  'config/sistema.json',
  CYBER_CONFIG_FILE,
  CYBER_STATIONS_FILE,
  CYBER_SESSIONS_FILE,
  'gym/members.json',
  'gym/promos.json',
  'gym/routines.json',
  'gym/visits.json',
  'logs/auditoria.json',
  'logs/sesiones_salidas.json',
  'logs/breaks.json',
  'logs/caja.json',
  'logs/cfdi_requests.json',
  'logs/contabilidad.json',
  'logs/cotizaciones.json',
  'logs/cuentas_clientes.json',
  'logs/cuentas_empleados.json',
  'logs/envios_digitales.json',
  'logs/pedidos_pos.json',
  'logs/pos_productos_historial.json',
  'logs/restaurante_historial.json',
  'logs/restaurante_mesas.json',
  'logs/restaurante_pedidos.json',
  'logs/rutas_entregas.json',
  'logs/ventas.json',
  'scheduled/prog.json',
]);

function isUserCoachOnly(u?: UserRecord | null): boolean {
  if (!u || u.role === 'admin' || u.role === 'creador') return false;
  const m = u.modulos;
  if (!m?.gimnasio_coach) return false;
  return !m.punto_venta && !m.restaurante && !m.contabilidad && !m.ventas && !m.inventario_compras;
}

function isUserGymStaffRecord(u?: UserRecord | null): boolean {
  if (!u) return false;
  if (u.role === 'admin' || u.role === 'creador') return true;
  if (u.modulos?.gimnasio_coach) return true;
  if (u.modulos?.gimnasio && !u.modulos?.gimnasio_cliente) return true;
  return false;
}

function isChatGymOnlyMode(
  company: CompanyRecord | undefined,
  sender: UserRecord | undefined | null,
  target: UserRecord | undefined | null
): boolean {
  if (sender?.modulos?.gimnasio_cliente || target?.modulos?.gimnasio_cliente) return true;
  if (isUserCoachOnly(sender)) return true;
  if (
    company &&
    company.id !== 'master' &&
    (company.modulos?.gimnasio || company.renta?.gimnasio?.activa) &&
    !company.modulos?.punto_venta &&
    !company.modulos?.restaurante
  ) {
    return true;
  }
  return false;
}

const aiNoticeSentAt = new Map<string, number>();

async function applyAiChatPlanForMessage(
  companyId: string,
  messageId: string
): Promise<{
  actions: ChatAiActionSummary[];
  gymOnlyMode: boolean;
  message: ChatMessage;
}> {
  const ai = getServerGemini();
  if (!ai) {
    const err = new Error('El planificador IA no está disponible en este servidor.') as Error & {
      code?: string;
    };
    err.code = 'NO_GEMINI_KEY';
    throw err;
  }

  const chatPath = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const initialHistory = loadJson<ChatMessage[]>(chatPath, []);
  const sourceMsg = initialHistory.find((m) => m.id === messageId);
  if (!sourceMsg || sourceMsg.tipo !== 'text' || !sourceMsg.mensaje.trim()) {
    const err = new Error('Mensaje de texto no encontrado.') as Error & { code?: string };
    err.code = 'NOT_FOUND';
    throw err;
  }

  const companies = loadCompanies();
  const company = companies.find((c) => c.id === companyId);
  const users = loadCompanyUsers(companyId).filter((u) => u.status !== 'baja');
  const sender = users.find((u) => sameUser(u.nombre, sourceMsg.emisor)) || null;
  const dmTarget =
    sourceMsg.destino === 'GENERAL'
      ? null
      : users.find((u) => sameUser(u.nombre, sourceMsg.destino)) || null;

  const gymOnlyMode = isChatGymOnlyMode(company, sender, dmTarget);
  const gymEnabled = isCompanyGymEnabled(companyId);

  const recentMessages = initialHistory
    .filter((m) => {
      if (m.id === sourceMsg.id || m.tipo !== 'text') return false;
      if (sourceMsg.destino === 'GENERAL') return m.destino === 'GENERAL';
      return (
        (sameUser(m.emisor, sourceMsg.emisor) && sameUser(m.destino, sourceMsg.destino)) ||
        (sameUser(m.emisor, sourceMsg.destino) && sameUser(m.destino, sourceMsg.emisor))
      );
    })
    .slice(-6)
    .map((m) => ({
      emisor: m.emisor,
      destino: m.destino,
      mensaje: m.mensaje,
      hora: m.hora,
    }));

  const routinesPath = getCompanyFile(companyId, 'gym/routines.json');
  const existingRoutines = gymEnabled ? loadJson<GymRoutine[]>(routinesPath, []) : [];

  const now = new Date();
  const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const nowLocal = `${formatDate10(now)} ${hh}:${mm}`;

  const planned = await analyzeChatMessageForPlan({
    ai,
    sender: sourceMsg.emisor,
    channel: sourceMsg.destino,
    message: sourceMsg.mensaje,
    nowLocal,
    weekdayName: weekdays[now.getDay()],
    users: users.map((u) => ({
      nombre: u.nombre,
      role: u.role,
      isGymClient: Boolean(u.modulos?.gimnasio_cliente),
      isGymCoach: Boolean(u.modulos?.gimnasio_coach),
    })),
    recentMessages,
    existingRoutines: existingRoutines.map((r) => ({
      id: r.id,
      titulo: r.titulo,
      categoria: r.categoria,
    })),
    gymOnlyMode,
  });

  if (planned.length === 0) {
    return { actions: [], gymOnlyMode, message: sourceMsg };
  }

  const summaries: ChatAiActionSummary[] = [];
  const alertsPath = getCompanyFile(companyId, 'config/alertas.json');
  const calPath = getCompanyFile(companyId, 'scheduled/prog.json');
  const membersPath = getCompanyFile(companyId, 'gym/members.json');
  const senderIsGymStaff = isUserGymStaffRecord(sender);

  let alertsDirty = false;
  let calDirty = false;
  let gymDirty = false;
  const alerts = loadJson<AlertItem[]>(alertsPath, []);
  const events = loadJson<CalendarEvent[]>(calPath, []);
  const newAlertsToRing: AlertItem[] = [];
  const notificationsToSend: Array<{ users: string[]; summary: string; kind: 'alert' | 'calendar' | 'info' }> = [];

  for (const act of planned) {
    if (gymOnlyMode && act.kind !== 'gym_routine' && act.kind !== 'gym_schedule') {
      continue;
    }

    const validTargets: string[] = [];
    for (const t of act.targetUsers) {
      if (t === 'GENERAL') {
        if (sourceMsg.destino === 'GENERAL' && !gymOnlyMode && act.kind !== 'postit') {
          validTargets.push('GENERAL');
        }
        continue;
      }
      const match = users.find((u) => sameUser(u.nombre, t));
      if (match) validTargets.push(match.nombre);
    }

    const uniqueTargets = Array.from(new Set(validTargets));
    if (uniqueTargets.length === 0) continue;
    const isPrivate = !uniqueTargets.includes('GENERAL');
    const actionId = `ai_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (act.kind === 'task') {
      const alert: AlertItem = {
        id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        emisor: sourceMsg.emisor,
        destinatarios: uniqueTargets,
        asunto: act.title,
        prioridad: act.priority,
        sonido: 'alerta_corporativa',
        hora: formatTime12h(now),
        fecha_creacion: formatDate10(now),
        fecha_limite: act.dueDateTime || undefined,
        origen_ia: true,
        aceptado_por: null,
        atendido: false,
      };
      alerts.push(alert);
      newAlertsToRing.push(alert);
      alertsDirty = true;

      if (act.dueDateTime) {
        events.push({
          id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          fecha_hora: act.dueDateTime,
          descripcion: act.title,
          usuarios_asignados: uniqueTargets,
          completada: false,
          creado_por: sourceMsg.emisor,
          sonido: 'calendario_campana',
          notificado: false,
          origen_ia: true,
        });
        calDirty = true;
      }

      summaries.push({
        id: actionId,
        kind: 'task',
        title: act.title,
        targetUsers: uniqueTargets,
        createdBy: sourceMsg.emisor,
        when: act.dueDateTime || undefined,
        privateOnly: isPrivate,
      });
      notificationsToSend.push({
        users: isPrivate ? Array.from(new Set([sourceMsg.emisor, ...uniqueTargets])) : ['GENERAL'],
        summary: `Tarea "${act.title}" asignada a ${uniqueTargets.join(', ')}${act.dueDateTime ? ` (${act.dueDateTime})` : ''}.`,
        kind: 'alert',
      });
    } else if (act.kind === 'postit') {
      const recipients = uniqueTargets.filter((t) => t !== 'GENERAL');
      if (recipients.length === 0) continue;
      for (const targetName of recipients) {
        const freshUser = findUserByIdentifier(companyId, targetName);
        if (!freshUser) continue;
        freshUser.notas = freshUser.notas || [];
        freshUser.notas.push({
          id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          asunto: act.title,
          info: act.dueDateTime ? `${act.details}\n(${act.dueDateTime})` : act.details,
          fecha: formatDateTime12h(now),
          creado_por: sourceMsg.emisor,
          origen_ia: true,
        });
        saveUser(companyId, freshUser);
        broadcastToUser(companyId, freshUser.nombre, 'actualizar_notas', freshUser.notas);
      }
      summaries.push({
        id: actionId,
        kind: 'postit',
        title: act.title,
        targetUsers: recipients,
        createdBy: sourceMsg.emisor,
        when: act.dueDateTime || undefined,
        privateOnly: true,
      });
      notificationsToSend.push({
        users: Array.from(new Set([sourceMsg.emisor, ...recipients])),
        summary: `Post-it "${act.title}" guardado para ${recipients.join(', ')}.`,
        kind: 'info',
      });
    } else if (act.kind === 'calendar') {
      if (!act.dueDateTime) continue;
      events.push({
        id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        fecha_hora: act.dueDateTime,
        descripcion: act.title,
        usuarios_asignados: uniqueTargets,
        completada: false,
        creado_por: sourceMsg.emisor,
        sonido: 'calendario_campana',
        notificado: false,
        origen_ia: true,
      });
      calDirty = true;
      summaries.push({
        id: actionId,
        kind: 'calendar',
        title: act.title,
        targetUsers: uniqueTargets,
        createdBy: sourceMsg.emisor,
        when: act.dueDateTime,
        privateOnly: isPrivate,
      });
      notificationsToSend.push({
        users: isPrivate ? Array.from(new Set([sourceMsg.emisor, ...uniqueTargets])) : ['GENERAL'],
        summary: `Evento "${act.title}" agendado para ${act.dueDateTime}.`,
        kind: 'calendar',
      });
    } else if (act.kind === 'gym_routine' && gymEnabled && senderIsGymStaff) {
      const recipients = uniqueTargets.filter((t) => t !== 'GENERAL');
      if (recipients.length === 0) continue;
      const routines = loadJson<GymRoutine[]>(routinesPath, []);
      const desiredName = act.routineName || act.title;
      let routine = routines.find(
        (r) => r.titulo.trim().toLowerCase() === desiredName.trim().toLowerCase()
      );
      if (!routine) {
        routine = {
          id: `grut_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          titulo: desiredName,
          categoria: act.routineCategory || 'Fuerza',
          nivel: act.routineLevel || 'Intermedio',
          descripcion: act.details || desiredName,
          ejercicios: act.exercises || [],
          imagenes: [],
          creadoPor: sourceMsg.emisor,
          fechaCreacion: formatDate10(now),
        };
        routines.push(routine);
        saveJson(routinesPath, routines);
        gymDirty = true;
      }

      const members = loadJson<GymMembership[]>(membersPath, []);
      let membersChanged = false;
      for (const targetName of recipients) {
        const member = members.find(
          (m) =>
            sameUser(m.usuarioVinculado, targetName) || sameUser(m.nombre, targetName)
        );
        if (member) {
          member.rutinaIds = Array.isArray(member.rutinaIds) ? member.rutinaIds : [];
          if (!member.rutinaIds.includes(routine.id)) {
            member.rutinaIds.push(routine.id);
            membersChanged = true;
          }
        }
      }
      if (membersChanged) {
        saveJson(membersPath, members);
        gymDirty = true;
      }

      if (act.dueDateTime) {
        events.push({
          id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          fecha_hora: act.dueDateTime,
          descripcion: `Rutina: ${routine.titulo}`,
          usuarios_asignados: recipients,
          completada: false,
          creado_por: sourceMsg.emisor,
          sonido: 'calendario_campana',
          notificado: false,
          origen_ia: true,
          rutina_id: routine.id,
        });
        calDirty = true;
      }

      const alert: AlertItem = {
        id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        emisor: sourceMsg.emisor,
        destinatarios: recipients,
        asunto: `RUTINA: ${routine.titulo}`,
        prioridad: 'Media',
        sonido: 'alerta_corporativa',
        hora: formatTime12h(now),
        fecha_creacion: formatDate10(now),
        fecha_limite: act.dueDateTime || undefined,
        origen_ia: true,
        aceptado_por: null,
        atendido: false,
      };
      alerts.push(alert);
      newAlertsToRing.push(alert);
      alertsDirty = true;

      summaries.push({
        id: actionId,
        kind: 'gym_routine',
        title: routine.titulo,
        targetUsers: recipients,
        createdBy: sourceMsg.emisor,
        when: act.dueDateTime || undefined,
        privateOnly: true,
      });
      notificationsToSend.push({
        users: Array.from(new Set([sourceMsg.emisor, ...recipients])),
        summary: `Rutina "${routine.titulo}" asignada a ${recipients.join(', ')}.`,
        kind: 'info',
      });
    } else if (act.kind === 'gym_schedule' && gymEnabled && act.dueDateTime) {
      const recipients = uniqueTargets.filter((t) => t !== 'GENERAL');
      if (recipients.length === 0) continue;
      if (!senderIsGymStaff && !recipients.every((r) => sameUser(r, sourceMsg.emisor))) {
        continue;
      }
      const routines = loadJson<GymRoutine[]>(routinesPath, []);
      const desiredName = act.routineName || act.title;
      const routine = routines.find(
        (r) => r.titulo.trim().toLowerCase() === desiredName.trim().toLowerCase()
      );
      events.push({
        id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        fecha_hora: act.dueDateTime,
        descripcion: `Rutina: ${routine?.titulo || desiredName}`,
        usuarios_asignados: recipients,
        completada: false,
        creado_por: sourceMsg.emisor,
        sonido: 'calendario_campana',
        notificado: false,
        origen_ia: true,
        rutina_id: routine?.id,
      });
      calDirty = true;
      summaries.push({
        id: actionId,
        kind: 'gym_schedule',
        title: routine?.titulo || desiredName,
        targetUsers: recipients,
        createdBy: sourceMsg.emisor,
        when: act.dueDateTime,
        privateOnly: true,
      });
      notificationsToSend.push({
        users: Array.from(new Set([sourceMsg.emisor, ...recipients])),
        summary: `Horario de rutina "${routine?.titulo || desiredName}" agendado para ${act.dueDateTime}.`,
        kind: 'calendar',
      });
    }
  }

  if (alertsDirty) {
    saveJson(alertsPath, alerts);
    broadcastAlertsFiltered(companyId, alerts);
    for (const al of newAlertsToRing) {
      broadcastAlertSoundFiltered(companyId, al);
    }
  }
  if (calDirty) {
    saveJson(calPath, events);
    broadcastCalendarFiltered(companyId, events);
  }
  if (gymDirty) {
    broadcastGymState(companyId);
  }

  let updatedMsg = sourceMsg;
  if (summaries.length > 0) {
    const freshHistory = loadJson<ChatMessage[]>(chatPath, []);
    const targetMsg = freshHistory.find((m) => m.id === messageId);
    if (targetMsg) {
      targetMsg.aiActions = [...(targetMsg.aiActions || []), ...summaries];
      saveJson(chatPath, freshHistory);
      updatedMsg = targetMsg;
      broadcastChatEventFiltered(companyId, 'chat_mensaje_actualizado', targetMsg);
    }
    for (const note of notificationsToSend) {
      if (note.users.includes('GENERAL')) {
        broadcastToCompany(companyId, 'chat_ia_creado', {
          summary: note.summary,
          kind: note.kind,
        });
      } else {
        for (const u of note.users) {
          broadcastToUser(companyId, u, 'chat_ia_creado', {
            summary: note.summary,
            kind: note.kind,
          });
        }
      }
    }
  }

  return { actions: summaries, gymOnlyMode, message: updatedMsg };
}

app.get('/api/backup/export', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const companies = loadCompanies();
  const comp = companies.find((c) => c.id === companyId) || null;
  const users = loadCompanyUsers(companyId);
  const files: Record<string, unknown> = {};
  let totalRecords = users.length;
  let fileCount = 0;

  for (const relPath of BACKUP_SECTION_FILES) {
    try {
      const fullPath = getCompanyFile(companyId, relPath);
      if (!fs.existsSync(fullPath)) continue;
      const data = loadJson<unknown>(fullPath, null);
      if (data === null) continue;
      files[relPath] = data;
      fileCount += 1;
      if (Array.isArray(data)) {
        totalRecords += data.length;
      } else if (typeof data === 'object') {
        totalRecords += 1;
      }
    } catch {
      // Skip unreadable file
    }
  }

  const uploadsDir = getCompanyUploadsDir(companyId);
  const uploads: Array<{ filename: string; size: number; url: string }> = [];
  let uploadsTotalBytes = 0;
  try {
    const entries = fs.readdirSync(uploadsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.isSymbolicLink()) continue;
      const safeName = path.basename(entry.name);
      const stat = fs.statSync(resolveInside(uploadsDir, safeName));
      uploads.push({
        filename: safeName,
        size: stat.size,
        url: `/api/uploads/${encodeURIComponent(companyId)}/${encodeURIComponent(safeName)}`,
      });
      uploadsTotalBytes += stat.size;
    }
  } catch {
    // Ignore unreadable uploads directory
  }

  res.json({
    ok: true,
    format: 'cistek-backup-v1',
    exportedAt: new Date().toISOString(),
    host: os.hostname(),
    appVersion: getAppPackageVersion(),
    companyId,
    company: comp,
    users,
    files,
    uploads,
    stats: { fileCount, totalRecords, uploadsCount: uploads.length, uploadsTotalBytes },
  });
});

app.post('/api/backup/restore', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const role = req.auth!.role!;
  const body = req.body as {
    format?: string;
    company?: Record<string, unknown> | null;
    users?: unknown[];
    files?: Record<string, unknown>;
  };

  if (!body || body.format !== 'cistek-backup-v1') {
    res.status(400).json({ error: 'Formato de respaldo no válido.' });
    return;
  }

  const incomingFiles =
    body.files && typeof body.files === 'object' && !Array.isArray(body.files)
      ? body.files
      : {};

  for (const relPath of Object.keys(incomingFiles)) {
    if (!BACKUP_SECTION_FILES.has(relPath)) {
      res.status(400).json({ error: `Archivo de respaldo no permitido: ${relPath}` });
      return;
    }
  }

  // Save a safety copy of current state before overwriting
  const preRestoreName = `.pre_restore_${Date.now()}.json`;
  const preRestorePath = getCompanyFile(companyId, `logs/${preRestoreName}`);
  try {
    const prevFiles: Record<string, unknown> = {};
    for (const relPath of BACKUP_SECTION_FILES) {
      const fp = getCompanyFile(companyId, relPath);
      if (fs.existsSync(fp)) prevFiles[relPath] = loadJson<unknown>(fp, null);
    }
    saveJson(preRestorePath, {
      format: 'cistek-backup-v1',
      exportedAt: new Date().toISOString(),
      companyId,
      company: loadCompanies().find((c) => c.id === companyId) || null,
      users: loadCompanyUsers(companyId),
      files: prevFiles,
    });
  } catch {
    // Continue even if safety snapshot fails
  }

  if (body.company && typeof body.company === 'object' && !Array.isArray(body.company)) {
    const companies = loadCompanies();
    const idx = companies.findIndex((c) => c.id === companyId);
    if (idx >= 0) {
      const current = companies[idx];
      const src = body.company as Partial<CompanyRecord>;
      companies[idx] = {
        ...current,
        nombre: typeof src.nombre === 'string' && src.nombre.trim() ? src.nombre.trim() : current.nombre,
        rfc: typeof src.rfc === 'string' ? src.rfc : current.rfc,
        fiscal: src.fiscal && typeof src.fiscal === 'object' ? src.fiscal : current.fiscal,
        correo: typeof src.correo === 'string' && src.correo.trim() ? src.correo.trim() : current.correo,
        // Never allow non-master restores to alter billing/license status or modules
        vencimiento: companyId === 'master' && role === 'creador' && typeof src.vencimiento === 'string' ? src.vencimiento : current.vencimiento,
        status: companyId === 'master' && role === 'creador' && (src.status === 'activo' || src.status === 'inactivo') ? src.status : current.status,
      };
      saveCompanies(companies);
    }
  }

  let restoredUsers = 0;
  if (Array.isArray(body.users)) {
    const canRestoreCreator = companyId === 'master' && role === 'creador';
    for (const rawUser of body.users) {
      if (!rawUser || typeof rawUser !== 'object' || Array.isArray(rawUser)) continue;
      const u = rawUser as Partial<UserRecord>;
      if (typeof u.nombre !== 'string' || !u.nombre.trim()) continue;
      if (typeof u.passwordHash !== 'string' || !u.passwordHash.trim()) continue;
      const safeRole: UserRole =
        u.role === 'creador'
          ? canRestoreCreator
            ? 'creador'
            : 'admin'
          : u.role === 'admin' || u.role === 'usuario/ventas' || u.role === 'user'
          ? u.role
          : 'user';
      const normalizedUser: UserRecord = {
        id: typeof u.id === 'string' && u.id.trim() ? u.id : `usr_${Date.now()}_${restoredUsers}`,
        nombre: u.nombre.trim(),
        nombreCompleto: typeof u.nombreCompleto === 'string' ? u.nombreCompleto : undefined,
        correo: typeof u.correo === 'string' ? u.correo.trim() : '',
        passwordHash: u.passwordHash,
        role: safeRole,
        telefono: typeof u.telefono === 'string' ? u.telefono : undefined,
        direccion: typeof u.direccion === 'string' ? u.direccion : undefined,
        status: u.status === 'baja' ? 'baja' : 'activo',
        modulos: u.modulos && typeof u.modulos === 'object' ? u.modulos : {
          archivos: false,
          punto_venta: false,
          restaurante: false,
          contabilidad: false,
          configuracion: false,
        },
        notas: Array.isArray(u.notas) ? u.notas : [],
        prefs: u.prefs && typeof u.prefs === 'object' ? u.prefs : {},
      };
      saveUser(companyId, normalizedUser);
      restoredUsers += 1;
    }
  }

  let restoredFiles = 0;
  for (const [relPath, data] of Object.entries(incomingFiles)) {
    if (data === null || data === undefined) continue;
    saveJson(getCompanyFile(companyId, relPath), data);
    restoredFiles += 1;
  }

  appendAudit(
    companyId,
    username,
    'Restauración de Respaldo',
    `Restauró ${restoredFiles} archivo(s) y ${restoredUsers} usuario(s). Copia previa: ${preRestoreName}`
  );
  broadcastToCompany(companyId, 'backup_restaurado', {
    restoredBy: username,
    restoredAt: new Date().toISOString(),
  });

  res.json({
    ok: true,
    restoredFiles,
    restoredUsers,
    preRestoreBackup: preRestoreName,
  });
});

function getLocalNetworkUrls(): { port: number; lanUrls: string[]; tailscaleUrls: string[] } {
  const nets = os.networkInterfaces();
  const port = Number(process.env.PORT || 3000);
  const lanUrls: string[] = [];
  const tailscaleUrls: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        const url = `http://${net.address}:${port}`;
        const m = net.address.match(/^(\d{1,3})\.(\d{1,3})\./);
        const isTs =
          Boolean(m && Number(m[1]) === 100 && Number(m[2]) >= 64 && Number(m[2]) <= 127) ||
          /tailscale/i.test(name);
        if (isTs) {
          if (!tailscaleUrls.includes(url)) tailscaleUrls.push(url);
        } else {
          if (!lanUrls.includes(url)) lanUrls.push(url);
        }
      }
    }
  }
  return { port, lanUrls, tailscaleUrls };
}

function validateRemoteServerUrl(raw: string): URL {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Debes indicar la dirección del servidor de origen.');
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    throw new Error('La dirección del servidor de origen no es válida.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten direcciones HTTP o HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === '0.0.0.0' ||
    host.startsWith('169.254.')
  ) {
    throw new Error('Dirección no permitida por seguridad.');
  }
  return parsed;
}

app.get('/api/server/status', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const companies = loadCompanies();
  const comp = companies.find((c) => c.id === companyId) || null;
  const netInfo = getLocalNetworkUrls();
  const uploadsDir = getCompanyUploadsDir(companyId);
  let uploadsCount = 0;
  let uploadsSizeBytes = 0;
  try {
    const entries = fs.readdirSync(uploadsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.isSymbolicLink()) continue;
      uploadsCount += 1;
    }
    uploadsSizeBytes = getDirSizeBytes(uploadsDir);
  } catch {
    // ignore
  }
  let jsonFilesCount = 0;
  for (const relPath of BACKUP_SECTION_FILES) {
    try {
      if (fs.existsSync(getCompanyFile(companyId, relPath))) jsonFilesCount += 1;
    } catch {
      // ignore
    }
  }
  res.json({
    ok: true,
    host: os.hostname(),
    port: netInfo.port,
    lanUrls: netInfo.lanUrls,
    tailscaleUrls: netInfo.tailscaleUrls,
    connectedClients: wss.clients.size,
    version: getAppPackageVersion(),
    companyId,
    companyName: comp?.nombre || companyId,
    companiesCount: companies.length,
    uploadsCount,
    uploadsSizeBytes,
    jsonFilesCount,
  });
});

app.post('/api/server/promote-from-remote', requireAdmin, async (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const role = req.auth!.role!;
  const body = (req.body || {}) as {
    sourceUrl?: string;
    sourceToken?: string;
    includeUploads?: boolean;
  };

  let parsedOrigin: URL;
  try {
    parsedOrigin = validateRemoteServerUrl(body.sourceUrl || '');
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  const origin = parsedOrigin.origin;
  const sourceToken = (body.sourceToken || extractBearerToken(req) || '').trim();
  if (!sourceToken) {
    res.status(400).json({ error: 'Se requiere sesión válida (token) en el servidor de origen.' });
    return;
  }

  const isNgrok = /\.ngrok(-free)?\.(dev|app|io)$/i.test(parsedOrigin.hostname);
  const reqHeaders: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${sourceToken}`,
    ...(isNgrok ? { 'ngrok-skip-browser-warning': 'true' } : {}),
  };

  let backupPayload: {
    format?: string;
    companyId?: string;
    company?: Record<string, unknown> | null;
    users?: unknown[];
    files?: Record<string, unknown>;
    uploads?: Array<{ filename: string; size?: number; url?: string }>;
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    let exportRes: Response;
    try {
      exportRes = await fetch(`${origin}/api/backup/export`, {
        method: 'GET',
        headers: reqHeaders,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!exportRes.ok) {
      const errText = await exportRes.text().catch(() => '');
      const statusMsg =
        exportRes.status === 401 || exportRes.status === 403
          ? 'El servidor de origen rechazó la autorización. Inicia sesión como Administrador en el servidor de origen o pega su token de acceso.'
          : `El servidor de origen respondió con error HTTP ${exportRes.status}.`;
      res.status(502).json({ error: statusMsg, detail: errText.slice(0, 200) });
      return;
    }

    backupPayload = (await exportRes.json()) as typeof backupPayload;
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? `Tiempo agotado al conectar con ${origin}.`
        : `No se pudo conectar al servidor de origen (${origin}): ${(err as Error).message}`;
    res.status(502).json({ error: msg });
    return;
  }

  if (!backupPayload || backupPayload.format !== 'cistek-backup-v1') {
    res.status(502).json({ error: 'El respaldo recibido del servidor de origen no tiene un formato válido.' });
    return;
  }

  // Save safety backup locally before overwriting
  const prePromoteName = `.pre_promote_${Date.now()}.json`;
  const prePromotePath = getCompanyFile(companyId, `logs/${prePromoteName}`);
  try {
    const prevFiles: Record<string, unknown> = {};
    for (const relPath of BACKUP_SECTION_FILES) {
      const fp = getCompanyFile(companyId, relPath);
      if (fs.existsSync(fp)) prevFiles[relPath] = loadJson<unknown>(fp, null);
    }
    saveJson(prePromotePath, {
      format: 'cistek-backup-v1',
      exportedAt: new Date().toISOString(),
      companyId,
      company: loadCompanies().find((c) => c.id === companyId) || null,
      users: loadCompanyUsers(companyId),
      files: prevFiles,
    });
  } catch {
    // Continue even if local snapshot fails
  }

  // Restore company metadata safely
  if (backupPayload.company && typeof backupPayload.company === 'object' && !Array.isArray(backupPayload.company)) {
    const companies = loadCompanies();
    const idx = companies.findIndex((c) => c.id === companyId);
    if (idx >= 0) {
      const current = companies[idx];
      const src = backupPayload.company as Partial<CompanyRecord>;
      companies[idx] = {
        ...current,
        nombre: typeof src.nombre === 'string' && src.nombre.trim() ? src.nombre.trim() : current.nombre,
        rfc: typeof src.rfc === 'string' ? src.rfc : current.rfc,
        fiscal: src.fiscal && typeof src.fiscal === 'object' ? src.fiscal : current.fiscal,
        correo: typeof src.correo === 'string' && src.correo.trim() ? src.correo.trim() : current.correo,
        vencimiento:
          companyId === 'master' && role === 'creador' && typeof src.vencimiento === 'string'
            ? src.vencimiento
            : current.vencimiento,
        status:
          companyId === 'master' && role === 'creador' && (src.status === 'activo' || src.status === 'inactivo')
            ? src.status
            : current.status,
      };
      saveCompanies(companies);
    }
  }

  // Restore users safely
  let restoredUsers = 0;
  if (Array.isArray(backupPayload.users)) {
    const canRestoreCreator = companyId === 'master' && role === 'creador';
    for (const rawUser of backupPayload.users) {
      if (!rawUser || typeof rawUser !== 'object' || Array.isArray(rawUser)) continue;
      const u = rawUser as Partial<UserRecord>;
      if (typeof u.nombre !== 'string' || !u.nombre.trim()) continue;
      if (typeof u.passwordHash !== 'string' || !u.passwordHash.trim()) continue;
      const safeRole: UserRole =
        u.role === 'creador'
          ? canRestoreCreator
            ? 'creador'
            : 'admin'
          : u.role === 'admin' || u.role === 'usuario/ventas' || u.role === 'user'
          ? u.role
          : 'user';
      saveUser(companyId, {
        id: typeof u.id === 'string' && u.id.trim() ? u.id : `usr_${Date.now()}_${restoredUsers}`,
        nombre: u.nombre.trim(),
        nombreCompleto: typeof u.nombreCompleto === 'string' ? u.nombreCompleto : undefined,
        correo: typeof u.correo === 'string' ? u.correo.trim() : '',
        passwordHash: u.passwordHash,
        role: safeRole,
        telefono: typeof u.telefono === 'string' ? u.telefono : undefined,
        direccion: typeof u.direccion === 'string' ? u.direccion : undefined,
        status: u.status === 'baja' ? 'baja' : 'activo',
        modulos:
          u.modulos && typeof u.modulos === 'object'
            ? u.modulos
            : {
                archivos: false,
                punto_venta: false,
                restaurante: false,
                contabilidad: false,
                configuracion: false,
              },
        notas: Array.isArray(u.notas) ? u.notas : [],
        prefs: u.prefs && typeof u.prefs === 'object' ? u.prefs : {},
      });
      restoredUsers += 1;
    }
  }

  // Restore allowed JSON files
  let restoredFiles = 0;
  const incomingFiles =
    backupPayload.files && typeof backupPayload.files === 'object' && !Array.isArray(backupPayload.files)
      ? backupPayload.files
      : {};
  for (const [relPath, data] of Object.entries(incomingFiles)) {
    if (!BACKUP_SECTION_FILES.has(relPath)) continue;
    if (data === null || data === undefined) continue;
    saveJson(getCompanyFile(companyId, relPath), data);
    restoredFiles += 1;
  }

  // Pull active uploaded files (Almacén, logos, product images, etc.)
  const remoteCid = sanitizeIdentifier(String(backupPayload.companyId || companyId));
  const localUploadsDir = getCompanyUploadsDir(companyId);
  const candidateFiles = new Set<string>();
  if (Array.isArray(backupPayload.uploads)) {
    for (const item of backupPayload.uploads) {
      if (item && typeof item.filename === 'string' && item.filename.trim()) {
        candidateFiles.add(path.basename(item.filename.trim()));
      }
    }
  }
  const almacen = incomingFiles['config/almacen.json'];
  if (Array.isArray(almacen)) {
    for (const folder of almacen) {
      const archivos = (folder as { archivos?: Array<{ filename?: string }> })?.archivos;
      if (Array.isArray(archivos)) {
        for (const f of archivos) {
          if (f && typeof f.filename === 'string' && f.filename.trim()) {
            candidateFiles.add(path.basename(f.filename.trim()));
          }
        }
      }
    }
  }

  let downloadedUploads = 0;
  let failedUploads = 0;
  if (body.includeUploads !== false && candidateFiles.size > 0) {
    const maxFiles = 500;
    const maxFileBytes = 100 * 1024 * 1024;
    let processed = 0;
    for (const rawName of candidateFiles) {
      if (processed >= maxFiles) break;
      processed += 1;
      const safeName = path.basename(rawName);
      if (!safeName || safeName === '.' || safeName === '..') continue;
      let destPath: string;
      try {
        destPath = resolveInside(localUploadsDir, safeName);
      } catch {
        failedUploads += 1;
        continue;
      }
      const fileUrl = `${origin}/api/uploads/${encodeURIComponent(remoteCid)}/${encodeURIComponent(safeName)}?t=${encodeURIComponent(sourceToken)}`;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        let fileRes: Response;
        try {
          fileRes = await fetch(fileUrl, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${sourceToken}`,
              ...(isNgrok ? { 'ngrok-skip-browser-warning': 'true' } : {}),
            },
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
        if (!fileRes.ok) {
          failedUploads += 1;
          continue;
        }
        const contentLen = Number(fileRes.headers.get('content-length') || 0);
        if (contentLen > maxFileBytes) {
          failedUploads += 1;
          continue;
        }
        const arrayBuf = await fileRes.arrayBuffer();
        if (arrayBuf.byteLength > maxFileBytes) {
          failedUploads += 1;
          continue;
        }
        const tmpPath = `${destPath}.${Date.now()}.tmp`;
        fs.writeFileSync(tmpPath, Buffer.from(arrayBuf));
        fs.renameSync(tmpPath, destPath);
        downloadedUploads += 1;
      } catch {
        failedUploads += 1;
      }
    }
  }

  const netInfo = getLocalNetworkUrls();
  appendAudit(
    companyId,
    username,
    'Promoción a Servidor',
    `Equipo convertido en servidor jalando datos desde ${origin}: ${restoredFiles} JSON, ${restoredUsers} usuario(s), ${downloadedUploads} archivo(s) de Almacén${failedUploads ? ` (${failedUploads} omitidos)` : ''}.`
  );
  broadcastToCompany(companyId, 'backup_restaurado', {
    restoredBy: username,
    restoredAt: new Date().toISOString(),
  });

  res.json({
    ok: true,
    sourceOrigin: origin,
    restoredFiles,
    restoredUsers,
    downloadedUploads,
    failedUploads,
    prePromoteBackup: prePromoteName,
    localServerInfo: {
      host: os.hostname(),
      port: netInfo.port,
      lanUrls: netInfo.lanUrls,
      tailscaleUrls: netInfo.tailscaleUrls,
      version: getAppPackageVersion(),
    },
  });
});

// ==========================================
// CHAT
// ==========================================
app.get('/api/chat/history', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const conv = String(req.query.conversacion || 'GENERAL');
  const offset = Math.max(0, Number(req.query.offset || 0));
  const limit = 20;

  const history = loadJson<ChatMessage[]>(getCompanyFile(companyId, 'chat_logs/memoria.json'), []);
  const msgs = history
    .filter((m) => {
      if ((m.oculto_para || []).some((u) => sameUser(u, username))) return false;
      if (conv === 'GENERAL') return m.destino === 'GENERAL';
      return (
        (sameUser(m.emisor, username) && sameUser(m.destino, conv)) ||
        (sameUser(m.emisor, conv) && sameUser(m.destino, username))
      );
    })
    .map((m) => filterChatMessageForUser(m, username));
  const total = msgs.length;
  const sliceStart = Math.max(0, total - offset - limit);
  const sliceEnd = Math.max(0, total - offset);
  res.json({ conversacion: conv, mensajes: msgs.slice(sliceStart, sliceEnd), offset, total });
});

app.post('/api/chat/send', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const {
    destino,
    mensaje,
    tipo,
    audioUrl,
    fileUrl,
    fileName,
    fileMime,
    replyTo,
    forwarded,
    clientTxId,
    enableAi,
  } = req.body as {
    destino?: string;
    mensaje?: string;
    tipo?: 'text' | 'audio' | 'image' | 'file';
    audioUrl?: string;
    fileUrl?: string;
    fileName?: string;
    fileMime?: string;
    replyTo?: ChatReplyRef;
    forwarded?: boolean;
    clientTxId?: string;
    enableAi?: boolean;
  };
  const resolvedTipo: ChatMessage['tipo'] =
    tipo === 'audio'
      ? 'audio'
      : tipo === 'image'
      ? 'image'
      : tipo === 'file'
      ? 'file'
      : 'text';
  if (!destino || (!mensaje?.trim() && !audioUrl && !fileUrl)) {
    res.status(400).json({ error: 'Mensaje vacío' });
    return;
  }

  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  if (clientTxId) {
    const existing = history.find(
      (m) => m.clientTxId === clientTxId && sameUser(m.emisor, username)
    );
    if (existing) {
      res.json(filterChatMessageForUser(existing, username));
      return;
    }
  }

  const cleanReply: ChatReplyRef | undefined =
    replyTo && replyTo.id && replyTo.emisor
      ? {
          id: String(replyTo.id).slice(0, 120),
          emisor: String(replyTo.emisor).slice(0, 120),
          mensaje: String(replyTo.mensaje || '').slice(0, 180),
          tipo: replyTo.tipo,
        }
      : undefined;

  const fallbackText =
    resolvedTipo === 'audio'
      ? 'Nota de voz'
      : resolvedTipo === 'image'
      ? 'Imagen'
      : resolvedTipo === 'file'
      ? fileName || 'Archivo adjunto'
      : '';

  const now = new Date();
  const msg: ChatMessage = {
    id: `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    clientTxId: clientTxId?.trim() || undefined,
    ts: Math.floor(Date.now() / 1000),
    emisor: username,
    destino,
    mensaje: (mensaje || '').trim() || fallbackText,
    tipo: resolvedTipo,
    audioUrl: resolvedTipo === 'audio' ? audioUrl : undefined,
    fileUrl: resolvedTipo === 'image' || resolvedTipo === 'file' ? fileUrl : undefined,
    fileName: fileName ? String(fileName).slice(0, 200) : undefined,
    fileMime: fileMime ? String(fileMime).slice(0, 120) : undefined,
    replyTo: cleanReply,
    forwarded: forwarded ? true : undefined,
    hora: formatTime12h(now),
    fecha: formatDate10(now),
    leido: false,
    oculto_para: [],
  };

  history.push(msg);
  saveJson(p, history);
  broadcastChatEventFiltered(companyId, 'recibir_mensaje_chat', msg);
  res.json(msg);

  const trimmed = msg.mensaje.trim();
  if (
    msg.tipo === 'text' &&
    !msg.forwarded &&
    enableAi !== false &&
    trimmed.length >= 8 &&
    trimmed.split(/\s+/).length >= 2
  ) {
    void applyAiChatPlanForMessage(companyId, msg.id).catch((err: unknown) => {
      const code = (err as { code?: string })?.code;
      const noticeKey = `${companyId}:${username}:${code === 'NO_GEMINI_KEY' ? 'nokey' : 'err'}`;
      const last = aiNoticeSentAt.get(noticeKey) || 0;
      const cooldownMs = code === 'NO_GEMINI_KEY' ? 30 * 60_000 : 60_000;
      if (Date.now() - last > cooldownMs) {
        aiNoticeSentAt.set(noticeKey, Date.now());
        broadcastToUser(companyId, username, 'chat_ia_aviso', {
          message:
            code === 'NO_GEMINI_KEY'
              ? 'El planificador automático de chat con IA no está disponible en este servidor.'
              : 'No se pudo analizar el mensaje con IA en este momento.',
        });
      }
    });
  }
});

app.post('/api/chat/react', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { messageId, emoji } = req.body as { messageId?: string; emoji?: string };
  const cleanEmoji = String(emoji || '').trim().slice(0, 12);
  if (!messageId?.trim() || !cleanEmoji) {
    res.status(400).json({ error: 'messageId y emoji requeridos' });
    return;
  }
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  const target = history.find((m) => m.id === messageId.trim());
  if (!target || target.deletedForAll) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
    return;
  }
  if (!canUserSeeChatMessage(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a este mensaje' });
    return;
  }
  const reactions: Record<string, string[]> = { ...(target.reactions || {}) };
  const existingUsers = new Set(reactions[cleanEmoji] || []);
  if (existingUsers.has(username)) {
    existingUsers.delete(username);
  } else {
    existingUsers.add(username);
  }
  if (existingUsers.size > 0) {
    reactions[cleanEmoji] = Array.from(existingUsers);
  } else {
    delete reactions[cleanEmoji];
  }
  target.reactions = Object.keys(reactions).length > 0 ? reactions : undefined;
  saveJson(p, history);
  broadcastChatEventFiltered(companyId, 'chat_mensaje_actualizado', target);
  res.json(filterChatMessageForUser(target, username));
});

app.patch('/api/chat/message/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { mensaje } = req.body as { mensaje?: string };
  const cleanText = String(mensaje || '').trim();
  if (!cleanText) {
    res.status(400).json({ error: 'El mensaje no puede estar vacío' });
    return;
  }
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  const target = history.find((m) => m.id === req.params.id);
  if (!target || target.deletedForAll) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
    return;
  }
  if (!sameUser(target.emisor, username)) {
    res.status(403).json({ error: 'Solo puedes editar tus propios mensajes' });
    return;
  }
  target.mensaje = cleanText;
  target.editedAt = formatTime12h(new Date());
  saveJson(p, history);
  broadcastChatEventFiltered(companyId, 'chat_mensaje_actualizado', target);
  res.json(filterChatMessageForUser(target, username));
});

app.post('/api/chat/pin/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  const target = history.find((m) => m.id === req.params.id);
  if (!target || target.deletedForAll) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
    return;
  }
  if (!canUserSeeChatMessage(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a este mensaje' });
    return;
  }
  const nextPinned = !target.pinned;
  const isSameConv = (m: ChatMessage) => {
    if (target.destino === 'GENERAL') return m.destino === 'GENERAL';
    return (
      (sameUser(m.emisor, target.emisor) && sameUser(m.destino, target.destino)) ||
      (sameUser(m.emisor, target.destino) && sameUser(m.destino, target.emisor))
    );
  };
  const updatedOthers: ChatMessage[] = [];
  if (nextPinned) {
    for (const m of history) {
      if (m.id !== target.id && m.pinned && isSameConv(m)) {
        m.pinned = false;
        updatedOthers.push(m);
      }
    }
  }
  target.pinned = nextPinned;
  saveJson(p, history);
  for (const other of updatedOthers) {
    broadcastChatEventFiltered(companyId, 'chat_mensaje_actualizado', other);
  }
  broadcastChatEventFiltered(companyId, 'chat_mensaje_actualizado', target);
  res.json(filterChatMessageForUser(target, username));
});

app.post('/api/chat/analyze-message', requireUserAuth, async (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { messageId } = req.body as { messageId?: string };
  if (!messageId?.trim()) {
    res.status(400).json({ error: 'messageId requerido' });
    return;
  }

  const history = loadJson<ChatMessage[]>(getCompanyFile(companyId, 'chat_logs/memoria.json'), []);
  const target = history.find((m) => m.id === messageId.trim());
  if (!target) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
    return;
  }
  if (!canUserSeeChatMessage(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a este mensaje' });
    return;
  }

  try {
    const result = await applyAiChatPlanForMessage(companyId, target.id);
    res.json({
      ok: true,
      actions: result.actions,
      gymOnlyMode: result.gymOnlyMode,
      message: filterChatMessageForUser(result.message, username),
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'NO_GEMINI_KEY') {
      res.status(503).json({ error: 'El planificador IA no está disponible en este servidor.' });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'No se pudo analizar el mensaje con IA.',
    });
  }
});

app.post('/api/chat/read', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { conversacion } = req.body as { conversacion?: string };
  if (!conversacion) {
    res.json({ ok: true });
    return;
  }
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  let mod = false;
  for (const m of history) {
    if (conversacion === 'GENERAL') {
      if (m.destino === 'GENERAL' && m.emisor !== username && !m.leido) {
        m.leido = true;
        mod = true;
      }
    } else if (m.emisor === conversacion && m.destino === username && !m.leido) {
      m.leido = true;
      mod = true;
    }
  }
  if (mod) {
    saveJson(p, history);
    if (conversacion === 'GENERAL') {
      broadcastToCompany(companyId, 'chat_leido', { conversacion: 'GENERAL', lector: username });
    } else {
      broadcastToUser(companyId, conversacion, 'chat_leido', { conversacion: username, lector: username });
    }
  }
  res.json({ ok: true });
});

app.delete('/api/chat/message/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const scope = String(req.query.scope || 'all');
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  const target = history.find((m) => m.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Mensaje no encontrado' });
    return;
  }
  if (scope === 'me') {
    if (!canUserSeeChatMessage(target, username)) {
      res.status(403).json({ error: 'No tienes acceso a este mensaje' });
      return;
    }
    const hidden = new Set(target.oculto_para || []);
    hidden.add(username);
    target.oculto_para = Array.from(hidden);
    saveJson(p, history);
    res.json({ ok: true, scope: 'me', id: target.id });
    return;
  }
  if (!sameUser(target.emisor, username)) {
    res.status(403).json({ error: 'Solo puedes eliminar para todos tus propios mensajes' });
    return;
  }
  target.deletedForAll = true;
  target.mensaje = 'Se eliminó este mensaje';
  target.tipo = 'text';
  target.audioUrl = undefined;
  target.fileUrl = undefined;
  target.fileName = undefined;
  target.fileMime = undefined;
  target.reactions = undefined;
  target.pinned = false;
  target.aiActions = undefined;
  saveJson(p, history);
  broadcastChatEventFiltered(companyId, 'chat_mensaje_actualizado', target);
  res.json({ ok: true, scope: 'all', message: filterChatMessageForUser(target, username) });
});

app.post('/api/chat/clear-private', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { otro_usuario } = req.body as { otro_usuario?: string };
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []);
  const updated: ChatMessage[] = [];
  for (const m of history) {
    if (
      (m.emisor === username && m.destino === otro_usuario) ||
      (m.emisor === otro_usuario && m.destino === username)
    ) {
      const hidden = new Set(m.oculto_para || []);
      hidden.add(username);
      m.oculto_para = Array.from(hidden);
      if (!otro_usuario || !hidden.has(otro_usuario)) updated.push(m);
    } else {
      updated.push(m);
    }
  }
  saveJson(p, updated);
  res.json({ ok: true });
});

app.post('/api/chat/clear-general', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'chat_logs/memoria.json');
  const history = loadJson<ChatMessage[]>(p, []).filter((m) => m.destino !== 'GENERAL');
  saveJson(p, history);
  const audit = appendAudit(companyId, username, 'Mantenimiento Chat', 'Vació el historial del Chat General.');
  broadcastToCompany(companyId, 'fuerza_recarga_chat', { conversacion: 'GENERAL' });
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ ok: true });
});

// ==========================================
// CALENDAR
// ==========================================
app.post('/api/calendar', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { fecha_hora, descripcion, usuarios_asignados, sonido, clientTxId } =
    req.body as Partial<CalendarEvent>;
  if (!fecha_hora || !descripcion?.trim()) {
    res.status(400).json({ error: 'Fecha y descripción requeridas' });
    return;
  }
  const p = getCompanyFile(companyId, 'scheduled/prog.json');
  const events = loadJson<CalendarEvent[]>(p, []);
  if (clientTxId && events.some((e) => e.clientTxId === clientTxId)) {
    res.json(events.filter((e) => canUserSeeCalendarEvent(e, username)));
    return;
  }
  events.push({
    id: `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    clientTxId: clientTxId?.trim() || undefined,
    fecha_hora,
    descripcion: descripcion.trim(),
    usuarios_asignados:
      usuarios_asignados && usuarios_asignados.length > 0 ? usuarios_asignados : [username],
    completada: false,
    creado_por: username,
    sonido: sonido || 'calendario_campana',
    notificado: false,
  });
  saveJson(p, events);
  broadcastCalendarFiltered(companyId, events);
  const createdEvt = events[events.length - 1];
  recordAudit(
    companyId,
    req,
    username,
    'Crea Evento Calendario',
    `"${createdEvt.descripcion}" · Fecha/Hora: ${createdEvt.fecha_hora} · Asignado a: ${createdEvt.usuarios_asignados.join(', ')}`,
    { modulo: 'calendario', tipo: 'crear', entidad: createdEvt.descripcion }
  );
  res.json(events.filter((e) => canUserSeeCalendarEvent(e, username)));
});

app.patch('/api/calendar/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { fecha_hora, descripcion, completada, sonido, usuarios_asignados } =
    req.body as Partial<CalendarEvent>;
  const p = getCompanyFile(companyId, 'scheduled/prog.json');
  const events = loadJson<CalendarEvent[]>(p, []);
  const target = events.find((e) => e.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Evento no encontrado' });
    return;
  }
  if (!canUserSeeCalendarEvent(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a este evento privado' });
    return;
  }
  if (fecha_hora !== undefined) {
    target.fecha_hora = fecha_hora;
    target.notificado = false;
  }
  if (descripcion !== undefined) target.descripcion = descripcion.trim();
  if (completada !== undefined) {
    target.completada = completada;
    target.completado_ts = completada ? Date.now() : undefined;
  }
  if (sonido !== undefined) target.sonido = sonido;
  if (usuarios_asignados !== undefined && usuarios_asignados.length > 0) {
    target.usuarios_asignados = usuarios_asignados;
  }
  saveJson(p, events);
  broadcastCalendarFiltered(companyId, events);
  res.json(events.filter((e) => canUserSeeCalendarEvent(e, username)));
});

app.delete('/api/calendar/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'scheduled/prog.json');
  const all = loadJson<CalendarEvent[]>(p, []);
  const target = all.find((e) => e.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Evento no encontrado' });
    return;
  }
  if (!canUserSeeCalendarEvent(target, username)) {
    res.status(403).json({ error: 'No tienes acceso a este evento privado' });
    return;
  }
  const events = all.filter((e) => e.id !== req.params.id);
  saveJson(p, events);
  broadcastCalendarFiltered(companyId, events);
  recordAudit(
    companyId,
    req,
    username,
    'Elimina Evento Calendario',
    `Eliminó "${target.descripcion}" (Programado: ${target.fecha_hora})`,
    { modulo: 'calendario', tipo: 'eliminar', entidad: target.descripcion }
  );
  res.json(events.filter((e) => canUserSeeCalendarEvent(e, username)));
});

// ==========================================
// FILES STORAGE (ALMACÉN)
// ==========================================
app.get('/api/files/folders', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'config/almacen.json');
  const folders = loadJson<StorageFolder[]>(p, []);
  res.json(filterVisibleFolders(folders, username));
});

app.get('/api/files/quota', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const comp = loadCompanies().find((c) => c.id === companyId);
  const limitMb = Number(comp?.almacenaje ?? 0);
  const unlimited = limitMb <= 0;
  const limitBytes = unlimited ? 0 : limitMb * 1024 * 1024;
  const usedBytes =
    getDirSizeBytes(getCompanyDir(companyId)) + getDirSizeBytes(getCompanyUploadsDir(companyId));
  const remainingBytes = unlimited ? Number.MAX_SAFE_INTEGER : Math.max(0, limitBytes - usedBytes);
  const pricing = loadStoragePricing();
  const allReqs = loadJson<StorageQuotaRequestRecord[]>(STORAGE_REQUESTS_FILE, []);
  const requests =
    actor?.role === 'creador'
      ? allReqs.slice().reverse()
      : isAdm
        ? allReqs.filter((r) => r.companyId === companyId).slice().reverse()
        : allReqs.filter((r) => r.companyId === companyId && sameUser(r.usuario, username)).slice().reverse();

  res.json({
    usedBytes,
    limitMb,
    limitBytes,
    remainingBytes,
    unlimited,
    pricing,
    requests,
  });
});

app.post('/api/files/quota-config', requireAdmin, (req: AuthedRequest, res) => {
  const { pricePerGbMxn, advisorName, advisorPhone, advisorEmail } = (req.body || {}) as Partial<StorageQuotaPricing>;
  const current = loadStoragePricing();
  const next: StorageQuotaPricing = {
    pricePerGbMxn:
      pricePerGbMxn !== undefined && Number.isFinite(Number(pricePerGbMxn)) && Number(pricePerGbMxn) >= 0
        ? Number(Number(pricePerGbMxn).toFixed(2))
        : current.pricePerGbMxn,
    advisorName: typeof advisorName === 'string' && advisorName.trim() ? advisorName.trim().slice(0, 120) : current.advisorName,
    advisorPhone: typeof advisorPhone === 'string' && advisorPhone.trim() ? advisorPhone.trim().slice(0, 40) : current.advisorPhone,
    advisorEmail: typeof advisorEmail === 'string' && advisorEmail.trim() ? advisorEmail.trim().slice(0, 120) : current.advisorEmail,
  };
  saveJson(STORAGE_PRICING_FILE, next);
  res.json(next);
});

app.post('/api/files/quota-request', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { gbSolicitados, nota } = (req.body || {}) as { gbSolicitados?: number; nota?: string };
  const gb = Math.max(1, Math.min(1000, Math.round(Number(gbSolicitados || 1))));
  const pricing = loadStoragePricing();
  const costoEstimadoMxn = Number((gb * pricing.pricePerGbMxn).toFixed(2));
  const reqs = loadJson<StorageQuotaRequestRecord[]>(STORAGE_REQUESTS_FILE, []);
  const record: StorageQuotaRequestRecord = {
    id: `qreq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    companyId,
    usuario: username,
    gbSolicitados: gb,
    costoEstimadoMxn,
    nota: typeof nota === 'string' ? nota.trim().slice(0, 500) : '',
    fecha_hora: formatDateTime12h(new Date()),
    estado: 'Pendiente',
  };
  reqs.push(record);
  saveJson(STORAGE_REQUESTS_FILE, reqs);
  const audit = appendAudit(
    companyId,
    username,
    'Solicitud Almacenamiento',
    `Solicita +${gb} GB (Cotización estimada: $${costoEstimadoMxn.toFixed(2)} MXN)`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(record);
});

app.post('/api/files/quota-assign', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { addGb, requestId } = (req.body || {}) as { addGb?: number; requestId?: string };
  const actor = findUserByIdentifier(companyId, username);
  const companies = loadCompanies();
  const comp = companies.find((c) => c.id === companyId);
  if (!comp) {
    res.status(404).json({ error: 'Empresa no encontrada' });
    return;
  }
  const extraGb = Math.max(1, Math.min(5000, Number(addGb || 0)));
  if (!Number.isFinite(extraGb) || extraGb <= 0) {
    res.status(400).json({ error: 'Cantidad de GB inválida' });
    return;
  }
  const currentMb = Number(comp.almacenaje || 0);
  comp.almacenaje = currentMb <= 0 ? Math.round(extraGb * 1024) : currentMb + Math.round(extraGb * 1024);
  saveCompanies(companies);
  if (requestId) {
    const reqs = loadJson<StorageQuotaRequestRecord[]>(STORAGE_REQUESTS_FILE, []);
    const found = reqs.find((r) => r.id === requestId && (actor?.role === 'creador' || r.companyId === companyId));
    if (found) {
      found.estado = 'Aprobada';
      saveJson(STORAGE_REQUESTS_FILE, reqs);
    }
  }
  const audit = appendAudit(
    companyId,
    username,
    'Asigna Almacenamiento',
    `Se asignaron +${extraGb} GB. Nuevo límite: ${comp.almacenaje} MB`
  );
  broadcastToCompany(companyId, 'compania_actualizada', { almacenaje: comp.almacenaje });
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ almacenaje: comp.almacenaje });
});

app.post('/api/files/folders', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const { id, nombre, descripcion, parentId, privada } = req.body as {
    id?: string;
    nombre?: string;
    descripcion?: string;
    parentId?: string | null;
    privada?: boolean;
  };
  if (!nombre?.trim()) {
    res.status(400).json({ error: 'Nombre de carpeta requerido' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/almacen.json');
  const folders = loadJson<StorageFolder[]>(p, []);
  const cleanParentId = parentId ? String(parentId).trim() : null;
  const parentFolder = cleanParentId ? folders.find((f) => f.id === cleanParentId) : undefined;
  if (cleanParentId && !parentFolder) {
    res.status(404).json({ error: 'Carpeta contenedora no encontrada' });
    return;
  }
  const parentPrivOwner = parentFolder ? getFolderPrivacyOwner(parentFolder, folders) : null;
  if (parentPrivOwner && !sameUser(parentPrivOwner, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta carpeta privada' });
    return;
  }

  const existing = id ? folders.find((f) => f.id === id) : undefined;
  if (existing) {
    const existingOwner = getFolderPrivacyOwner(existing, folders);
    if (existingOwner) {
      if (!sameUser(existingOwner, username)) {
        res.status(403).json({ error: 'No tienes permiso para modificar esta carpeta privada' });
        return;
      }
    } else if (!isAdm) {
      res.status(403).json({ error: 'Solo administradores pueden editar carpetas compartidas' });
      return;
    }
    existing.nombre = nombre.trim().slice(0, 120);
    existing.descripcion = (descripcion || '').trim().slice(0, 300);
    if (typeof privada === 'boolean' && !parentPrivOwner) {
      if (privada && !existing.privada) {
        existing.privada = true;
        existing.creado_por = username;
      } else if (!privada && existing.privada && isAdm) {
        existing.privada = false;
      }
    }
  } else {
    const makePrivate = Boolean(privada) || Boolean(parentPrivOwner);
    if (!makePrivate && !isAdm) {
      res.status(403).json({ error: 'Solo puedes crear carpetas privadas. Las carpetas compartidas requieren administrador.' });
      return;
    }
    folders.push({
      id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      nombre: nombre.trim().slice(0, 120),
      descripcion: (descripcion || '').trim().slice(0, 300),
      archivos: [],
      parentId: cleanParentId,
      privada: makePrivate,
      creado_por: username,
      creado_en: formatDateTime12h(new Date()),
    });
  }
  saveJson(p, folders);
  broadcastAlmacenPerUser(companyId, folders);
  res.json(filterVisibleFolders(folders, username));
});

app.post('/api/files/folders/ensure-tree', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const { rootParentId, paths, privada } = (req.body || {}) as {
    rootParentId?: string | null;
    paths?: string[];
    privada?: boolean;
  };
  if (!Array.isArray(paths) || paths.length === 0) {
    res.status(400).json({ error: 'Rutas de carpetas requeridas' });
    return;
  }

  const p = getCompanyFile(companyId, 'config/almacen.json');
  const folders = loadJson<StorageFolder[]>(p, []);
  const cleanRootId = rootParentId ? String(rootParentId).trim() : null;
  const rootFolder = cleanRootId ? folders.find((f) => f.id === cleanRootId) : undefined;
  if (cleanRootId && !rootFolder) {
    res.status(404).json({ error: 'Carpeta destino no encontrada' });
    return;
  }
  const rootPrivOwner = rootFolder ? getFolderPrivacyOwner(rootFolder, folders) : null;
  if (rootPrivOwner && !sameUser(rootPrivOwner, username)) {
    res.status(403).json({ error: 'No tienes acceso a esta carpeta privada' });
    return;
  }
  const makePrivate = Boolean(privada) || Boolean(rootPrivOwner) || !isAdm;

  const mapping: Record<string, string> = {};
  let changed = false;

  for (const rawPath of paths.slice(0, 300)) {
    const normalized = String(rawPath || '')
      .replace(/\\/g, '/')
      .split('/')
      .map((seg) => seg.trim())
      .filter((seg) => seg && seg !== '.' && seg !== '..');
    if (normalized.length === 0) continue;

    let currentParentId: string | null = cleanRootId;
    let builtKey = '';
    for (const seg of normalized) {
      builtKey = builtKey ? `${builtKey}/${seg}` : seg;
      const existing = folders.find(
        (f) =>
          (f.parentId || null) === (currentParentId || null) &&
          f.nombre.toLowerCase() === seg.toLowerCase() &&
          isFolderVisibleToUser(f, username, folders)
      );
      if (existing) {
        currentParentId = existing.id;
      } else {
        const newFolder: StorageFolder = {
          id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          nombre: seg.slice(0, 120),
          descripcion: '',
          archivos: [],
          parentId: currentParentId,
          privada: makePrivate,
          creado_por: username,
          creado_en: formatDateTime12h(new Date()),
        };
        folders.push(newFolder);
        currentParentId = newFolder.id;
        changed = true;
      }
      mapping[builtKey] = currentParentId;
    }
  }

  if (changed) {
    saveJson(p, folders);
    broadcastAlmacenPerUser(companyId, folders);
  }
  res.json({ mapping, folders: filterVisibleFolders(folders, username) });
});

app.delete('/api/files/folders/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const p = getCompanyFile(companyId, 'config/almacen.json');
  const folders = loadJson<StorageFolder[]>(p, []);
  const target = folders.find((f) => f.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Carpeta no encontrada' });
    return;
  }
  const privOwner = getFolderPrivacyOwner(target, folders);
  if (privOwner) {
    if (!sameUser(privOwner, username)) {
      res.status(403).json({ error: 'No tienes permiso para eliminar esta carpeta privada' });
      return;
    }
  } else if (!isAdm) {
    res.status(403).json({ error: 'Solo administradores pueden eliminar carpetas compartidas' });
    return;
  }

  // Delete target folder and all descendant subfolders recursively
  const toDelete = new Set<string>([target.id]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const f of folders) {
      if (f.parentId && toDelete.has(f.parentId) && !toDelete.has(f.id)) {
        toDelete.add(f.id);
        expanded = true;
      }
    }
  }

  for (const f of folders) {
    if (!toDelete.has(f.id)) continue;
    for (const file of f.archivos || []) {
      try {
        const disk = resolveInside(getCompanyUploadsDir(companyId), path.basename(file.filename));
        if (fs.existsSync(disk)) fs.unlinkSync(disk);
      } catch {
        // Ignore missing files
      }
    }
  }
  const updated = folders.filter((f) => !toDelete.has(f.id));
  saveJson(p, updated);
  broadcastAlmacenPerUser(companyId, updated);
  recordAudit(
    companyId,
    req,
    username,
    'Elimina Carpeta',
    `Eliminó carpeta "${target.nombre}" (${toDelete.size} carpeta(s) en total)`,
    { modulo: 'archivos', tipo: 'eliminar', entidad: target.nombre }
  );
  res.json(filterVisibleFolders(updated, username));
});

app.post('/api/files/folders/:id/link', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { filename, originalName, descripcion, expiracion, sizeBytes, relativePath, mimeType } = req.body as {
    filename?: string;
    originalName?: string;
    descripcion?: string;
    expiracion?: string;
    sizeBytes?: number;
    relativePath?: string;
    mimeType?: string;
  };
  if (!filename) {
    res.status(400).json({ error: 'Archivo requerido' });
    return;
  }

  let expDateStr: string | null = null;
  if (expiracion && expiracion !== 'perm') {
    const exp = new Date();
    if (expiracion === '12h') exp.setHours(exp.getHours() + 12);
    else if (expiracion === '1d') exp.setDate(exp.getDate() + 1);
    else if (expiracion === '1w') exp.setDate(exp.getDate() + 7);
    else if (expiracion === '1m') exp.setMonth(exp.getMonth() + 1);
    expDateStr = `${formatDate10(exp)} ${String(exp.getHours()).padStart(2, '0')}:${String(
      exp.getMinutes()
    ).padStart(2, '0')}:00`;
  }

  const p = getCompanyFile(companyId, 'config/almacen.json');
  const folders = loadJson<StorageFolder[]>(p, []);
  const folder = folders.find((f) => f.id === req.params.id);
  if (!folder) {
    res.status(404).json({ error: 'Carpeta no encontrada' });
    return;
  }
  const privOwner = getFolderPrivacyOwner(folder, folders);
  if (privOwner && !sameUser(privOwner, username)) {
    res.status(403).json({ error: 'No tienes permiso para subir archivos a esta carpeta privada' });
    return;
  }
  folder.archivos = folder.archivos || [];
  folder.archivos.push({
    filename,
    originalName: originalName || filename,
    descripcion: (descripcion || '').trim(),
    fecha: formatDateTime12h(new Date()),
    fecha_expiracion: expDateStr,
    subido_por: username,
    sizeBytes,
    relativePath: relativePath ? String(relativePath).slice(0, 400) : undefined,
    mimeType: mimeType ? String(mimeType).slice(0, 120) : undefined,
  });
  saveJson(p, folders);
  broadcastAlmacenPerUser(companyId, folders);
  recordAudit(
    companyId,
    req,
    username,
    'Sube Archivo',
    `Subió "${originalName || filename}" en carpeta "${folder.nombre}"${expDateStr ? ` · Expira: ${expDateStr}` : ' · Permanente'}`,
    { modulo: 'archivos', tipo: 'crear', entidad: originalName || filename }
  );
  res.json(filterVisibleFolders(folders, username));
});

app.delete('/api/files/folders/:folderId/files/:filename', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const targetName = path.basename(req.params.filename);
  const p = getCompanyFile(companyId, 'config/almacen.json');
  const folders = loadJson<StorageFolder[]>(p, []);
  const folder = folders.find((f) => f.id === req.params.folderId);
  if (!folder) {
    res.status(404).json({ error: 'Carpeta no encontrada' });
    return;
  }
  const privOwner = getFolderPrivacyOwner(folder, folders);
  if (privOwner) {
    if (!sameUser(privOwner, username)) {
      res.status(403).json({ error: 'No tienes permiso para eliminar archivos de esta carpeta privada' });
      return;
    }
  } else if (!isAdm) {
    res.status(403).json({ error: 'Solo administradores pueden eliminar archivos compartidos' });
    return;
  }

  const removedFile = (folder.archivos || []).find((a) => a.filename === targetName);
  folder.archivos = (folder.archivos || []).filter((a) => a.filename !== targetName);
  saveJson(p, folders);
  try {
    const disk = resolveInside(getCompanyUploadsDir(companyId), targetName);
    if (fs.existsSync(disk)) fs.unlinkSync(disk);
  } catch {
    // Ignore
  }
  broadcastAlmacenPerUser(companyId, folders);
  recordAudit(
    companyId,
    req,
    username,
    'Elimina Archivo',
    `Eliminó "${removedFile?.originalName || targetName}" de carpeta "${folder.nombre}"`,
    { modulo: 'archivos', tipo: 'eliminar', entidad: removedFile?.originalName || targetName }
  );
  res.json(filterVisibleFolders(folders, username));
});

// ==========================================
// POINT OF SALE (POS)
// ==========================================
app.post('/api/pos/products', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const comp = loadCompanies().find((c) => c.id === companyId);
  if (comp && !comp.modulos?.punto_venta && !comp.modulos?.restaurante) {
    res.status(403).json({ error: 'Tu empresa no tiene renta activa para Punto de Venta' });
    return;
  }
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canInv = isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
  if (!canInv) {
    res.status(403).json({ error: 'No tienes permiso para ingresar o editar inventario' });
    return;
  }
  const item = req.body as ProductItem;
  if (!item.codigo?.trim() || !item.descripcion?.trim()) {
    res.status(400).json({ error: 'Código principal y descripción son obligatorios' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(p, []);
  const normMain = item.codigo.trim().toLowerCase();
  const itemCodes = Array.from(
    new Set([item.codigo.trim(), ...(item.codigos || []).map((c) => String(c || '').trim())].filter(Boolean))
  );
  // Check that none of the alternate/provider codes collide with another product
  for (const code of itemCodes) {
    const low = code.toLowerCase();
    const conflict = inv.find(
      (x) =>
        x.codigo.trim().toLowerCase() !== normMain &&
        (x.codigo.trim().toLowerCase() === low ||
          (x.codigos || []).some((c) => String(c || '').trim().toLowerCase() === low))
    );
    if (conflict) {
      res.status(409).json({
        error: `El código "${code}" ya pertenece a otro producto (${conflict.codigo} - ${conflict.descripcion}).`,
      });
      return;
    }
  }
  const cleanItem: ProductItem = { ...item, codigo: item.codigo.trim(), codigos: itemCodes };
  const idx = inv.findIndex((x) => x.codigo.trim().toLowerCase() === normMain);
  if (idx >= 0) {
    const prevProd = { ...inv[idx] };
    const updatedProd: ProductItem = { ...inv[idx], ...cleanItem, stock: inv[idx].stock ?? 0 };
    inv[idx] = updatedProd;
    const changes = diffProductFields(prevProd, updatedProd);
    appendPosProductHistory(companyId, {
      accion: 'editar',
      producto_codigo: updatedProd.codigo,
      producto_descripcion: updatedProd.descripcion,
      usuario: username,
      usuario_id: actor?.id,
      usuario_role: actor?.role,
      origen: 'Catálogo POS',
      resumen:
        changes.length > 0
          ? `Modificó ${changes.length} campo(s) del producto.`
          : 'Guardó el producto sin cambios en valores.',
      cambios: changes,
    });
    recordAudit(
      companyId,
      req,
      username,
      'Modifica Producto',
      `${updatedProd.codigo} - ${updatedProd.descripcion}${changes.length > 0 ? ` (${changes.length} cambio(s))` : ''}`,
      {
        modulo: 'pos_inventario',
        tipo: 'editar',
        entidad: `${updatedProd.codigo} · ${updatedProd.descripcion}`,
        cambios: changes.map((c) => ({ campo: c.campo, antes: c.antes, despues: c.despues })),
        role: actor?.role,
      }
    );
  } else {
    const createdProd: ProductItem = { ...cleanItem, stock: cleanItem.stock ?? 0 };
    inv.push(createdProd);
    appendPosProductHistory(companyId, {
      accion: 'crear',
      producto_codigo: createdProd.codigo,
      producto_descripcion: createdProd.descripcion,
      usuario: username,
      usuario_id: actor?.id,
      usuario_role: actor?.role,
      origen: 'Catálogo POS',
      resumen: `Alta de producto · Precio $${Number(createdProd.precio_1 || 0).toFixed(2)} · Costo $${Number(createdProd.costo_neto || 0).toFixed(2)} · Stock ${createdProd.stock ?? 0}`,
    });
    recordAudit(
      companyId,
      req,
      username,
      'Crea Producto',
      `${createdProd.codigo} - ${createdProd.descripcion} · Precio $${Number(createdProd.precio_1 || 0).toFixed(2)} · Costo $${Number(createdProd.costo_neto || 0).toFixed(2)} · Stock ${createdProd.stock ?? 0}`,
      {
        modulo: 'pos_inventario',
        tipo: 'crear',
        entidad: `${createdProd.codigo} · ${createdProd.descripcion}`,
        role: actor?.role,
      }
    );
  }
  saveJson(p, inv);
  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  res.json(inv);
});

app.get('/api/pos/productos-historial', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const limitRaw = Number(req.query.limit || 500);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(2000, limitRaw)) : 500;
  const q = String(req.query.q || '').trim().toLowerCase();
  const accion = String(req.query.accion || '').trim().toLowerCase();
  const codigo = String(req.query.codigo || '').trim().toLowerCase();
  const list = loadJson<ProductHistoryEntry[]>(getCompanyFile(companyId, POS_PRODUCT_HISTORY_FILE), []);
  const filtered = list.filter((e) => {
    if (accion && accion !== 'todos' && e.accion !== accion) return false;
    if (codigo && e.producto_codigo.toLowerCase() !== codigo) return false;
    if (q) {
      const hay = [
        e.producto_codigo,
        e.producto_descripcion,
        e.usuario,
        e.origen,
        e.resumen,
        ...(e.cambios || []).map((c) => `${c.campo} ${c.antes} ${c.despues}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  res.json(filtered.slice(0, limit));
});

app.delete('/api/pos/products/:codigo', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canInv = isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
  if (!canInv) {
    res.status(403).json({ error: 'No tienes permiso para eliminar artículos del inventario' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/inventario.json');
  const currentInv = loadJson<ProductItem[]>(p, []);
  const removed = currentInv.find((x) => x.codigo === req.params.codigo);
  const inv = currentInv.filter((x) => x.codigo !== req.params.codigo);
  saveJson(p, inv);
  if (removed) {
    appendPosProductHistory(companyId, {
      accion: 'eliminar',
      producto_codigo: removed.codigo,
      producto_descripcion: removed.descripcion,
      usuario: username,
      usuario_id: actor?.id,
      usuario_role: actor?.role,
      origen: 'Catálogo POS',
      resumen: `Producto eliminado · Precio $${Number(removed.precio_1 || 0).toFixed(2)} · Stock ${removed.stock ?? 0}`,
    });
  }
  const audit = appendAudit(companyId, username, 'Elimina Producto', `Código: ${req.params.codigo}`);
  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(inv);
});

const aiProductUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.post(
  '/api/pos/products/ai-analyze',
  requireUserAuth,
  aiProductUpload.single('file'),
  async (req: AuthedRequest, res) => {
    const companyId = req.auth!.companyId;
    const username = req.auth!.username!;
    const actor = findUserByIdentifier(companyId, username);
    const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
    const canInv =
      isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
    if (!canInv) {
      res.status(403).json({ error: 'No tienes permiso para importar productos al inventario' });
      return;
    }

    const ai = getServerGemini();
    if (!ai) {
      res.status(503).json({
        error:
          'El servicio de IA no está activo. Configura la variable GEMINI_API_KEY en el servidor (Settings > Secrets en la nube, o archivo .env en tu PC servidor) y reinicia.',
      });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({
        error: 'Adjunta un archivo de productos (Excel .xlsx/.xls/.ods, CSV, TSV, TXT, JSON, XML, PDF o imagen).',
      });
      return;
    }

    try {
      const defaultTaxPct = Number((req.body as { defaultTaxPct?: string })?.defaultTaxPct ?? 16);
      const notes = String((req.body as { notes?: string })?.notes ?? '');
      const result = await analyzeProductsDocumentWithAi({
        ai,
        fileName: file.originalname,
        mimeType: file.mimetype || '',
        buffer: file.buffer,
        defaultTaxPct: Number.isFinite(defaultTaxPct) ? defaultTaxPct : 16,
        notes,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo analizar el documento con IA.',
      });
    }
  }
);

app.post('/api/pos/inventory/ai-analyze', requireUserAuth, async (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canInv =
    isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
  if (!canInv) {
    res.status(403).json({ error: 'No tienes permiso para analizar el inventario con IA' });
    return;
  }

  const ai = getServerGemini();
  if (!ai) {
    res.status(503).json({
      error:
        'El servicio de IA no está activo. Configura la variable GEMINI_API_KEY en el servidor (Settings > Secrets en la nube, o archivo .env en tu PC servidor) y reinicia.',
    });
    return;
  }

  try {
    const focus = String((req.body as { focus?: string })?.focus ?? '').slice(0, 300);
    const inv = loadJson<ProductItem[]>(getCompanyFile(companyId, 'config/inventario.json'), []);
    const ventas = loadJson<Array<{ items?: Array<{ codigo?: string; qty?: number; cantidad?: number }> }>>(
      getCompanyFile(companyId, 'logs/ventas.json'),
      []
    );
    const recentSalesQtyByCode: Record<string, number> = {};
    for (const v of ventas.slice(-200)) {
      if (!Array.isArray(v?.items)) continue;
      for (const it of v.items) {
        const code = String(it?.codigo || '').trim();
        if (!code) continue;
        recentSalesQtyByCode[code] =
          (recentSalesQtyByCode[code] || 0) + Number(it?.qty ?? it?.cantidad ?? 0);
      }
    }

    const result = await analyzeExistingInventoryWithAi({
      ai,
      inventario: inv,
      recentSalesQtyByCode,
      focus,
    });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'No se pudo analizar el inventario con IA.',
    });
  }
});

app.post('/api/pos/products/bulk', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canInv =
    isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
  if (!canInv) {
    res.status(403).json({ error: 'No tienes permiso para importar productos al inventario' });
    return;
  }
  const { items, mode } = (req.body || {}) as { items?: ProductItem[]; mode?: 'upsert' | 'skip_existing' };
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'No hay productos válidos para importar' });
    return;
  }

  const p = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(p, []);
  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const raw of items.slice(0, 500)) {
    const codigo = String(raw.codigo || '').trim();
    const descripcion = String(raw.descripcion || '').trim();
    if (!codigo || !descripcion) continue;
    const tax = Number.isFinite(Number(raw.impuestos)) ? Number(raw.impuestos) : 16;
    const cost = Number.isFinite(Number(raw.costo_neto)) ? Math.max(0, Number(raw.costo_neto)) : 0;
    const pWithTax = [
      Number(raw.precios_con_impuesto?.[0] ?? raw.precio_1 ?? 0) || 0,
      Number(raw.precios_con_impuesto?.[1] ?? raw.precio_1 ?? 0) || 0,
      Number(raw.precios_con_impuesto?.[2] ?? raw.precio_1 ?? 0) || 0,
      Number(raw.precios_con_impuesto?.[3] ?? raw.precio_1 ?? 0) || 0,
    ];
    const pNoTax = pWithTax.map((v) => Number((v / (1 + tax / 100)).toFixed(2)));
    const utils = pNoTax.map((v) => (cost > 0 ? Number((((v - cost) / cost) * 100).toFixed(2)) : 0));
    const normalized: ProductItem = {
      codigo,
      codigos: Array.isArray(raw.codigos) ? raw.codigos.map((c) => String(c).trim()).filter(Boolean) : [],
      fotos: Array.isArray(raw.fotos) ? raw.fotos : [],
      descripcion,
      caracteristicas: String(raw.caracteristicas || '').trim(),
      departamento: String(raw.departamento || 'General').trim() || 'General',
      categoria: String(raw.categoria || 'General').trim() || 'General',
      unidad: String(raw.unidad || 'PZA').trim().toUpperCase() || 'PZA',
      control_inventario: raw.control_inventario !== false,
      impuestos: tax,
      proveedores_costos: Array.isArray(raw.proveedores_costos) ? raw.proveedores_costos : [],
      costo_neto: cost,
      precios: Array.isArray(raw.precios) && raw.precios.length === 4 ? raw.precios : pNoTax,
      precios_con_impuesto: pWithTax,
      utilidades: Array.isArray(raw.utilidades) && raw.utilidades.length === 4 ? raw.utilidades : utils,
      precio_1: pWithTax[0],
      stock: Number.isFinite(Number(raw.stock)) ? Math.max(0, Number(raw.stock)) : 0,
    };

    const idx = inv.findIndex((x) => x.codigo.toLowerCase() === codigo.toLowerCase());
    if (idx >= 0) {
      if (mode === 'skip_existing') {
        skipped++;
      } else {
        const prevProd = { ...inv[idx] };
        const updatedProd: ProductItem = {
          ...inv[idx],
          ...normalized,
          fotos: normalized.fotos.length > 0 ? normalized.fotos : inv[idx].fotos || [],
        };
        inv[idx] = updatedProd;
        const changes = diffProductFields(prevProd, updatedProd);
        if (changes.length > 0) {
          appendPosProductHistory(companyId, {
            accion: 'importar',
            producto_codigo: updatedProd.codigo,
            producto_descripcion: updatedProd.descripcion,
            usuario: username,
            usuario_id: actor?.id,
            usuario_role: actor?.role,
            origen: 'Importación Masiva / IA',
            resumen: `Actualizado por importación (${changes.length} campo(s)).`,
            cambios: changes,
          });
        }
        updated++;
      }
    } else {
      inv.push(normalized);
      appendPosProductHistory(companyId, {
        accion: 'importar',
        producto_codigo: normalized.codigo,
        producto_descripcion: normalized.descripcion,
        usuario: username,
        usuario_id: actor?.id,
        usuario_role: actor?.role,
        origen: 'Importación Masiva / IA',
        resumen: `Alta por importación · Precio $${Number(normalized.precio_1 || 0).toFixed(2)} · Stock ${normalized.stock ?? 0}`,
      });
      created++;
    }
  }

  saveJson(p, inv);
  const audit = appendAudit(
    companyId,
    username,
    'Importación IA Productos',
    `Nuevos: ${created}, Actualizados: ${updated}, Omitidos: ${skipped}`
  );
  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ created, updated, skipped, inventario: inv });
});

app.post('/api/pos/clients', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const client = req.body as ClientItem;
  if (!client.clave?.trim() || !client.nombre?.trim()) {
    res.status(400).json({ error: 'Clave y nombre requeridos' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/clientes.json');
  const clients = loadJson<ClientItem[]>(p, []);
  const idx = clients.findIndex((c) => c.clave === client.clave);
  if (idx >= 0) {
    const prev = clients[idx];
    clients[idx] = client;
    const changes = diffGenericFields(prev as unknown as Record<string, unknown>, client as unknown as Record<string, unknown>, [
      { key: 'nombre', label: 'Nombre' },
      { key: 'alias', label: 'Alias' },
      { key: 'num_precio', label: 'Lista de Precio' },
      { key: 'limite_credito', label: 'Límite Crédito', money: true },
      { key: 'dias_credito', label: 'Días Crédito' },
      { key: 'telefonos', label: 'Teléfonos' },
      { key: 'correos', label: 'Correos' },
    ]);
    recordAudit(
      companyId,
      req,
      username,
      'Modifica Cliente',
      `${client.clave} - ${client.nombre}${changes.length ? ` (${changes.length} cambio(s))` : ''}`,
      { modulo: 'pos_clientes', tipo: 'editar', entidad: `${client.clave} · ${client.nombre}`, cambios: changes }
    );
  } else {
    clients.push(client);
    recordAudit(
      companyId,
      req,
      username,
      'Crea Cliente',
      `${client.clave} - ${client.nombre} · Límite crédito $${Number(client.limite_credito || 0).toFixed(2)}`,
      { modulo: 'pos_clientes', tipo: 'crear', entidad: `${client.clave} · ${client.nombre}` }
    );
  }
  saveJson(p, clients);
  broadcastToCompany(companyId, 'actualizar_clientes', clients);
  res.json(clients);
});

app.delete('/api/pos/clients/:clave', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'config/clientes.json');
  const prevList = loadJson<ClientItem[]>(p, []);
  const target = prevList.find((c) => c.clave === req.params.clave);
  const clients = prevList.filter((c) => c.clave !== req.params.clave);
  saveJson(p, clients);
  broadcastToCompany(companyId, 'actualizar_clientes', clients);
  if (target) {
    recordAudit(
      companyId,
      req,
      username,
      'Elimina Cliente',
      `Eliminó cliente ${target.clave} - ${target.nombre}`,
      { modulo: 'pos_clientes', tipo: 'eliminar', entidad: `${target.clave} · ${target.nombre}` }
    );
  }
  res.json(clients);
});

app.post('/api/pos/clients/:clave/payment', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const canAbono =
    actor?.role === 'admin' ||
    actor?.role === 'creador' ||
    actor?.role === 'usuario/ventas' ||
    Boolean(actor?.modulos?.contabilidad) ||
    Boolean(actor?.modulos?.ventas) ||
    Boolean(actor?.modulos?.punto_venta);
  if (!canAbono) {
    res.status(403).json({ error: 'No tienes permiso para registrar abonos.' });
    return;
  }
  const { cliente, monto, metodo, referencia, clientTxId, caja_id, caja_nombre } = req.body as {
    cliente: string;
    monto: number;
    metodo: string;
    referencia?: string;
    clientTxId?: string;
    caja_id?: string;
    caja_nombre?: string;
  };
  if (!cliente || !monto || monto <= 0) {
    res.status(400).json({ error: 'Monto inválido' });
    return;
  }
  const nowStr = formatDateTime12h(new Date());
  const ccPath = getCompanyFile(companyId, 'logs/cuentas_clientes.json');
  const cc = loadJson<AccountLedgerEntry[]>(ccPath, []);
  const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
  const caja = loadJson<CashMovement[]>(cajaPath, []);

  if (clientTxId && cc.some((entry) => entry.clientTxId === clientTxId)) {
    res.json({ cuentasClientes: cc, caja });
    return;
  }

  cc.push({
    id: `${Date.now()}`,
    clientTxId,
    fecha_hora: nowStr,
    cliente,
    tipo: 'Abono',
    monto: Number(monto),
    concepto: `Abono (${metodo}${referencia ? ` Ref:${referencia}` : ''})`,
    metodo,
    referencia,
    usuario: username,
  });
  saveJson(ccPath, cc);

  caja.push({
    id: `${Date.now()}`,
    clientTxId,
    fecha_hora: nowStr,
    tipo: 'Entrada',
    monto: Number(monto),
    concepto: `Abono Cliente: ${cliente}`,
    metodo_pago: metodo || 'Efectivo',
    usuario: username,
    ...(caja_id ? { caja_id: String(caja_id).slice(0, 64) } : {}),
    ...(caja_nombre ? { caja_nombre: String(caja_nombre).slice(0, 80) } : {}),
  });
  saveJson(cajaPath, caja);

  const prevBal = cc
    .filter((e) => e.cliente === cliente)
    .reduce((sum, e) => sum + (e.tipo === 'Cargo' ? Number(e.monto || 0) : -Number(e.monto || 0)), 0);
  const newBal = prevBal - Number(monto);
  broadcastToCompany(companyId, 'actualizar_cuentas_clientes', cc);
  broadcastToCompany(companyId, 'actualizar_caja', caja);
  recordAudit(
    companyId,
    req,
    username,
    'Abono Cliente',
    `Cliente: ${cliente} · Monto: $${Number(monto).toFixed(2)} (${metodo || 'Efectivo'}${referencia ? ` Ref:${referencia}` : ''}) · Saldo: $${prevBal.toFixed(2)} → $${newBal.toFixed(2)}`,
    {
      modulo: 'pos_clientes',
      tipo: 'abono',
      entidad: cliente,
      role: actor?.role,
      cambios: [{ campo: 'Saldo Cliente', antes: `$${prevBal.toFixed(2)}`, despues: `$${newBal.toFixed(2)}` }],
    }
  );
  res.json({ cuentasClientes: cc, caja });
});

app.post('/api/pos/employees/payment', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const canAbono =
    actor?.role === 'admin' ||
    actor?.role === 'creador' ||
    actor?.role === 'usuario/ventas' ||
    Boolean(actor?.modulos?.contabilidad) ||
    Boolean(actor?.modulos?.ventas) ||
    Boolean(actor?.modulos?.punto_venta);
  if (!canAbono) {
    res.status(403).json({
      error: 'Solo administración, caja o usuarios con permiso de contabilidad pueden registrar abonos.',
    });
    return;
  }
  const { empleado, monto, metodo, referencia, concepto, clientTxId, caja_id, caja_nombre } =
    req.body as {
      empleado: string;
      monto: number;
      metodo?: string;
      referencia?: string;
      concepto?: string;
      clientTxId?: string;
      caja_id?: string;
      caja_nombre?: string;
    };
  if (!empleado?.trim() || !monto || Number(monto) <= 0) {
    res.status(400).json({ error: 'Empleado y monto válido requeridos.' });
    return;
  }
  const nowStr = formatDateTime12h(new Date());
  const cePath = getCompanyFile(companyId, 'logs/cuentas_empleados.json');
  const ce = loadJson<AccountLedgerEntry[]>(cePath, []);
  const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
  const caja = loadJson<CashMovement[]>(cajaPath, []);

  if (clientTxId && ce.some((e) => e.clientTxId === clientTxId)) {
    res.json({ cuentasEmp: ce, caja });
    return;
  }

  const payMethod = metodo || 'Efectivo';
  const noteConcept =
    concepto?.trim() ||
    `Abono desde Punto de Venta (${payMethod}${referencia ? ` Ref:${referencia}` : ''})`;

  ce.push({
    id: `${Date.now()}`,
    clientTxId,
    fecha_hora: nowStr,
    empleado: empleado.trim(),
    tipo: 'Abono',
    monto: Number(monto),
    concepto: noteConcept,
    metodo: payMethod,
    referencia,
    usuario: username,
  });
  saveJson(cePath, ce);

  caja.push({
    id: `${Date.now()}_emp`,
    clientTxId,
    fecha_hora: nowStr,
    tipo: 'Entrada',
    monto: Number(monto),
    concepto: `Abono Empleado/Usuario: ${empleado.trim()}`,
    metodo_pago: payMethod,
    usuario: username,
    ...(caja_id ? { caja_id: String(caja_id).slice(0, 64) } : {}),
    ...(caja_nombre ? { caja_nombre: String(caja_nombre).slice(0, 80) } : {}),
  });
  saveJson(cajaPath, caja);

  const empName = empleado.trim();
  const prevBal = ce
    .filter((e) => e.empleado === empName)
    .reduce((sum, e) => sum + (e.tipo === 'Cargo' ? Number(e.monto || 0) : -Number(e.monto || 0)), 0);
  const newBal = prevBal - Number(monto);
  broadcastToCompany(companyId, 'actualizar_cuentas_emp', ce);
  broadcastToCompany(companyId, 'actualizar_caja', caja);
  recordAudit(
    companyId,
    req,
    username,
    'Abono Empleado (POS)',
    `Empleado: ${empName} · Abono: $${Number(monto).toFixed(2)} (${payMethod}${referencia ? ` Ref:${referencia}` : ''}) · Saldo: $${prevBal.toFixed(2)} → $${newBal.toFixed(2)}`,
    {
      modulo: 'contabilidad',
      tipo: 'abono',
      entidad: empName,
      role: actor?.role,
      cambios: [{ campo: 'Saldo Empleado', antes: `$${prevBal.toFixed(2)}`, despues: `$${newBal.toFixed(2)}` }],
    }
  );
  res.json({ cuentasEmp: ce, caja });
});

app.post('/api/pos/suppliers', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const sup = req.body as SupplierItem;
  if (!sup.nombre?.trim()) {
    res.status(400).json({ error: 'Razón social requerida' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/proveedores.json');
  const sups = loadJson<SupplierItem[]>(p, []);
  const idx = sups.findIndex((s) => s.nombre === sup.nombre);
  if (idx >= 0) {
    const prev = sups[idx];
    sups[idx] = sup;
    const changes = diffGenericFields(prev as unknown as Record<string, unknown>, sup as unknown as Record<string, unknown>, [
      { key: 'nombre', label: 'Nombre' },
      { key: 'alias', label: 'Alias' },
      { key: 'telefonos', label: 'Teléfonos' },
      { key: 'correos', label: 'Correos' },
      { key: 'domicilio', label: 'Domicilio' },
      { key: 'comentario', label: 'Comentario' },
    ]);
    recordAudit(
      companyId,
      req,
      username,
      'Modifica Proveedor',
      `Editó proveedor ${sup.nombre}${changes.length ? ` (${changes.length} cambio(s))` : ''}`,
      { modulo: 'pos_proveedores', tipo: 'editar', entidad: sup.nombre, cambios: changes }
    );
  } else {
    sups.push(sup);
    recordAudit(
      companyId,
      req,
      username,
      'Crea Proveedor',
      `Dio de alta proveedor ${sup.nombre}`,
      { modulo: 'pos_proveedores', tipo: 'crear', entidad: sup.nombre }
    );
  }
  saveJson(p, sups);
  broadcastToCompany(companyId, 'actualizar_proveedores', sups);
  res.json(sups);
});

app.delete('/api/pos/suppliers/:nombre', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const p = getCompanyFile(companyId, 'config/proveedores.json');
  const sups = loadJson<SupplierItem[]>(p, []).filter((s) => s.nombre !== req.params.nombre);
  saveJson(p, sups);
  broadcastToCompany(companyId, 'actualizar_proveedores', sups);
  recordAudit(
    companyId,
    req,
    username,
    'Elimina Proveedor',
    `Eliminó proveedor ${req.params.nombre}`,
    { modulo: 'pos_proveedores', tipo: 'eliminar', entidad: req.params.nombre }
  );
  res.json(sups);
});

app.post('/api/pos/sales', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const comp = loadCompanies().find((c) => c.id === companyId);
  if (comp && !comp.modulos?.punto_venta) {
    res.status(403).json({ error: 'Esta empresa solo tiene renta de Restaurante; Punto de Venta Tienda no está contratado.' });
    return;
  }
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador' || actor?.role === 'usuario/ventas';
  const canSell = isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.ventas !== false);
  if (!canSell) {
    res.status(403).json({ error: 'No tienes permiso para registrar ventas' });
    return;
  }
  const body = req.body as Omit<SaleRecord, 'id' | 'registrado_por'> & {
    fecha_registro?: string;
    vendedor?: string;
  };
  if (!body.productos || body.productos.length === 0) {
    res.status(400).json({ error: 'Carrito vacío' });
    return;
  }

  const ventasPath = getCompanyFile(companyId, 'logs/ventas.json');
  const ventas = loadJson<SaleRecord[]>(ventasPath, []);
  if (body.clientTxId) {
    const existingSale = ventas.find((v) => v.clientTxId === body.clientTxId);
    if (existingSale) {
      res.json(existingSale);
      return;
    }
  }

  const customDateRaw = typeof body.fecha_registro === 'string' ? body.fecha_registro.trim() : '';
  const hasCustomDate = Boolean(customDateRaw && customDateRaw.length >= 10 && customDateRaw.length <= 32);
  const nowStr = hasCustomDate ? customDateRaw : formatDateTime12h(new Date());
  const nextId = ventas.length > 0 ? Math.max(...ventas.map((v) => v.id)) + 1 : 1001;

  const sale: SaleRecord = {
    id: nextId,
    clientTxId: body.clientTxId,
    fecha_registro: nowStr,
    fecha_editada: hasCustomDate ? true : undefined,
    cliente: body.cliente || 'Mostrador',
    vendedor: typeof body.vendedor === 'string' && body.vendedor.trim() ? body.vendedor.trim().slice(0, 80) : username,
    metodo_pago: body.metodo_pago || 'Efectivo',
    referencia: body.referencia || '',
    origen: body.origen || 'Local',
    gastos_adicionales: body.gastos_adicionales || [],
    comentario: body.comentario || '',
    productos: body.productos,
    total: Number(body.total || 0),
    registrado_por: username,
    ...(body.caja_id ? { caja_id: String(body.caja_id).slice(0, 64) } : {}),
    ...(body.caja_nombre ? { caja_nombre: String(body.caja_nombre).slice(0, 80) } : {}),
    ...(body.ruta_id ? { ruta_id: String(body.ruta_id).slice(0, 64) } : {}),
    ...(body.empleado_credito ? { empleado_credito: String(body.empleado_credito).trim().slice(0, 80) } : {}),
  };
  ventas.push(sale);
  saveJson(ventasPath, ventas);

  // Deduct stock if controlled
  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);
  for (const line of sale.productos) {
    const prod = inv.find((p) => p.codigo === line.codigo);
    if (prod && prod.control_inventario !== false) {
      prod.stock = Number(((prod.stock || 0) - Number(line.cantidad)).toFixed(3));
    }
  }
  saveJson(invPath, inv);

  if (sale.metodo_pago === 'Crédito') {
    const companyUsers = loadCompanyUsers(companyId);
    const matchedEmp =
      (sale.empleado_credito
        ? companyUsers.find((u) => u.nombre.toLowerCase() === sale.empleado_credito!.toLowerCase())
        : undefined) ||
      companyUsers.find((u) => u.nombre.toLowerCase() === sale.cliente.toLowerCase());

    if (matchedEmp || sale.empleado_credito) {
      const empNombre = matchedEmp?.nombre || sale.empleado_credito || sale.cliente;
      const cePath = getCompanyFile(companyId, 'logs/cuentas_empleados.json');
      const ce = loadJson<AccountLedgerEntry[]>(cePath, []);
      ce.push({
        id: `${Date.now()}`,
        clientTxId: body.clientTxId,
        fecha_hora: nowStr,
        empleado: empNombre,
        tipo: 'Cargo',
        monto: sale.total,
        concepto: `Nota a Crédito POS Folio #${sale.id}${sale.comentario ? ` · ${sale.comentario}` : ''}`,
        usuario: username,
      });
      saveJson(cePath, ce);
      broadcastToCompany(companyId, 'actualizar_cuentas_emp', ce);
    } else {
      const ccPath = getCompanyFile(companyId, 'logs/cuentas_clientes.json');
      const cc = loadJson<AccountLedgerEntry[]>(ccPath, []);
      cc.push({
        id: `${Date.now()}`,
        clientTxId: body.clientTxId,
        fecha_hora: nowStr,
        cliente: sale.cliente,
        tipo: 'Cargo',
        monto: sale.total,
        concepto: `Venta Folio #${sale.id}`,
        usuario: username,
      });
      saveJson(ccPath, cc);
      broadcastToCompany(companyId, 'actualizar_cuentas_clientes', cc);
    }
  } else {
    const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
    const caja = loadJson<CashMovement[]>(cajaPath, []);
    caja.push({
      id: `${Date.now()}`,
      clientTxId: body.clientTxId,
      fecha_hora: nowStr,
      tipo: 'Entrada',
      monto: sale.total,
      concepto: `Venta Folio #${sale.id}`,
      metodo_pago: sale.metodo_pago,
      usuario: username,
      ...(sale.caja_id ? { caja_id: sale.caja_id } : {}),
      ...(sale.caja_nombre ? { caja_nombre: sale.caja_nombre } : {}),
    });
    saveJson(cajaPath, caja);
    broadcastToCompany(companyId, 'actualizar_caja', caja);
  }

  broadcastToCompany(companyId, 'actualizar_ventas', ventas);
  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  recordAudit(
    companyId,
    req,
    username,
    'Venta POS',
    `Folio #${sale.id} · Cliente: ${sale.cliente} · Total: $${sale.total.toFixed(2)} · Pago: ${sale.metodo_pago} · ${sale.productos.length} partida(s)${sale.caja_nombre ? ` · Caja: ${sale.caja_nombre}` : ''}`,
    {
      modulo: 'pos_ventas',
      tipo: 'venta',
      entidad: `Venta #${sale.id}`,
      role: actor?.role,
    }
  );
  res.json(sale);
});

app.post('/api/pos/sales/:id/return', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const folio = Number(req.params.id);
  const { items } = req.body as { items: Array<{ codigo: string; cantidad: number }> };

  const ventasPath = getCompanyFile(companyId, 'logs/ventas.json');
  const ventas = loadJson<SaleRecord[]>(ventasPath, []);
  const sale = ventas.find((v) => v.id === folio);
  if (!sale) {
    res.status(404).json({ error: 'Ticket no encontrado' });
    return;
  }

  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);

  let refund = 0;
  let allReturned = true;

  for (const line of sale.productos) {
    const reqItem = items.find((i) => i.codigo === line.codigo);
    const alreadyDev = line.devuelta || 0;
    const maxCanReturn = Math.max(0, line.cantidad - alreadyDev);
    const qty = reqItem ? Math.min(maxCanReturn, Math.max(0, Number(reqItem.cantidad))) : 0;
    if (qty > 0) {
      refund += qty * line.precio_venta;
      line.devuelta = alreadyDev + qty;
      const prod = inv.find((p) => p.codigo === line.codigo);
      if (prod && prod.control_inventario !== false) {
        prod.stock = Number(((prod.stock || 0) + qty).toFixed(3));
      }
    }
    if ((line.devuelta || 0) < line.cantidad) {
      allReturned = false;
    }
  }

  if (refund <= 0) {
    res.status(400).json({ error: 'No hay cantidades válidas por devolver' });
    return;
  }

  if (allReturned) sale.devuelta_totalmente = true;
  sale.procesado_por = username;
  saveJson(ventasPath, ventas);
  saveJson(invPath, inv);

  const nowStr = formatDateTime12h(new Date());
  if (sale.metodo_pago === 'Crédito') {
    const ccPath = getCompanyFile(companyId, 'logs/cuentas_clientes.json');
    const cc = loadJson<AccountLedgerEntry[]>(ccPath, []);
    cc.push({
      id: `${Date.now()}`,
      fecha_hora: nowStr,
      cliente: sale.cliente,
      tipo: 'Abono',
      monto: refund,
      concepto: `Devolución Folio #${sale.id}`,
      usuario: username,
    });
    saveJson(ccPath, cc);
    broadcastToCompany(companyId, 'actualizar_cuentas_clientes', cc);
  } else {
    const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
    const caja = loadJson<CashMovement[]>(cajaPath, []);
    caja.push({
      id: `${Date.now()}`,
      fecha_hora: nowStr,
      tipo: 'Salida',
      monto: refund,
      concepto: `Devolución Folio #${sale.id}`,
      metodo_pago: sale.metodo_pago,
      usuario: username,
    });
    saveJson(cajaPath, caja);
    broadcastToCompany(companyId, 'actualizar_caja', caja);
  }

  broadcastToCompany(companyId, 'actualizar_ventas', ventas);
  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  recordAudit(
    companyId,
    req,
    username,
    'Devolución Venta',
    `Folio #${folio} · Cliente: ${sale.cliente} · Reembolso: $${refund.toFixed(2)} · ${allReturned ? 'Total' : 'Parcial'}`,
    { modulo: 'pos_ventas', tipo: 'devolucion', entidad: `Venta #${folio}` }
  );

  res.json({ folio, reembolso: refund });
});

app.post('/api/pos/quotes', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const body = req.body as Omit<QuoteRecord, 'id' | 'fecha_registro' | 'estado' | 'registrado_por'>;
  const p = getCompanyFile(companyId, 'logs/cotizaciones.json');
  const quotes = loadJson<QuoteRecord[]>(p, []);
  if (body.clientTxId && quotes.some((q) => q.clientTxId === body.clientTxId)) {
    res.json(quotes);
    return;
  }
  const nextId = quotes.length > 0 ? Math.max(...quotes.map((q) => q.id)) + 1 : 5001;
  quotes.push({
    id: nextId,
    clientTxId: body.clientTxId,
    fecha_registro: formatDateTime12h(new Date()),
    cliente: body.cliente || 'Público General',
    vigencia: body.vigencia || '',
    productos: body.productos || [],
    total: Number(body.total || 0),
    estado: 'Pendiente',
    registrado_por: username,
  });
  saveJson(p, quotes);
  broadcastToCompany(companyId, 'actualizar_cotizaciones', quotes);
  recordAudit(
    companyId,
    req,
    username,
    'Crea Cotización',
    `Cotización #${nextId} · Cliente: ${body.cliente || 'Público General'} · Total: $${Number(body.total || 0).toFixed(2)}`,
    { modulo: 'pos_ventas', tipo: 'crear', entidad: `Cotización #${nextId}` }
  );
  res.json(quotes);
});

app.patch('/api/pos/quotes/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const id = Number(req.params.id);
  const { estado } = req.body as { estado: QuoteRecord['estado'] };
  const p = getCompanyFile(companyId, 'logs/cotizaciones.json');
  const quotes = loadJson<QuoteRecord[]>(p, []);
  const q = quotes.find((x) => x.id === id);
  if (q && estado) {
    const prevEstado = q.estado;
    q.estado = estado;
    saveJson(p, quotes);
    broadcastToCompany(companyId, 'actualizar_cotizaciones', quotes);
    recordAudit(
      companyId,
      req,
      req.auth!.username!,
      'Actualiza Cotización',
      `Cotización #${id} (${q.cliente}) · Estado: ${prevEstado} → ${estado}`,
      {
        modulo: 'pos_ventas',
        tipo: 'editar',
        entidad: `Cotización #${id}`,
        cambios: [{ campo: 'Estado', antes: prevEstado, despues: estado }],
      }
    );
  }
  res.json(quotes);
});

const invoiceScanUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

app.post(
  '/api/pos/purchases/scan-invoice',
  requireUserAuth,
  invoiceScanUpload.single('file'),
  async (req: AuthedRequest, res) => {
    const companyId = req.auth!.companyId;
    const username = req.auth!.username!;
    const actor = findUserByIdentifier(companyId, username);
    const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
    const canPur =
      isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
    if (!canPur) {
      res.status(403).json({ error: 'No tienes permiso para escanear facturas de compra' });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({
        error: 'Captura una foto o adjunta una factura (JPG, PNG, WEBP, PDF o XML CFDI).',
      });
      return;
    }

    const inv = loadJson<ProductItem[]>(getCompanyFile(companyId, 'config/inventario.json'), []);
    const suppliers = loadJson<SupplierItem[]>(getCompanyFile(companyId, 'config/proveedores.json'), []);
    const catCfg = loadJson<{ ivaDefault?: number }>(
      getCompanyFile(companyId, 'config/pos_catalogo.json'),
      {}
    );
    const reqTax = Number((req.body as { defaultTaxPct?: string })?.defaultTaxPct);
    const defaultTaxPct = Number.isFinite(reqTax)
      ? reqTax
      : Number.isFinite(Number(catCfg.ivaDefault))
      ? Number(catCfg.ivaDefault)
      : 16;
    const notes = String((req.body as { notes?: string })?.notes ?? '');

    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const isXml =
      ext === '.xml' ||
      mime === 'text/xml' ||
      mime === 'application/xml' ||
      (file.buffer.slice(0, 120).toString('utf8').includes('<cfdi:Comprobante'));

    try {
      if (isXml) {
        const result = parseCfdiXmlInvoice({
          xmlText: file.buffer.toString('utf8'),
          inventory: inv,
          suppliers,
          defaultTaxPct,
        });
        res.json(result);
        return;
      }

      const ai = getServerGemini();
      if (!ai) {
        res.status(503).json({
          error:
            'El escáner visual con IA para fotos y PDF requiere configurar GEMINI_API_KEY en el servidor (Settings > Secrets en la nube, o archivo .env en tu PC servidor). Mientras tanto, puedes subir facturas XML (CFDI) directamente.',
        });
        return;
      }

      const result = await scanInvoiceWithAi({
        ai,
        fileName: file.originalname,
        mimeType: file.mimetype || '',
        buffer: file.buffer,
        inventory: inv,
        suppliers,
        defaultTaxPct,
        notes,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo escanear la factura.',
      });
    }
  }
);

app.post('/api/pos/purchases', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canPur = isAdm || (actor?.modulos?.punto_venta !== false && actor?.modulos?.inventario_compras !== false);
  if (!canPur) {
    res.status(403).json({ error: 'No tienes permiso para registrar compras e ingresos de inventario' });
    return;
  }
  const body = req.body as Omit<PurchaseRecord, 'id' | 'fecha_registro' | 'registrado_por'>;
  if (!body.productos || body.productos.length === 0) {
    res.status(400).json({ error: 'Compra sin productos' });
    return;
  }

  const p = getCompanyFile(companyId, 'config/compras.json');
  const purchases = loadJson<PurchaseRecord[]>(p, []);
  if (body.clientTxId) {
    const existingPur = purchases.find((c) => c.clientTxId === body.clientTxId);
    if (existingPur) {
      res.json(existingPur);
      return;
    }
  }

  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);

  // Validate duplicate provider codes against other products BEFORE saving purchase or mutating inventory
  for (const line of body.productos) {
    const provCode = String(line.clave_proveedor || '').trim();
    if (!provCode) continue;
    const low = provCode.toLowerCase();
    const conflict = inv.find(
      (item) =>
        item.codigo.trim().toLowerCase() !== String(line.codigo || '').trim().toLowerCase() &&
        (item.codigo.trim().toLowerCase() === low ||
          (item.codigos || []).some((c) => String(c || '').trim().toLowerCase() === low))
    );
    if (conflict) {
      res.status(409).json({
        error: `El código de proveedor "${provCode}" ya está asignado a ${conflict.codigo} - ${conflict.descripcion}.`,
      });
      return;
    }
  }

  // Also prevent duplicate provider codes assigned to two different products within the same purchase
  const batchCodeMap = new Map<string, string>();
  for (const line of body.productos) {
    const provCode = String(line.clave_proveedor || '').trim();
    if (!provCode) continue;
    const low = provCode.toLowerCase();
    const prodCodeLow = String(line.codigo || '').trim().toLowerCase();
    const prevOwner = batchCodeMap.get(low);
    if (prevOwner && prevOwner !== prodCodeLow) {
      res.status(409).json({
        error: `El código de proveedor "${provCode}" está repetido en dos productos distintos dentro de la misma compra.`,
      });
      return;
    }
    batchCodeMap.set(low, prodCodeLow);
  }

  const nowStr = formatDateTime12h(new Date());
  const nextId = purchases.length > 0 ? Math.max(...purchases.map((c) => c.id)) + 1 : 2001;

  const rec: PurchaseRecord = {
    id: nextId,
    clientTxId: body.clientTxId,
    fecha_registro: nowStr,
    proveedor: body.proveedor || 'General',
    folio_factura: body.folio_factura || '',
    fecha_factura: body.fecha_factura || '',
    fecha_entrega: body.fecha_entrega || '',
    estado: body.estado || 'Pendiente',
    fecha_pago: body.fecha_pago || '',
    metodo_pago: body.metodo_pago || 'Efectivo',
    productos: body.productos,
    total: Number(body.total || 0),
    registrado_por: username,
    documento_adjunto: body.documento_adjunto || undefined,
    documento_nombre: body.documento_nombre || undefined,
    documento_tipo:
      body.documento_tipo === 'cotizacion' || body.documento_tipo === 'factura'
        ? body.documento_tipo
        : undefined,
  };
  purchases.push(rec);
  saveJson(p, purchases);

  const catCfgPath = getCompanyFile(companyId, 'config/pos_catalogo.json');
  const catCfg = loadJson<{
    ivaDefault?: number;
    priceTiers?: Array<{ nombre: string; utilidadPct: number }>;
  }>(catCfgPath, {});
  const defaultIva = Number.isFinite(Number(catCfg.ivaDefault)) ? Number(catCfg.ivaDefault) : 16;
  const defaultTiers =
    Array.isArray(catCfg.priceTiers) && catCfg.priceTiers.length > 0
      ? catCfg.priceTiers
      : [
          { nombre: 'Público', utilidadPct: 30 },
          { nombre: 'Mayoreo', utilidadPct: 25 },
          { nombre: 'Taller / Especial', utilidadPct: 20 },
          { nombre: 'Distribuidor', utilidadPct: 15 },
        ];

  for (const line of rec.productos) {
    const existing = inv.find((item) => item.codigo === line.codigo);
    const netUnitCost = Number(line.precio_compra || 0);
    const taxPct = Number.isFinite(Number(line.impuestos)) ? Number(line.impuestos) : defaultIva;
    const provCode = String(line.clave_proveedor || '').trim();
    const costWithTax = Number((netUnitCost * (1 + taxPct / 100)).toFixed(2));
    if (existing) {
      const prevSnapshot: ProductItem = { ...existing };
      existing.stock = Number(((existing.stock || 0) + Number(line.cantidad)).toFixed(3));
      existing.costo_neto = netUnitCost;
      if (line.unidad) existing.unidad = line.unidad;
      if (Number.isFinite(Number(line.impuestos))) existing.impuestos = taxPct;
      if (provCode) {
        const merged = new Set([existing.codigo, ...(existing.codigos || []), provCode]);
        existing.codigos = Array.from(merged).filter(Boolean);
      }
      if (rec.proveedor) {
        const list = Array.isArray(existing.proveedores_costos) ? [...existing.proveedores_costos] : [];
        const pIdx = list.findIndex((sc) => sc.prov === rec.proveedor);
        const entry = { prov: rec.proveedor, costo_sin_impuesto: netUnitCost, costo_con_impuesto: costWithTax };
        if (pIdx >= 0) list[pIdx] = entry;
        else list.push(entry);
        existing.proveedores_costos = list;
      }
      if (Array.isArray(line.precios) && line.precios.length > 0) {
        existing.precios = line.precios.map((n) => Number(n || 0));
      }
      if (Array.isArray(line.precios_con_impuesto) && line.precios_con_impuesto.length > 0) {
        existing.precios_con_impuesto = line.precios_con_impuesto.map((n) => Number(n || 0));
        existing.precio_1 = Number(existing.precios_con_impuesto[0] || existing.precio_1 || 0);
      }
      if (Array.isArray(line.utilidades) && line.utilidades.length > 0) {
        existing.utilidades = line.utilidades.map((n) => Number(n || 0));
      }
      const changes = diffProductFields(prevSnapshot, existing);
      appendPosProductHistory(companyId, {
        accion: 'stock',
        producto_codigo: existing.codigo,
        producto_descripcion: existing.descripcion,
        usuario: username,
        usuario_id: actor?.id,
        usuario_role: actor?.role,
        origen: `Compra #${rec.id} (${rec.proveedor})`,
        resumen: `Entrada +${Number(line.cantidad)} ${existing.unidad || 'PZA'} por compra${rec.folio_factura ? ` · Folio ${rec.folio_factura}` : ''}`,
        cambios: changes,
      });
    } else {
      const utils = Array.isArray(line.utilidades) && line.utilidades.length > 0
        ? line.utilidades.map((n) => Number(n || 0))
        : defaultTiers.map((t) => Number(t.utilidadPct || 0));
      const noTaxPrices = Array.isArray(line.precios) && line.precios.length > 0
        ? line.precios.map((n) => Number(n || 0))
        : utils.map((u) => Number((netUnitCost * (1 + u / 100)).toFixed(2)));
      const withTaxPrices = Array.isArray(line.precios_con_impuesto) && line.precios_con_impuesto.length > 0
        ? line.precios_con_impuesto.map((n) => Number(n || 0))
        : noTaxPrices.map((np) => Number((np * (1 + taxPct / 100)).toFixed(2)));
      const newProd: ProductItem = {
        codigo: line.codigo,
        codigos: Array.from(new Set([line.codigo, provCode].filter(Boolean))),
        fotos: [],
        descripcion: line.descripcion,
        departamento: 'General',
        categoria: 'General',
        unidad: line.unidad || 'PZA',
        control_inventario: true,
        impuestos: taxPct,
        proveedores_costos: [
          {
            prov: rec.proveedor,
            costo_sin_impuesto: netUnitCost,
            costo_con_impuesto: costWithTax,
          },
        ],
        costo_neto: netUnitCost,
        precios: noTaxPrices,
        precios_con_impuesto: withTaxPrices,
        utilidades: utils,
        precio_1: Number(withTaxPrices[0] || 0),
        stock: Number(line.cantidad),
      };
      inv.push(newProd);
      appendPosProductHistory(companyId, {
        accion: 'crear',
        producto_codigo: newProd.codigo,
        producto_descripcion: newProd.descripcion,
        usuario: username,
        usuario_id: actor?.id,
        usuario_role: actor?.role,
        origen: `Compra #${rec.id} (${rec.proveedor})`,
        resumen: `Alta desde compra · +${newProd.stock} ${newProd.unidad} · Precio $${Number(newProd.precio_1 || 0).toFixed(2)}`,
      });
    }
  }
  saveJson(invPath, inv);

  if (rec.estado === 'Pagada' && rec.metodo_pago === 'Efectivo') {
    const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
    const caja = loadJson<CashMovement[]>(cajaPath, []);
    caja.push({
      id: `${Date.now()}`,
      clientTxId: body.clientTxId,
      fecha_hora: nowStr,
      tipo: 'Salida',
      monto: rec.total,
      concepto: `Pago Compra #${rec.id} (${rec.proveedor})`,
      metodo_pago: 'Efectivo',
      usuario: username,
    });
    saveJson(cajaPath, caja);
    broadcastToCompany(companyId, 'actualizar_caja', caja);
  }

  broadcastToCompany(companyId, 'actualizar_compras', purchases);
  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  recordAudit(
    companyId,
    req,
    username,
    'Compra POS',
    `Compra #${rec.id} · Proveedor: ${rec.proveedor} · Total: $${rec.total.toFixed(2)} · Estado: ${rec.estado} · ${rec.productos.length} partida(s)${rec.folio_factura ? ` · Factura: ${rec.folio_factura}` : ''}`,
    { modulo: 'pos_compras', tipo: 'compra', entidad: `Compra #${rec.id}`, role: actor?.role }
  );
  res.json(rec);
});

app.post('/api/pos/cash', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { tipo, monto, concepto, metodo_pago, clientTxId, corte_detalle, caja_id, caja_nombre } =
    req.body as Partial<CashMovement> & { clientTxId?: string };
  if (!tipo || monto === undefined || !concepto?.trim()) {
    res.status(400).json({ error: 'Datos de caja incompletos' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/caja.json');
  const caja = loadJson<CashMovement[]>(p, []);
  if (clientTxId && caja.some((m) => m.clientTxId === clientTxId)) {
    res.json(caja);
    return;
  }
  const entry: CashMovement = {
    id: `${Date.now()}`,
    clientTxId,
    fecha_hora: formatDateTime12h(new Date()),
    tipo,
    monto: Number(monto),
    concepto: concepto.trim(),
    metodo_pago: metodo_pago || 'Efectivo',
    usuario: username,
    ...(tipo === 'Corte' && corte_detalle ? { corte_detalle } : {}),
    ...(caja_id ? { caja_id: String(caja_id).slice(0, 64) } : {}),
    ...(caja_nombre ? { caja_nombre: String(caja_nombre).slice(0, 80) } : {}),
  };
  caja.push(entry);
  saveJson(p, caja);
  broadcastToCompany(companyId, 'actualizar_caja', caja);
  recordAudit(
    companyId,
    req,
    username,
    tipo === 'Corte' ? 'Corte de Caja' : `${tipo} de Caja`,
    `${tipo} · $${Number(monto).toFixed(2)} (${entry.metodo_pago}) · ${entry.concepto}${entry.caja_nombre ? ` · Caja: ${entry.caja_nombre}` : ''}${tipo === 'Corte' && corte_detalle ? ` · Contado: $${Number(corte_detalle.totalContado || 0).toFixed(2)} · Dif: $${Number(corte_detalle.totalDiferencia || 0).toFixed(2)}` : ''}`,
    { modulo: 'pos_caja', tipo: tipo === 'Salida' ? 'cargo' : tipo === 'Entrada' ? 'abono' : 'config', entidad: entry.caja_nombre || 'Caja' }
  );
  res.json(caja);
});

// POS Orders (Pedidos), CFDI Invoice Requests, and Labeling Scale Config
app.get('/api/pos/orders', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'logs/pedidos_pos.json');
  res.json(loadJson<PosOrderRecord[]>(p, []));
});

app.post('/api/pos/orders', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const body = req.body as Partial<PosOrderRecord>;
  if (!body.productos || !Array.isArray(body.productos) || body.productos.length === 0) {
    res.status(400).json({ error: 'Pedido sin productos' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/pedidos_pos.json');
  const orders = loadJson<PosOrderRecord[]>(p, []);
  const nextId = orders.length > 0 ? Math.max(...orders.map((o) => o.id)) + 1 : 7001;
  const order: PosOrderRecord = {
    id: nextId,
    fecha_registro: formatDateTime12h(new Date()),
    cliente: (body.cliente || 'Público General').trim(),
    telefono: (body.telefono || '').trim(),
    nota: (body.nota || '').trim(),
    productos: body.productos,
    total: Number(body.total || 0),
    estado: 'Pendiente',
    registrado_por: username,
  };
  orders.push(order);
  saveJson(p, orders);
  recordAudit(
    companyId,
    req,
    username,
    'Crea Pedido POS',
    `Pedido #${nextId} · Cliente: ${order.cliente} · Total: $${order.total.toFixed(2)} · ${order.productos.length} partida(s)`,
    { modulo: 'pos_ventas', tipo: 'crear', entidad: `Pedido #${nextId}` }
  );
  res.json(orders);
});

app.patch('/api/pos/orders/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const id = Number(req.params.id);
  const { estado } = (req.body || {}) as { estado?: PosOrderRecord['estado'] };
  const p = getCompanyFile(companyId, 'logs/pedidos_pos.json');
  const orders = loadJson<PosOrderRecord[]>(p, []);
  const found = orders.find((o) => o.id === id);
  if (found && estado) {
    const prevEstado = found.estado;
    found.estado = estado;
    saveJson(p, orders);
    recordAudit(
      companyId,
      req,
      req.auth!.username!,
      'Actualiza Pedido POS',
      `Pedido #${id} (${found.cliente}) · Estado: ${prevEstado} → ${estado}`,
      {
        modulo: 'pos_ventas',
        tipo: 'editar',
        entidad: `Pedido #${id}`,
        cambios: [{ campo: 'Estado', antes: prevEstado, despues: estado }],
      }
    );
  }
  res.json(orders);
});

app.delete('/api/pos/orders/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const id = Number(req.params.id);
  const p = getCompanyFile(companyId, 'logs/pedidos_pos.json');
  const prevOrders = loadJson<PosOrderRecord[]>(p, []);
  const targetOrder = prevOrders.find((o) => o.id === id);
  const orders = prevOrders.filter((o) => o.id !== id);
  saveJson(p, orders);
  if (targetOrder) {
    recordAudit(
      companyId,
      req,
      req.auth!.username!,
      'Elimina Pedido POS',
      `Eliminó pedido #${id} (${targetOrder.cliente}) · Total: $${Number(targetOrder.total || 0).toFixed(2)}`,
      { modulo: 'pos_ventas', tipo: 'eliminar', entidad: `Pedido #${id}` }
    );
  }
  res.json(orders);
});

app.get('/api/pos/cfdi-requests', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'logs/cfdi_requests.json');
  res.json(loadJson<CfdiRequestRecord[]>(p, []));
});

app.post('/api/pos/cfdi-requests', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const body = (req.body || {}) as Partial<CfdiRequestRecord>;
  if (!body.saleId || !body.rfc?.trim() || !body.razonSocial?.trim()) {
    res.status(400).json({ error: 'Ticket, RFC y Razón Social son obligatorios' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/cfdi_requests.json');
  const list = loadJson<CfdiRequestRecord[]>(p, []);
  const rec: CfdiRequestRecord = {
    id: `CFDI-${Date.now()}`,
    saleId: Number(body.saleId),
    total: Number(body.total || 0),
    fecha_solicitud: formatDateTime12h(new Date()),
    rfc: body.rfc.trim().toUpperCase().slice(0, 15),
    razonSocial: body.razonSocial.trim().slice(0, 160),
    usoCfdi: (body.usoCfdi || 'G03').trim(),
    regimenFiscal: (body.regimenFiscal || '601').trim(),
    codigoPostal: (body.codigoPostal || '').trim().slice(0, 10),
    correo: (body.correo || '').trim().slice(0, 120),
    notas: (body.notas || '').trim().slice(0, 300),
    estado: 'Solicitada',
    solicitado_por: username,
  };
  list.push(rec);
  saveJson(p, list);
  const audit = appendAudit(
    companyId,
    username,
    'Solicitud CFDI',
    `Ticket #${rec.saleId} · RFC ${rec.rfc} · $${rec.total.toFixed(2)}`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(rec);
});

const DEFAULT_SCALE_CONFIG: ScaleConfig = {
  enabled: false,
  prefix: '20',
  pluDigits: 5,
  valueMode: 'weight',
  valueDigits: 5,
  decimals: 3,
  unit: 'kg',
};

app.get('/api/pos/scale-config', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'config/bascula.json');
  res.json({ ...DEFAULT_SCALE_CONFIG, ...loadJson<Partial<ScaleConfig>>(p, {}) });
});

app.post('/api/pos/scale-config', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const body = (req.body || {}) as Partial<ScaleConfig>;
  const cfg: ScaleConfig = {
    enabled: Boolean(body.enabled),
    prefix: String(body.prefix || '20').replace(/\D/g, '').slice(0, 3) || '20',
    pluDigits: Math.max(3, Math.min(7, Number(body.pluDigits || 5))),
    valueMode: body.valueMode === 'price' ? 'price' : 'weight',
    valueDigits: Math.max(3, Math.min(6, Number(body.valueDigits || 5))),
    decimals: Math.max(0, Math.min(4, Number(body.decimals ?? 3))),
    unit: body.unit === 'g' ? 'g' : 'kg',
  };
  saveJson(getCompanyFile(companyId, 'config/bascula.json'), cfg);
  res.json(cfg);
});

const DEFAULT_POS_CATALOG_CONFIG = {
  ivaDefault: 16,
  applyDefaultsOnPurchase: true,
  priceTiers: [
    { nombre: 'Público', utilidadPct: 30 },
    { nombre: 'Mayoreo', utilidadPct: 25 },
    { nombre: 'Taller / Especial', utilidadPct: 20 },
    { nombre: 'Distribuidor', utilidadPct: 15 },
  ],
};

app.get('/api/pos/catalog-config', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'config/pos_catalogo.json');
  const stored = loadJson<Partial<typeof DEFAULT_POS_CATALOG_CONFIG>>(p, {});
  res.json({
    ivaDefault: Number.isFinite(Number(stored.ivaDefault)) ? Number(stored.ivaDefault) : DEFAULT_POS_CATALOG_CONFIG.ivaDefault,
    applyDefaultsOnPurchase:
      typeof stored.applyDefaultsOnPurchase === 'boolean'
        ? stored.applyDefaultsOnPurchase
        : DEFAULT_POS_CATALOG_CONFIG.applyDefaultsOnPurchase,
    priceTiers:
      Array.isArray(stored.priceTiers) && stored.priceTiers.length > 0
        ? stored.priceTiers.slice(0, 6).map((t, i) => ({
            nombre: String(t?.nombre || `Lista ${i + 1}`).trim().slice(0, 32) || `Lista ${i + 1}`,
            utilidadPct: Math.max(0, Math.min(1000, Number(t?.utilidadPct ?? 0))),
          }))
        : DEFAULT_POS_CATALOG_CONFIG.priceTiers,
  });
});

app.post('/api/pos/catalog-config', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canCfg = isAdm || Boolean(actor?.modulos?.inventario_compras);
  if (!canCfg) {
    res.status(403).json({ error: 'No tienes permiso para configurar el catálogo del Punto de Venta' });
    return;
  }
  const body = (req.body || {}) as Partial<typeof DEFAULT_POS_CATALOG_CONFIG>;
  const rawTiers = Array.isArray(body.priceTiers) ? body.priceTiers.slice(0, 6) : DEFAULT_POS_CATALOG_CONFIG.priceTiers;
  const cfg = {
    ivaDefault: Math.max(0, Math.min(100, Number.isFinite(Number(body.ivaDefault)) ? Number(body.ivaDefault) : 16)),
    applyDefaultsOnPurchase: body.applyDefaultsOnPurchase !== false,
    priceTiers:
      rawTiers.length > 0
        ? rawTiers.map((t, i) => ({
            nombre: String(t?.nombre || `Lista ${i + 1}`).trim().slice(0, 32) || `Lista ${i + 1}`,
            utilidadPct: Math.max(0, Math.min(1000, Number.isFinite(Number(t?.utilidadPct)) ? Number(t?.utilidadPct) : 0)),
          }))
        : DEFAULT_POS_CATALOG_CONFIG.priceTiers,
  };
  saveJson(getCompanyFile(companyId, 'config/pos_catalogo.json'), cfg);
  const audit = appendAudit(companyId, username, 'Config POS Catálogo', `${cfg.priceTiers.length} precios · IVA ${cfg.ivaDefault}%`);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(cfg);
});

// ==========================================
// POS FULL SETTINGS (Ticket Format, Registers, Branches, Digital Dispatch, 10 Layouts)
// ==========================================
const VALID_POS_LAYOUTS = new Set<PosDashboardLayoutId>([
  'clasico',
  'invertido',
  'supermercado',
  'tactil_pro',
  'compacto_lista',
  'ejecutivo_kpi',
  'boutique_visual',
  'terminal_oscuro',
  'flujo_horizontal',
  'express_mostrador',
]);

function buildDefaultPosSettings(companyName: string, companyEmail = ''): PosSettingsConfig {
  return {
    dashboardLayout: 'clasico',
    registers: [
      { id: 'caja_1', numero: '1', nombre: 'Caja Principal', sucursal: 'Matriz', activa: true },
    ],
    branches: [
      { id: 'bodega_matriz', nombre: 'Matriz / Bodega Principal', direccion: '', telefono: '', esPrincipal: true },
    ],
    ticketFormat: {
      encabezado: companyName || 'Mi Empresa',
      piePagina: 'Gracias Por Su Preferencia',
      paginaWeb: '',
      telefonoEmpresa: '',
      direccionEmpresa: '',
      saludoDigital: '¡Hola! Te compartimos tu comprobante de compra. Gracias por tu preferencia.',
      mostrarAlmacen: false,
      mostrarLogotipo: true,
      mostrarTelefono: true,
      mostrarUsuario: false,
      mostrarVendedor: false,
      mostrarLeyendaImpuestos: true,
      mostrarDescuento: true,
      mostrarTipoCambio: false,
      mostrarCodigoQR: true,
      mostrarComentario: true,
      mostrarCodigoDocumento: false,
      mostrarDomicilioCliente: true,
      mostrarClaveProducto: false,
      mostrarComentarioProducto: true,
      desglosarPaquetes: false,
      desglosarLotes: false,
    },
    digitalDispatch: {
      evitarImpresionAutomatica: false,
      whatsappEnabled: true,
      whatsappPhone: '',
      whatsappLinked: false,
      whatsappTemplate:
        '¡Hola {cliente}! Gracias por comprar en {empresa}. Tu {documento} #{folio} por ${total} MXN está listo. {saludo}',
      gmailEnabled: true,
      gmailAddress: companyEmail,
      gmailSubjectTemplate: '{documento} #{folio} — {empresa}',
      gmailTemplate:
        'Hola {cliente},\n\nAdjuntamos el detalle de tu {documento} #{folio} realizado en {empresa} por un total de ${total} MXN.\n\n{saludo}',
    },
  };
}

app.get('/api/pos/settings', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const comp = loadCompanies().find((c) => c.id === companyId);
  const defaults = buildDefaultPosSettings(comp?.nombre || 'Mi Empresa', comp?.correo || '');
  const p = getCompanyFile(companyId, 'config/pos_settings.json');
  const stored = loadJson<Partial<PosSettingsConfig>>(p, {});
  const merged: PosSettingsConfig = {
    dashboardLayout: VALID_POS_LAYOUTS.has(stored.dashboardLayout as PosDashboardLayoutId)
      ? (stored.dashboardLayout as PosDashboardLayoutId)
      : defaults.dashboardLayout,
    registers:
      Array.isArray(stored.registers) && stored.registers.length > 0
        ? stored.registers
        : defaults.registers,
    branches:
      Array.isArray(stored.branches) && stored.branches.length > 0
        ? stored.branches
        : defaults.branches,
    ticketFormat: { ...defaults.ticketFormat, ...(stored.ticketFormat || {}) },
    digitalDispatch: { ...defaults.digitalDispatch, ...(stored.digitalDispatch || {}) },
  };
  res.json(merged);
});

app.post('/api/pos/settings', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canCfg = isAdm || Boolean(actor?.modulos?.inventario_compras) || Boolean(actor?.modulos?.configuracion);
  if (!canCfg) {
    res.status(403).json({ error: 'No tienes permiso para modificar la configuración de Punto de Venta' });
    return;
  }
  const comp = loadCompanies().find((c) => c.id === companyId);
  const defaults = buildDefaultPosSettings(comp?.nombre || 'Mi Empresa', comp?.correo || '');
  const p = getCompanyFile(companyId, 'config/pos_settings.json');
  const prev = loadJson<Partial<PosSettingsConfig>>(p, {});
  const body = (req.body || {}) as Partial<PosSettingsConfig>;

  const nextLayout = VALID_POS_LAYOUTS.has(body.dashboardLayout as PosDashboardLayoutId)
    ? (body.dashboardLayout as PosDashboardLayoutId)
    : VALID_POS_LAYOUTS.has(prev.dashboardLayout as PosDashboardLayoutId)
    ? (prev.dashboardLayout as PosDashboardLayoutId)
    : defaults.dashboardLayout;

  const registers = Array.isArray(body.registers)
    ? body.registers
        .filter((r) => r && (r.nombre || r.numero))
        .slice(0, 50)
        .map((r, i) => ({
          id: String(r.id || `caja_${Date.now()}_${i}`).slice(0, 64),
          numero: String(r.numero || i + 1).trim().slice(0, 16),
          nombre: String(r.nombre || `Caja ${i + 1}`).trim().slice(0, 60),
          sucursal: String(r.sucursal || 'Matriz').trim().slice(0, 60),
          activa: r.activa !== false,
        }))
    : Array.isArray(prev.registers) && prev.registers.length > 0
    ? prev.registers
    : defaults.registers;

  const branches = Array.isArray(body.branches)
    ? body.branches
        .filter((b) => b && b.nombre)
        .slice(0, 40)
        .map((b, i) => ({
          id: String(b.id || `bodega_${Date.now()}_${i}`).slice(0, 64),
          nombre: String(b.nombre || '').trim().slice(0, 80),
          direccion: String(b.direccion || '').trim().slice(0, 200),
          telefono: String(b.telefono || '').trim().slice(0, 40),
          esPrincipal: Boolean(b.esPrincipal),
        }))
    : Array.isArray(prev.branches) && prev.branches.length > 0
    ? prev.branches
    : defaults.branches;

  const ticketFormat = {
    ...defaults.ticketFormat,
    ...(prev.ticketFormat || {}),
    ...(body.ticketFormat || {}),
  };
  ticketFormat.encabezado = String(ticketFormat.encabezado || '').slice(0, 120);
  ticketFormat.piePagina = String(ticketFormat.piePagina || '').slice(0, 200);
  ticketFormat.paginaWeb = String(ticketFormat.paginaWeb || '').slice(0, 160);
  ticketFormat.telefonoEmpresa = String(ticketFormat.telefonoEmpresa || '').slice(0, 40);
  ticketFormat.direccionEmpresa = String(ticketFormat.direccionEmpresa || '').slice(0, 200);
  ticketFormat.saludoDigital = String(ticketFormat.saludoDigital || '').slice(0, 300);

  const digitalDispatch = {
    ...defaults.digitalDispatch,
    ...(prev.digitalDispatch || {}),
    ...(body.digitalDispatch || {}),
  };
  digitalDispatch.whatsappPhone = String(digitalDispatch.whatsappPhone || '').replace(/[^\d+]/g, '').slice(0, 20);
  digitalDispatch.gmailAddress = String(digitalDispatch.gmailAddress || '').trim().slice(0, 120);
  digitalDispatch.whatsappTemplate = String(digitalDispatch.whatsappTemplate || '').slice(0, 600);
  digitalDispatch.gmailSubjectTemplate = String(digitalDispatch.gmailSubjectTemplate || '').slice(0, 160);
  digitalDispatch.gmailTemplate = String(digitalDispatch.gmailTemplate || '').slice(0, 1000);

  const merged: PosSettingsConfig = {
    dashboardLayout: nextLayout,
    registers: registers.length > 0 ? registers : defaults.registers,
    branches: branches.length > 0 ? branches : defaults.branches,
    ticketFormat,
    digitalDispatch,
  };
  saveJson(p, merged);
  broadcastToCompany(companyId, 'actualizar_pos_settings', merged);
  const audit = appendAudit(companyId, username, 'Configuración POS', `Diseño: ${nextLayout} · Cajas: ${merged.registers.length} · Bodegas: ${merged.branches.length}`);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(merged);
});

// Digital Dispatch Log (WhatsApp / Gmail receipts & quotes)
app.get('/api/pos/dispatch-logs', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'logs/envios_digitales.json');
  res.json(loadJson<DigitalDispatchLog[]>(p, []).slice(-200).reverse());
});

app.post('/api/pos/send-receipt', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const body = (req.body || {}) as Partial<DigitalDispatchLog>;
  if (!body.canal || !['whatsapp', 'gmail'].includes(body.canal)) {
    res.status(400).json({ error: 'Canal de envío inválido' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/envios_digitales.json');
  const logs = loadJson<DigitalDispatchLog[]>(p, []);
  const entry: DigitalDispatchLog = {
    id: `env_${Date.now()}`,
    fecha_hora: formatDateTime12h(new Date()),
    tipo: body.tipo === 'cotizacion' || body.tipo === 'factura' ? body.tipo : 'ticket',
    folio: Number(body.folio || 0),
    canal: body.canal,
    destino: String(body.destino || '').trim().slice(0, 140),
    cliente: String(body.cliente || 'Mostrador').trim().slice(0, 100),
    total: Number(body.total || 0),
    enviado_por: username,
  };
  logs.push(entry);
  saveJson(p, logs.slice(-1000));
  res.json({ ok: true, entry });
});

// ==========================================
// DELIVERY ROUTES & WAREHOUSE TRANSFERS (Repartidor / Entregas / Traslados)
// ==========================================
app.get('/api/pos/routes', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'logs/rutas_entregas.json');
  res.json(loadJson<DeliveryRouteRecord[]>(p, []).slice().reverse());
});

app.post('/api/pos/routes', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canRoute =
    isAdm ||
    actor?.role === 'repartidor' ||
    Boolean(actor?.modulos?.inventario_compras) ||
    Boolean(actor?.modulos?.repartidor);
  if (!canRoute) {
    res.status(403).json({ error: 'No tienes permiso para crear salidas de ruta o traslados' });
    return;
  }
  const body = (req.body || {}) as Partial<DeliveryRouteRecord>;
  const lines = Array.isArray(body.productos) ? body.productos.filter((l) => l && l.codigo && Number(l.cantidad_enviada) > 0) : [];
  if (lines.length === 0) {
    res.status(400).json({ error: 'Agrega al menos un producto para dar salida a ruta' });
    return;
  }
  const repartidor = String(body.repartidor || username).trim().slice(0, 80);
  const tipo = body.tipo === 'traslado_bodega' ? 'traslado_bodega' : 'venta_ruta';
  if (tipo === 'traslado_bodega' && !String(body.destino_bodega || '').trim()) {
    res.status(400).json({ error: 'Selecciona la bodega o sucursal destino' });
    return;
  }

  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);

  // Deduct stock from main warehouse inventory into route inventory
  const cleanLines: DeliveryRouteLine[] = [];
  for (const line of lines) {
    const qty = Number(line.cantidad_enviada || 0);
    const prod = inv.find((item) => item.codigo === line.codigo);
    if (prod && prod.control_inventario !== false) {
      prod.stock = Number(((prod.stock || 0) - qty).toFixed(3));
    }
    cleanLines.push({
      codigo: String(line.codigo),
      descripcion: String(line.descripcion || prod?.descripcion || line.codigo),
      cantidad_enviada: qty,
      cantidad_vendida: 0,
      cantidad_recibida: 0,
      cantidad_devuelta: 0,
      precio_unitario: Number(line.precio_unitario ?? prod?.precio_1 ?? 0),
      precio_compra: Number(line.precio_compra ?? prod?.costo_neto ?? 0),
      unidad: line.unidad || prod?.unidad || 'PZA',
    });
  }
  saveJson(invPath, inv);

  const p = getCompanyFile(companyId, 'logs/rutas_entregas.json');
  const routes = loadJson<DeliveryRouteRecord[]>(p, []);
  const nextFolio = routes.length > 0 ? Math.max(...routes.map((r) => Number(r.folio || 0))) + 1 : 5001;
  const totalCargado = cleanLines.reduce((s, l) => s + l.cantidad_enviada * l.precio_unitario, 0);

  const rec: DeliveryRouteRecord = {
    id: `ruta_${Date.now()}`,
    folio: nextFolio,
    tipo,
    estado: 'En Ruta',
    repartidor,
    vehiculo: String(body.vehiculo || '').trim().slice(0, 60),
    origen_bodega: String(body.origen_bodega || 'Matriz / Bodega Principal').trim().slice(0, 80),
    destino_bodega: tipo === 'traslado_bodega' ? String(body.destino_bodega || '').trim().slice(0, 80) : undefined,
    cliente_referencia: String(body.cliente_referencia || '').trim().slice(0, 100),
    fecha_salida: formatDateTime12h(new Date()),
    comentario: String(body.comentario || '').trim().slice(0, 300),
    productos: cleanLines,
    total_cargado: Number(totalCargado.toFixed(2)),
    creado_por: username,
  };
  routes.push(rec);
  saveJson(p, routes);

  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  broadcastToCompany(companyId, 'actualizar_rutas', routes.slice().reverse());
  const audit = appendAudit(
    companyId,
    username,
    tipo === 'traslado_bodega' ? 'Salida Traslado Bodega' : 'Salida a Ruta',
    `Folio #${nextFolio} · Repartidor: ${repartidor} · ${cleanLines.length} art. · $${totalCargado.toFixed(2)}`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(rec);
});

app.post('/api/pos/routes/:id/settle-sales', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const routeId = req.params.id;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canSettle =
    isAdm ||
    actor?.role === 'repartidor' ||
    Boolean(actor?.modulos?.ventas) ||
    Boolean(actor?.modulos?.inventario_compras) ||
    Boolean(actor?.modulos?.repartidor);
  if (!canSettle) {
    res.status(403).json({ error: 'Sin permiso para liquidar rutas' });
    return;
  }

  const p = getCompanyFile(companyId, 'logs/rutas_entregas.json');
  const routes = loadJson<DeliveryRouteRecord[]>(p, []);
  const route = routes.find((r) => r.id === routeId);
  if (!route) {
    res.status(404).json({ error: 'Ruta no encontrada' });
    return;
  }
  if (route.estado !== 'En Ruta') {
    res.status(400).json({ error: 'Esta ruta ya fue cerrada' });
    return;
  }

  const {
    soldByCode = {},
    cliente = route.cliente_referencia || 'Ruta / Mostrador',
    metodo_pago = 'Efectivo',
    notas_cierre = '',
    caja_id,
    caja_nombre,
  } = (req.body || {}) as {
    soldByCode?: Record<string, number>;
    cliente?: string;
    metodo_pago?: string;
    notas_cierre?: string;
    caja_id?: string;
    caja_nombre?: string;
  };

  const nowStr = formatDateTime12h(new Date());
  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);
  const soldLines: Array<{
    codigo: string;
    descripcion: string;
    cantidad: number;
    precio_venta: number;
    precio_compra: number;
  }> = [];

  for (const line of route.productos) {
    const rawSold = Number(soldByCode[line.codigo] ?? 0);
    const sold = Math.max(0, Math.min(line.cantidad_enviada, rawSold));
    const returned = Number((line.cantidad_enviada - sold).toFixed(3));
    line.cantidad_vendida = sold;
    line.cantidad_devuelta = returned;
    if (sold > 0) {
      soldLines.push({
        codigo: line.codigo,
        descripcion: line.descripcion,
        cantidad: sold,
        precio_venta: line.precio_unitario,
        precio_compra: line.precio_compra || 0,
      });
    }
    if (returned > 0) {
      const prod = inv.find((item) => item.codigo === line.codigo);
      if (prod && prod.control_inventario !== false) {
        prod.stock = Number(((prod.stock || 0) + returned).toFixed(3));
      }
    }
  }
  saveJson(invPath, inv);

  const ticketsGenerados: number[] = [];
  let totalVendido = 0;
  let generatedSale: SaleRecord | null = null;

  if (soldLines.length > 0) {
    totalVendido = Number(soldLines.reduce((s, l) => s + l.cantidad * l.precio_venta, 0).toFixed(2));
    const ventasPath = getCompanyFile(companyId, 'logs/ventas.json');
    const ventas = loadJson<SaleRecord[]>(ventasPath, []);
    const nextSaleId = ventas.length > 0 ? Math.max(...ventas.map((v) => v.id)) + 1 : 1001;
    generatedSale = {
      id: nextSaleId,
      fecha_registro: nowStr,
      cliente: String(cliente || 'Mostrador').trim(),
      vendedor: route.repartidor,
      metodo_pago: metodo_pago || 'Efectivo',
      referencia: `Ruta #${route.folio}`,
      origen: 'Local',
      gastos_adicionales: [],
      comentario: notas_cierre ? `Liquidación Ruta #${route.folio}: ${notas_cierre}` : `Venta en Ruta #${route.folio}`,
      productos: soldLines,
      total: totalVendido,
      registrado_por: username,
      ruta_id: route.id,
      ...(caja_id ? { caja_id: String(caja_id).slice(0, 64) } : {}),
      ...(caja_nombre ? { caja_nombre: String(caja_nombre).slice(0, 80) } : {}),
    };
    ventas.push(generatedSale);
    saveJson(ventasPath, ventas);
    ticketsGenerados.push(nextSaleId);
    broadcastToCompany(companyId, 'actualizar_ventas', ventas);

    if (metodo_pago === 'Crédito') {
      const ccPath = getCompanyFile(companyId, 'logs/cuentas_clientes.json');
      const cc = loadJson<AccountLedgerEntry[]>(ccPath, []);
      cc.push({
        id: `${Date.now()}`,
        fecha_hora: nowStr,
        cliente: generatedSale.cliente,
        tipo: 'Cargo',
        monto: totalVendido,
        concepto: `Ticket Ruta #${nextSaleId} (Ruta #${route.folio})`,
        usuario: username,
      });
      saveJson(ccPath, cc);
      broadcastToCompany(companyId, 'actualizar_cuentas_clientes', cc);
    } else {
      const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
      const caja = loadJson<CashMovement[]>(cajaPath, []);
      caja.push({
        id: `${Date.now()}`,
        fecha_hora: nowStr,
        tipo: 'Entrada',
        monto: totalVendido,
        concepto: `Liquidación Ruta #${route.folio} · Ticket #${nextSaleId}`,
        metodo_pago: metodo_pago || 'Efectivo',
        usuario: username,
        ...(caja_id ? { caja_id: String(caja_id).slice(0, 64) } : {}),
        ...(caja_nombre ? { caja_nombre: String(caja_nombre).slice(0, 80) } : {}),
      });
      saveJson(cajaPath, caja);
      broadcastToCompany(companyId, 'actualizar_caja', caja);
    }
  }

  route.estado = 'Liquidada';
  route.fecha_cierre = nowStr;
  route.total_vendido = totalVendido;
  route.tickets_generados = ticketsGenerados;
  route.notas_cierre = String(notas_cierre || '').slice(0, 300);
  route.cerrado_por = username;
  saveJson(p, routes);

  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  broadcastToCompany(companyId, 'actualizar_rutas', routes.slice().reverse());
  const audit = appendAudit(
    companyId,
    username,
    'Liquidación de Ruta',
    `Ruta #${route.folio} · Vendido $${totalVendido.toFixed(2)}${ticketsGenerados.length ? ` · Ticket #${ticketsGenerados[0]}` : ''}`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json({ route, sale: generatedSale });
});

app.post('/api/pos/routes/:id/confirm-transfer', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const routeId = req.params.id;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canConfirm =
    isAdm ||
    actor?.role === 'repartidor' ||
    Boolean(actor?.modulos?.inventario_compras) ||
    Boolean(actor?.modulos?.repartidor);
  if (!canConfirm) {
    res.status(403).json({ error: 'Sin permiso para confirmar recepción en bodega' });
    return;
  }

  const p = getCompanyFile(companyId, 'logs/rutas_entregas.json');
  const routes = loadJson<DeliveryRouteRecord[]>(p, []);
  const route = routes.find((r) => r.id === routeId);
  if (!route) {
    res.status(404).json({ error: 'Traslado no encontrado' });
    return;
  }
  if (route.estado !== 'En Ruta') {
    res.status(400).json({ error: 'Este traslado ya fue cerrado' });
    return;
  }

  const { receivedByCode = {}, notas_cierre = '' } = (req.body || {}) as {
    receivedByCode?: Record<string, number>;
    notas_cierre?: string;
  };

  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);
  for (const line of route.productos) {
    const rawRec = receivedByCode[line.codigo];
    const recQty =
      rawRec !== undefined
        ? Math.max(0, Math.min(line.cantidad_enviada, Number(rawRec)))
        : line.cantidad_enviada;
    const diffBack = Number((line.cantidad_enviada - recQty).toFixed(3));
    line.cantidad_recibida = recQty;
    line.cantidad_devuelta = diffBack;
    if (diffBack > 0) {
      const prod = inv.find((item) => item.codigo === line.codigo);
      if (prod && prod.control_inventario !== false) {
        prod.stock = Number(((prod.stock || 0) + diffBack).toFixed(3));
      }
    }
  }
  saveJson(invPath, inv);

  route.estado = 'Recibida en Bodega';
  route.fecha_cierre = formatDateTime12h(new Date());
  route.notas_cierre = String(notas_cierre || '').slice(0, 300);
  route.cerrado_por = username;
  saveJson(p, routes);

  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  broadcastToCompany(companyId, 'actualizar_rutas', routes.slice().reverse());
  const audit = appendAudit(
    companyId,
    username,
    'Recepción en Bodega',
    `Traslado #${route.folio} confirmado en ${route.destino_bodega || 'Bodega'}`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  res.json(route);
});

app.post('/api/pos/routes/:id/cancel', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador' || Boolean(actor?.modulos?.inventario_compras);
  if (!isAdm) {
    res.status(403).json({ error: 'Solo administradores o encargados de inventario pueden cancelar rutas' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/rutas_entregas.json');
  const routes = loadJson<DeliveryRouteRecord[]>(p, []);
  const route = routes.find((r) => r.id === req.params.id);
  if (!route || route.estado !== 'En Ruta') {
    res.status(400).json({ error: 'La ruta no existe o ya fue cerrada' });
    return;
  }
  const invPath = getCompanyFile(companyId, 'config/inventario.json');
  const inv = loadJson<ProductItem[]>(invPath, []);
  for (const line of route.productos) {
    const prod = inv.find((item) => item.codigo === line.codigo);
    if (prod && prod.control_inventario !== false) {
      prod.stock = Number(((prod.stock || 0) + line.cantidad_enviada).toFixed(3));
    }
    line.cantidad_devuelta = line.cantidad_enviada;
  }
  saveJson(invPath, inv);
  route.estado = 'Cancelada';
  route.fecha_cierre = formatDateTime12h(new Date());
  route.cerrado_por = username;
  saveJson(p, routes);

  broadcastToCompany(companyId, 'actualizar_inventario', inv);
  broadcastToCompany(companyId, 'actualizar_rutas', routes.slice().reverse());
  res.json(route);
});

// ==========================================
// RESTAURANT & KDS
// ==========================================
app.post('/api/restaurant/tables', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const comp = loadCompanies().find((c) => c.id === companyId);
  if (comp && !comp.modulos?.restaurante) {
    res.status(403).json({ error: 'La empresa no tiene renta activa para Restaurante' });
    return;
  }
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  if (!isAdm && actor?.modulos?.restaurante === false) {
    res.status(403).json({ error: 'Tu usuario no tiene asignada operatividad de Restaurante' });
    return;
  }
  const { nombre } = req.body as { nombre?: string };
  if (!nombre?.trim()) {
    res.status(400).json({ error: 'Nombre de mesa requerido' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/restaurante_mesas.json');
  const mesas = loadJson<RestaurantTable[]>(p, []);
  mesas.push({
    id: `mesa_${Date.now()}`,
    nombre: nombre.trim(),
    abierta_por: username,
    fecha_apertura: formatDateTime12h(new Date()),
    platillos: [],
    total: 0,
  });
  saveJson(p, mesas);
  broadcastToCompany(companyId, 'actualizar_mesas_restaurante', mesas);
  res.json(mesas);
});

app.post('/api/restaurant/orders', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const comp = loadCompanies().find((c) => c.id === companyId);
  if (comp && !comp.modulos?.restaurante) {
    res.status(403).json({ error: 'La empresa no tiene renta activa para Restaurante' });
    return;
  }
  const { mesa_id, platillos, total } = req.body as {
    mesa_id: string;
    platillos: RestaurantOrder['platillos'];
    total: number;
  };
  const mesasPath = getCompanyFile(companyId, 'logs/restaurante_mesas.json');
  const mesas = loadJson<RestaurantTable[]>(mesasPath, []);
  const mesa = mesas.find((m) => m.id === mesa_id);
  if (!mesa || !platillos || platillos.length === 0) {
    res.status(400).json({ error: 'Mesa o platillos inválidos' });
    return;
  }

  mesa.platillos = [...(mesa.platillos || []), ...platillos];
  mesa.total = mesa.platillos.reduce((sum, item) => sum + Number(item.precio || 0), 0);
  saveJson(mesasPath, mesas);

  const pedPath = getCompanyFile(companyId, 'logs/restaurante_pedidos.json');
  const pedidos = loadJson<RestaurantOrder[]>(pedPath, []);
  pedidos.push({
    id: `ord_${Date.now()}`,
    mesa_id: mesa.id,
    mesa_nombre: mesa.nombre,
    platillos,
    total: Number(total || 0),
    estado: 'Recepcion',
    fecha_hora: formatTime12h(new Date()),
    atendido_por: username,
  });
  saveJson(pedPath, pedidos);

  broadcastToCompany(companyId, 'actualizar_mesas_restaurante', mesas);
  broadcastToCompany(companyId, 'actualizar_pedidos_restaurante', pedidos);
  broadcastToCompany(companyId, 'recibir_alerta_restaurante', {
    titulo: `Nueva Comanda · ${mesa.nombre}`,
    mensaje: `${username} envió ${platillos.length} platillo(s) a cocina`,
    sonido: 'campana_cocina',
  });
  res.json({ mesas, pedidos });
});

app.patch('/api/restaurant/orders/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const { estado } = req.body as { estado: RestaurantOrder['estado'] };
  const pedPath = getCompanyFile(companyId, 'logs/restaurante_pedidos.json');
  let pedidos = loadJson<RestaurantOrder[]>(pedPath, []);
  const targetRef = pedidos.find((p) => p.id === req.params.id);
  if (estado === 'Entregado') {
    pedidos = pedidos.filter((p) => p.id !== req.params.id);
  } else if (targetRef) {
    targetRef.estado = estado;
  }
  saveJson(pedPath, pedidos);
  broadcastToCompany(companyId, 'actualizar_pedidos_restaurante', pedidos);
  if (targetRef && estado === 'Terminado') {
    broadcastToCompany(companyId, 'recibir_alerta_restaurante', {
      titulo: `Orden Lista · ${targetRef.mesa_nombre}`,
      mensaje: `Comanda terminada en cocina (Mesero: ${targetRef.atendido_por})`,
      sonido: 'campana_cocina',
    });
  }
  res.json(pedidos);
});

app.post('/api/restaurant/tables/:id/close', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { metodo_pago } = req.body as { metodo_pago?: string };

  const mesasPath = getCompanyFile(companyId, 'logs/restaurante_mesas.json');
  const mesas = loadJson<RestaurantTable[]>(mesasPath, []);
  const mesa = mesas.find((m) => m.id === req.params.id);
  if (!mesa) {
    res.status(404).json({ error: 'Mesa no encontrada' });
    return;
  }

  const nowStr = formatDateTime12h(new Date());
  if (mesa.total > 0) {
    const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
    const caja = loadJson<CashMovement[]>(cajaPath, []);
    caja.push({
      id: `${Date.now()}`,
      fecha_hora: nowStr,
      tipo: 'Entrada',
      monto: mesa.total,
      concepto: `Cuenta Mesa: ${mesa.nombre}`,
      metodo_pago: metodo_pago || 'Efectivo',
      usuario: username,
    });
    saveJson(cajaPath, caja);
    broadcastToCompany(companyId, 'actualizar_caja', caja);

    const histPath = getCompanyFile(companyId, 'logs/restaurante_historial.json');
    const hist = loadJson<Array<Record<string, unknown>>>(histPath, []);
    hist.push({
      mesa: mesa.nombre,
      platillos: mesa.platillos,
      total: mesa.total,
      metodo_pago: metodo_pago || 'Efectivo',
      cobro_por: username,
      fecha_cierre: nowStr,
    });
    saveJson(histPath, hist);
  }

  const remaining = mesas.filter((m) => m.id !== req.params.id);
  saveJson(mesasPath, remaining);
  broadcastToCompany(companyId, 'actualizar_mesas_restaurante', remaining);
  recordAudit(
    companyId,
    req,
    username,
    'Cobro Mesa Restaurante',
    `Mesa: ${mesa.nombre} · Total: $${Number(mesa.total || 0).toFixed(2)} · Pago: ${metodo_pago || 'Efectivo'} · ${(mesa.platillos || []).length} platillo(s)`,
    { modulo: 'restaurante', tipo: 'pago', entidad: mesa.nombre }
  );
  res.json(remaining);
});

app.post('/api/restaurant/day-menu', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const menu = req.body as DayMenu;
  const p = getCompanyFile(companyId, 'config/menu_dia.json');
  saveJson(p, menu);
  broadcastToCompany(companyId, 'actualizar_menu_dia', menu);
  res.json(menu);
});

app.get('/api/restaurant/menu-items', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'config/restaurante_menu.json');
  res.json(loadJson<RestaurantMenuItem[]>(p, []));
});

app.post('/api/restaurant/menu-items', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const canEdit =
    actor?.role === 'admin' ||
    actor?.role === 'creador' ||
    Boolean(actor?.modulos?.restaurante);
  if (!canEdit) {
    res.status(403).json({ error: 'No tienes permiso para administrar el menú de cocina.' });
    return;
  }
  const body = req.body as Partial<RestaurantMenuItem>;
  if (!body.nombre?.trim()) {
    res.status(400).json({ error: 'Nombre requerido' });
    return;
  }
  const validCat: RestaurantItemCategory =
    body.categoria === 'postres' || body.categoria === 'otros' ? body.categoria : 'platillos';
  const p = getCompanyFile(companyId, 'config/restaurante_menu.json');
  const items = loadJson<RestaurantMenuItem[]>(p, []);
  if (body.id) {
    const idx = items.findIndex((i) => i.id === body.id);
    if (idx >= 0) {
      items[idx] = {
        ...items[idx],
        nombre: body.nombre.trim(),
        categoria: validCat,
        precio: Math.max(0, Number(body.precio || 0)),
        descripcion: body.descripcion?.trim() || '',
        disponible: body.disponible !== false,
      };
    } else {
      items.push({
        id: body.id,
        nombre: body.nombre.trim(),
        categoria: validCat,
        precio: Math.max(0, Number(body.precio || 0)),
        descripcion: body.descripcion?.trim() || '',
        fotos: [],
        disponible: body.disponible !== false,
      });
    }
  } else {
    items.push({
      id: `dish_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      nombre: body.nombre.trim(),
      categoria: validCat,
      precio: Math.max(0, Number(body.precio || 0)),
      descripcion: body.descripcion?.trim() || '',
      fotos: [],
      disponible: body.disponible !== false,
    });
  }
  saveJson(p, items);
  broadcastToCompany(companyId, 'actualizar_menu_restaurante', items);
  recordAudit(
    companyId,
    req,
    username,
    body.id ? 'Modifica Platillo Menú' : 'Crea Platillo Menú',
    `${body.nombre.trim()} (${validCat}) · Precio $${Math.max(0, Number(body.precio || 0)).toFixed(2)}`,
    { modulo: 'restaurante', tipo: body.id ? 'editar' : 'crear', entidad: body.nombre.trim() }
  );
  res.json(items);
});

app.delete('/api/restaurant/menu-items/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const canEdit =
    actor?.role === 'admin' ||
    actor?.role === 'creador' ||
    Boolean(actor?.modulos?.restaurante);
  if (!canEdit) {
    res.status(403).json({ error: 'No tienes permiso para eliminar elementos del menú.' });
    return;
  }
  const p = getCompanyFile(companyId, 'config/restaurante_menu.json');
  const prevItems = loadJson<RestaurantMenuItem[]>(p, []);
  const removedItem = prevItems.find((i) => i.id === req.params.id);
  const items = prevItems.filter((i) => i.id !== req.params.id);
  saveJson(p, items);
  broadcastToCompany(companyId, 'actualizar_menu_restaurante', items);
  if (removedItem) {
    recordAudit(
      companyId,
      req,
      username,
      'Elimina Platillo Menú',
      `Eliminó "${removedItem.nombre}" (${removedItem.categoria})`,
      { modulo: 'restaurante', tipo: 'eliminar', entidad: removedItem.nombre }
    );
  }
  res.json(items);
});

// ==========================================
// GYM (GIMNASIO): MEMBERSHIPS, PROMOS, ROUTINES, AI VISUALS & VISITS
// ==========================================
function isCompanyGymEnabled(companyId: string): boolean {
  if (companyId === 'master') return true;
  const comp = loadCompanies().find((c) => c.id === companyId);
  return Boolean(comp?.modulos?.gimnasio || comp?.renta?.gimnasio?.activa);
}

function getAuthedUserRecord(req: AuthedRequest): UserRecord | undefined {
  const companyId = req.auth!.companyId;
  const users = loadCompanyUsers(companyId);
  return (
    (req.auth!.userId ? users.find((u) => u.id === req.auth!.userId) : undefined) ||
    users.find((u) => u.nombre === req.auth!.username)
  );
}

function isGymStaffUser(req: AuthedRequest): boolean {
  const role = req.auth?.role;
  if (role === 'admin' || role === 'creador') return true;
  const me = getAuthedUserRecord(req);
  if (!me) return false;
  if (me.modulos?.gimnasio_coach) return true;
  if (me.modulos?.gimnasio && !me.modulos?.gimnasio_cliente) return true;
  return false;
}

function buildGymStatePayload(companyId: string, req: AuthedRequest) {
  const membersAll = loadJson<GymMembership[]>(getCompanyFile(companyId, 'gym/members.json'), []);
  const promos = loadJson<GymPromotion[]>(getCompanyFile(companyId, 'gym/promos.json'), []);
  const routinesAll = loadJson<GymRoutine[]>(getCompanyFile(companyId, 'gym/routines.json'), []);
  const visitsAll = loadJson<GymVisitRecord[]>(getCompanyFile(companyId, 'gym/visits.json'), []);

  if (isGymStaffUser(req)) {
    return { members: membersAll, promos, routines: routinesAll, visits: visitsAll };
  }

  const me = getAuthedUserRecord(req);
  const username = req.auth!.username || '';
  const members = membersAll.filter(
    (m) =>
      (m.usuarioVinculado && m.usuarioVinculado.toLowerCase() === username.toLowerCase()) ||
      m.nombre.toLowerCase() === username.toLowerCase() ||
      (me?.correo && m.correo && m.correo.toLowerCase() === me.correo.toLowerCase())
  );
  const memberIds = new Set(members.map((m) => m.id));
  const assignedIds = new Set(members.flatMap((m) => m.rutinaIds || []));
  const routines = assignedIds.size > 0 ? routinesAll.filter((r) => assignedIds.has(r.id)) : routinesAll;
  const visits = visitsAll.filter(
    (v) =>
      memberIds.has(v.memberId) ||
      (v.usuarioVinculado && v.usuarioVinculado.toLowerCase() === username.toLowerCase()) ||
      v.registradoPor.toLowerCase() === username.toLowerCase()
  );
  return { members, promos, routines, visits };
}

function broadcastGymState(companyId: string) {
  const members = loadJson<GymMembership[]>(getCompanyFile(companyId, 'gym/members.json'), []);
  const promos = loadJson<GymPromotion[]>(getCompanyFile(companyId, 'gym/promos.json'), []);
  const routines = loadJson<GymRoutine[]>(getCompanyFile(companyId, 'gym/routines.json'), []);
  const visits = loadJson<GymVisitRecord[]>(getCompanyFile(companyId, 'gym/visits.json'), []);
  broadcastToCompany(companyId, 'actualizar_gym', { members, promos, routines, visits });
}

app.get('/api/gym/state', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId)) {
    res.status(403).json({ error: 'El módulo de Gimnasio no está activo en esta empresa' });
    return;
  }
  res.json(buildGymStatePayload(companyId, req));
});

app.post('/api/gym/members', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos de staff de Gimnasio requeridos' });
    return;
  }
  const actor = req.auth!.username!;
  const body = req.body as Partial<GymMembership> & {
    pagoInicial?: number;
    metodoPago?: string;
  };
  if (!body.nombre?.trim()) {
    res.status(400).json({ error: 'El nombre del socio o titular es obligatorio' });
    return;
  }

  const membersPath = getCompanyFile(companyId, 'gym/members.json');
  const members = loadJson<GymMembership[]>(membersPath, []);
  const promos = loadJson<GymPromotion[]>(getCompanyFile(companyId, 'gym/promos.json'), []);

  const planTipo = body.planTipo || 'Mensual';
  const mesesPagados = Math.max(0, Math.round(Number(body.mesesPagados ?? (planTipo === 'Mensual' ? 1 : 0))));
  const aniosPagados = Math.max(0, Math.round(Number(body.aniosPagados ?? (planTipo === 'Anual' ? 1 : 0))));
  const fechaInicio =
    body.fechaInicio && /^\d{4}-\d{2}-\d{2}$/.test(body.fechaInicio)
      ? body.fechaInicio
      : formatDate10(new Date());
  const computedVenc =
    body.fechaVencimiento && /^\d{4}-\d{2}-\d{2}$/.test(body.fechaVencimiento) && mesesPagados === 0 && aniosPagados === 0
      ? body.fechaVencimiento
      : addMonthsAndYears(fechaInicio, mesesPagados, aniosPagados);

  const promo = body.promocionId ? promos.find((p) => p.id === body.promocionId) : undefined;
  const montoTotal = Math.max(0, Number(body.montoTotal || 0));
  const initialPay = Math.max(0, Number(body.pagoInicial || 0));

  const existing = body.id ? members.find((m) => m.id === body.id) : undefined;
  if (existing) {
    existing.nombre = body.nombre.trim();
    existing.usuarioVinculado = (body.usuarioVinculado || '').trim();
    existing.telefono = (body.telefono || '').trim();
    existing.correo = (body.correo || '').trim().toLowerCase();
    existing.coachAsignado = (body.coachAsignado || '').trim();
    existing.planTipo = planTipo;
    existing.mesesPagados = mesesPagados;
    existing.aniosPagados = aniosPagados;
    existing.fechaInicio = fechaInicio;
    existing.fechaVencimiento = computedVenc;
    existing.promocionId = promo?.id || body.promocionId || '';
    existing.promocionNombre = promo?.nombre || body.promocionNombre || '';
    existing.personasTeam = Array.isArray(body.personasTeam)
      ? body.personasTeam.map((x) => String(x).trim()).filter(Boolean)
      : existing.personasTeam;
    existing.montoTotal = montoTotal;
    existing.rutinaIds = Array.isArray(body.rutinaIds) ? body.rutinaIds : existing.rutinaIds;
    existing.notas = body.notas ?? existing.notas ?? '';
    saveJson(membersPath, members);
    broadcastGymState(companyId);
    res.json(existing);
    return;
  }

  const pagos = [];
  if (initialPay > 0) {
    const nowStr = formatDateTime12h(new Date());
    pagos.push({
      id: `gpay_${Date.now()}`,
      fecha: nowStr,
      monto: initialPay,
      metodoPago: body.metodoPago || 'Efectivo',
      concepto: `Inscripción / Plan ${planTipo} (${body.nombre.trim()})`,
      cobradoPor: actor,
    });
    const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
    const caja = loadJson<CashMovement[]>(cajaPath, []);
    caja.push({
      id: `${Date.now()}`,
      fecha_hora: nowStr,
      tipo: 'Entrada',
      monto: initialPay,
      concepto: `Gimnasio · ${body.nombre.trim()} (${planTipo})`,
      metodo_pago: body.metodoPago || 'Efectivo',
      usuario: actor,
    });
    saveJson(cajaPath, caja);
    broadcastToCompany(companyId, 'actualizar_caja', caja);
  }

  const created: GymMembership = {
    id: `gymm_${Date.now()}`,
    nombre: body.nombre.trim(),
    usuarioVinculado: (body.usuarioVinculado || '').trim(),
    telefono: (body.telefono || '').trim(),
    correo: (body.correo || '').trim().toLowerCase(),
    coachAsignado: (body.coachAsignado || '').trim(),
    planTipo,
    mesesPagados,
    aniosPagados,
    fechaInicio,
    fechaVencimiento: computedVenc,
    promocionId: promo?.id || body.promocionId || '',
    promocionNombre: promo?.nombre || body.promocionNombre || '',
    personasTeam: Array.isArray(body.personasTeam)
      ? body.personasTeam.map((x) => String(x).trim()).filter(Boolean)
      : [],
    montoTotal,
    montoPagado: initialPay,
    pagos,
    rutinaIds: Array.isArray(body.rutinaIds) ? body.rutinaIds : [],
    notas: (body.notas || '').trim(),
  };

  members.push(created);
  saveJson(membersPath, members);
  broadcastGymState(companyId);
  res.json(created);
});

app.post('/api/gym/members/:id/payment', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos de staff de Gimnasio requeridos' });
    return;
  }
  const actor = req.auth!.username!;
  const { monto, metodoPago, concepto, mesesExtra, aniosExtra } = req.body as {
    monto?: number;
    metodoPago?: string;
    concepto?: string;
    mesesExtra?: number;
    aniosExtra?: number;
  };
  const payAmount = Number(monto || 0);
  if (payAmount <= 0) {
    res.status(400).json({ error: 'El monto del abono o pago debe ser mayor a 0' });
    return;
  }

  const membersPath = getCompanyFile(companyId, 'gym/members.json');
  const members = loadJson<GymMembership[]>(membersPath, []);
  const member = members.find((m) => m.id === req.params.id);
  if (!member) {
    res.status(404).json({ error: 'Membresía no encontrada' });
    return;
  }

  const extraM = Math.max(0, Math.round(Number(mesesExtra || 0)));
  const extraY = Math.max(0, Math.round(Number(aniosExtra || 0)));
  if (extraM > 0 || extraY > 0) {
    const todayStr = formatDate10(new Date());
    const baseDate = member.fechaVencimiento >= todayStr ? member.fechaVencimiento : todayStr;
    member.fechaVencimiento = addMonthsAndYears(baseDate, extraM, extraY);
    member.mesesPagados += extraM;
    member.aniosPagados += extraY;
  }

  const nowStr = formatDateTime12h(new Date());
  const payEntry = {
    id: `gpay_${Date.now()}`,
    fecha: nowStr,
    monto: payAmount,
    metodoPago: metodoPago || 'Efectivo',
    concepto: (concepto || `Abono / Renovación Gimnasio`).trim(),
    cobradoPor: actor,
  };
  member.pagos = [...(member.pagos || []), payEntry];
  member.montoPagado = Number((member.montoPagado + payAmount).toFixed(2));
  if (member.montoPagado > member.montoTotal && (extraM > 0 || extraY > 0)) {
    member.montoTotal = member.montoPagado;
  }
  saveJson(membersPath, members);

  const cajaPath = getCompanyFile(companyId, 'logs/caja.json');
  const caja = loadJson<CashMovement[]>(cajaPath, []);
  caja.push({
    id: `${Date.now()}`,
    fecha_hora: nowStr,
    tipo: 'Entrada',
    monto: payAmount,
    concepto: `Gimnasio (${member.nombre}): ${payEntry.concepto}`,
    metodo_pago: payEntry.metodoPago,
    usuario: actor,
  });
  saveJson(cajaPath, caja);
  broadcastToCompany(companyId, 'actualizar_caja', caja);
  broadcastGymState(companyId);
  recordAudit(
    companyId,
    req,
    actor,
    'Pago Membresía Gimnasio',
    `Socio: ${member.nombre} · Monto: $${payAmount.toFixed(2)} (${payEntry.metodoPago}) · ${payEntry.concepto} · Vence: ${member.fechaVencimiento}`,
    { modulo: 'gimnasio', tipo: 'pago', entidad: member.nombre }
  );
  res.json(member);
});

app.delete('/api/gym/members/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos insuficientes' });
    return;
  }
  const membersPath = getCompanyFile(companyId, 'gym/members.json');
  const prevMembers = loadJson<GymMembership[]>(membersPath, []);
  const removedMember = prevMembers.find((m) => m.id === req.params.id);
  const members = prevMembers.filter((m) => m.id !== req.params.id);
  saveJson(membersPath, members);
  broadcastGymState(companyId);
  if (removedMember) {
    recordAudit(
      companyId,
      req,
      req.auth!.username!,
      'Elimina Socio Gimnasio',
      `Eliminó membresía de "${removedMember.nombre}"`,
      { modulo: 'gimnasio', tipo: 'eliminar', entidad: removedMember.nombre }
    );
  }
  res.json({ success: true });
});

app.post('/api/gym/promos', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId)) {
    res.status(403).json({ error: 'Módulo de Gimnasio no activo' });
    return;
  }
  const body = req.body as Partial<GymPromotion>;
  if (!body.nombre?.trim()) {
    res.status(400).json({ error: 'Nombre de promoción obligatorio' });
    return;
  }

  const p = getCompanyFile(companyId, 'gym/promos.json');
  const promos = loadJson<GymPromotion[]>(p, []);
  const item: GymPromotion = {
    id: body.id || `gpromo_${Date.now()}`,
    nombre: body.nombre.trim(),
    tipo: body.tipo || 'general',
    personasIncluidas: Math.max(1, Number(body.personasIncluidas || 1)),
    mesesIncluidos: Math.max(0, Number(body.mesesIncluidos || 0)),
    aniosIncluidos: Math.max(0, Number(body.aniosIncluidos || 0)),
    descuentoPorcentaje: Math.max(0, Math.min(100, Number(body.descuentoPorcentaje || 0))),
    precioPromocional: Math.max(0, Number(body.precioPromocional || 0)),
    numeroPagosPermitidos: Math.max(1, Number(body.numeroPagosPermitidos || 1)),
    descripcion: (body.descripcion || '').trim(),
    activa: body.activa !== false,
  };
  const idx = promos.findIndex((x) => x.id === item.id);
  if (idx >= 0) promos[idx] = item;
  else promos.push(item);
  saveJson(p, promos);
  broadcastGymState(companyId);
  res.json(item);
});

app.delete('/api/gym/promos/:id', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const p = getCompanyFile(companyId, 'gym/promos.json');
  const prevPromos = loadJson<GymPromotion[]>(p, []);
  const removedPromo = prevPromos.find((x) => x.id === req.params.id);
  const promos = prevPromos.filter((x) => x.id !== req.params.id);
  saveJson(p, promos);
  broadcastGymState(companyId);
  if (removedPromo) {
    recordAudit(
      companyId,
      req,
      req.auth!.username!,
      'Elimina Promo Gimnasio',
      `Eliminó promoción "${removedPromo.nombre}"`,
      { modulo: 'gimnasio', tipo: 'eliminar', entidad: removedPromo.nombre }
    );
  }
  res.json({ success: true });
});

app.post('/api/gym/routines', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos de staff de Gimnasio requeridos' });
    return;
  }
  const actor = req.auth!.username!;
  const body = req.body as Partial<GymRoutine>;
  if (!body.titulo?.trim()) {
    res.status(400).json({ error: 'El título de la rutina es obligatorio' });
    return;
  }

  const p = getCompanyFile(companyId, 'gym/routines.json');
  const routines = loadJson<GymRoutine[]>(p, []);
  const existing = body.id ? routines.find((r) => r.id === body.id) : undefined;
  const item: GymRoutine = {
    id: existing?.id || `grut_${Date.now()}`,
    titulo: body.titulo.trim(),
    categoria: (body.categoria || 'Fuerza').trim(),
    nivel: body.nivel || 'Intermedio',
    descripcion: (body.descripcion || '').trim(),
    ejercicios: Array.isArray(body.ejercicios) ? body.ejercicios : existing?.ejercicios || [],
    imagenes: Array.isArray(body.imagenes) ? body.imagenes : existing?.imagenes || [],
    visualSpec: body.visualSpec ?? existing?.visualSpec,
    creadoPor: existing?.creadoPor || actor,
    fechaCreacion: existing?.fechaCreacion || formatDate10(new Date()),
  };
  if (existing) {
    const idx = routines.findIndex((r) => r.id === existing.id);
    routines[idx] = item;
  } else {
    routines.push(item);
  }
  saveJson(p, routines);
  broadcastGymState(companyId);
  res.json(item);
});

app.delete('/api/gym/routines/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos insuficientes' });
    return;
  }
  const p = getCompanyFile(companyId, 'gym/routines.json');
  const routines = loadJson<GymRoutine[]>(p, []).filter((r) => r.id !== req.params.id);
  saveJson(p, routines);
  broadcastGymState(companyId);
  res.json({ success: true });
});

app.post('/api/gym/visits', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId)) {
    res.status(403).json({ error: 'Módulo de Gimnasio no activo' });
    return;
  }
  const actor = req.auth!.username!;
  const me = getAuthedUserRecord(req);
  const staff = isGymStaffUser(req);
  const { memberId, rutinaId, rutinaTitulo, notas } = req.body as {
    memberId?: string;
    rutinaId?: string;
    rutinaTitulo?: string;
    notas?: string;
  };

  const members = loadJson<GymMembership[]>(getCompanyFile(companyId, 'gym/members.json'), []);
  const routines = loadJson<GymRoutine[]>(getCompanyFile(companyId, 'gym/routines.json'), []);

  let targetMember: GymMembership | undefined;
  if (staff && memberId) {
    targetMember = members.find((m) => m.id === memberId);
  } else {
    targetMember = members.find(
      (m) =>
        (memberId && m.id === memberId && m.usuarioVinculado?.toLowerCase() === actor.toLowerCase()) ||
        m.usuarioVinculado?.toLowerCase() === actor.toLowerCase() ||
        m.nombre.toLowerCase() === actor.toLowerCase() ||
        (me?.correo && m.correo && m.correo.toLowerCase() === me.correo.toLowerCase())
    );
  }

  const resolvedRoutine = rutinaId ? routines.find((r) => r.id === rutinaId) : undefined;
  const now = new Date();
  const visit: GymVisitRecord = {
    id: `gvis_${Date.now()}`,
    memberId: targetMember?.id || `usr_${actor}`,
    memberName: targetMember?.nombre || actor,
    usuarioVinculado: targetMember?.usuarioVinculado || actor,
    fecha: formatDate10(now),
    hora: formatTime12h(now),
    rutinaId: resolvedRoutine?.id || rutinaId || '',
    rutinaTitulo: resolvedRoutine?.titulo || rutinaTitulo || 'Entrenamiento libre',
    notas: (notas || '').trim(),
    registradoPor: actor,
  };

  const visitsPath = getCompanyFile(companyId, 'gym/visits.json');
  const visits = loadJson<GymVisitRecord[]>(visitsPath, []);
  visits.unshift(visit);
  saveJson(visitsPath, visits);
  broadcastGymState(companyId);
  res.json(visit);
});

app.post('/api/gym/generate-routine-visual', requireUserAuth, async (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos de staff de Gimnasio requeridos' });
    return;
  }
  const { titulo, categoria, nivel, descripcion } = req.body as {
    titulo?: string;
    categoria?: string;
    nivel?: string;
    descripcion?: string;
  };
  if (!titulo?.trim()) {
    res.status(400).json({ error: 'Ingresa el título o enfoque de la rutina para generar la lámina visual' });
    return;
  }

  const lower = `${titulo} ${categoria || ''} ${descripcion || ''}`.toLowerCase();
  const inferPose = (): GymRoutineVisualSpec['poseKey'] => {
    if (lower.includes('pecho') || lower.includes('bench') || lower.includes('press')) return 'bench_press';
    if (lower.includes('pierna') || lower.includes('sentadilla') || lower.includes('squat') || lower.includes('glute'))
      return 'squat';
    if (lower.includes('peso muerto') || lower.includes('deadlift') || lower.includes('femoral')) return 'deadlift';
    if (lower.includes('espalda') || lower.includes('dominada') || lower.includes('pull')) return 'pullup';
    if (lower.includes('abdom') || lower.includes('core') || lower.includes('plancha')) return 'plank';
    if (lower.includes('cardio') || lower.includes('hiit') || lower.includes('correr') || lower.includes('bici'))
      return 'cardio';
    if (lower.includes('estir') || lower.includes('movil') || lower.includes('yoga')) return 'stretch';
    return 'dumbbell';
  };

  const fallbackSpec: GymRoutineVisualSpec = {
    poseKey: inferPose(),
    muscleFocus: categoria?.trim() || 'Cuerpo Completo',
    accentHex: '#06b6d4',
    coachTips: [
      'Controla la respiración: inhala al bajar, exhala al empujar.',
      'Mantén la espalda neutra y el abdomen firme en todo el recorrido.',
      'Completa 5 min de movilidad articular antes de iniciar.',
    ],
    visualSummary: `Guía visual técnica para ${titulo.trim()} (${nivel || 'Intermedio'}).`,
  };

  const ai = getServerGemini();
  if (!ai) {
    res.status(503).json({ error: 'La generación con IA requiere configurar GEMINI_API_KEY en el servidor.' });
    return;
  }

  try {
    const prompt = `Eres un entrenador profesional de gimnasio y diseñador de láminas técnicas fitness.
Genera una especificación visual en español para una lámina/infografía de entrenamiento con estos datos:
- Título: ${titulo.trim()}
- Categoría / Grupo muscular: ${categoria || 'General'}
- Nivel: ${nivel || 'Intermedio'}
- Descripción: ${descripcion || 'Rutina de gimnasio'}

Devuelve JSON estricto con:
- poseKey: uno de ["bench_press","squat","deadlift","pullup","plank","cardio","dumbbell","stretch"]
- muscleFocus: texto corto del grupo muscular principal (max 30 chars)
- accentHex: color hex vibrante acorde (ej. "#06b6d4", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6")
- coachTips: arreglo de exactamente 3 consejos técnicos breves y claros para el socio
- visualSummary: resumen motivacional y técnico de 1 frase
- suggestedExercises: arreglo de 3 a 4 ejercicios sugeridos ({ nombre, grupoMuscular, series, repeticiones, descanso })`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            poseKey: {
              type: 'string',
              enum: ['bench_press', 'squat', 'deadlift', 'pullup', 'plank', 'cardio', 'dumbbell', 'stretch'],
            },
            muscleFocus: { type: 'string' },
            accentHex: { type: 'string' },
            coachTips: { type: 'array', items: { type: 'string' } },
            visualSummary: { type: 'string' },
            suggestedExercises: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  nombre: { type: 'string' },
                  grupoMuscular: { type: 'string' },
                  series: { type: 'string' },
                  repeticiones: { type: 'string' },
                  descanso: { type: 'string' },
                },
                required: ['nombre', 'grupoMuscular', 'series', 'repeticiones', 'descanso'],
              },
            },
          },
          required: ['poseKey', 'muscleFocus', 'accentHex', 'coachTips', 'visualSummary', 'suggestedExercises'],
        },
      },
    });

    const textOut = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(textOut);
    const validPoses = ['bench_press', 'squat', 'deadlift', 'pullup', 'plank', 'cardio', 'dumbbell', 'stretch'];
    const visualSpec: GymRoutineVisualSpec = {
      poseKey: validPoses.includes(parsed.poseKey) ? parsed.poseKey : inferPose(),
      muscleFocus: String(parsed.muscleFocus || fallbackSpec.muscleFocus).slice(0, 40),
      accentHex: /^#[0-9a-fA-F]{6}$/.test(String(parsed.accentHex || '')) ? parsed.accentHex : '#06b6d4',
      coachTips:
        Array.isArray(parsed.coachTips) && parsed.coachTips.length > 0
          ? parsed.coachTips.slice(0, 4).map((t: unknown) => String(t))
          : fallbackSpec.coachTips,
      visualSummary: String(parsed.visualSummary || fallbackSpec.visualSummary),
    };
    res.json({
      visualSpec,
      suggestedExercises: Array.isArray(parsed.suggestedExercises) ? parsed.suggestedExercises.slice(0, 6) : [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al generar lámina con Gemini';
    res.status(502).json({ error: message });
  }
});

app.post('/api/gym/save-routine-poster', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  if (!isCompanyGymEnabled(companyId) || !isGymStaffUser(req)) {
    res.status(403).json({ error: 'Permisos insuficientes' });
    return;
  }
  const { routineId, imageDataUrl } = req.body as { routineId?: string; imageDataUrl?: string };
  if (!imageDataUrl || typeof imageDataUrl !== 'string') {
    res.status(400).json({ error: 'Imagen requerida' });
    return;
  }
  const match = imageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Formato de imagen inválido (usa PNG/JPG/WEBP)' });
    return;
  }
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (!validateStorageQuota(companyId, buffer.length)) {
    res.status(413).json({ error: 'Límite de almacenamiento excedido' });
    return;
  }

  const uploadsDir = getCompanyUploadsDir(companyId);
  const filename = `gym_poster_${Date.now()}_${Math.floor(Math.random() * 1000)}.${ext}`;
  const fullPath = resolveInside(uploadsDir, filename);
  fs.writeFileSync(fullPath, buffer);
  const url = `/api/uploads/${encodeURIComponent(companyId)}/${encodeURIComponent(filename)}`;

  if (routineId) {
    const p = getCompanyFile(companyId, 'gym/routines.json');
    const routines = loadJson<GymRoutine[]>(p, []);
    const target = routines.find((r) => r.id === routineId);
    if (target) {
      target.imagenes = [...(target.imagenes || []), url];
      saveJson(p, routines);
      broadcastGymState(companyId);
    }
  }

  res.json({ url });
});

// ==========================================
// ACCOUNTING
// ==========================================
app.post('/api/accounting/expenses', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { categoria, monto, concepto } = req.body as Partial<AccountingExpense>;
  if (!categoria || !monto || !concepto?.trim()) {
    res.status(400).json({ error: 'Datos de gasto requeridos' });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/contabilidad.json');
  const expenses = loadJson<AccountingExpense[]>(p, []);
  expenses.push({
    id: `${Date.now()}`,
    fecha_hora: formatDateTime12h(new Date()),
    categoria,
    monto: Number(monto),
    concepto: concepto.trim(),
    usuario: username,
  });
  saveJson(p, expenses);
  broadcastToCompany(companyId, 'actualizar_contabilidad', expenses);
  const newExpTotal = expenses.reduce((s, e) => s + Number(e.monto || 0), 0);
  recordAudit(
    companyId,
    req,
    username,
    'Gasto Contabilidad',
    `Registró egreso [${categoria}] "${concepto.trim()}" por $${Number(monto).toFixed(2)} · Total acumulado: $${newExpTotal.toFixed(2)}`,
    { modulo: 'contabilidad', tipo: 'cargo', entidad: `${categoria} · ${concepto.trim()}` }
  );
  res.json(expenses);
});

app.post('/api/accounting/employee-accounts', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const actor = findUserByIdentifier(companyId, username);
  const isAdm = actor?.role === 'admin' || actor?.role === 'creador';
  const canAbono =
    isAdm ||
    actor?.role === 'usuario/ventas' ||
    Boolean(actor?.modulos?.contabilidad) ||
    Boolean(actor?.modulos?.ventas) ||
    Boolean(actor?.modulos?.punto_venta);

  const { empleado, monto, tipo, concepto, metodo } = req.body as {
    empleado: string;
    monto: number;
    tipo: 'Cargo' | 'Abono';
    concepto: string;
    metodo?: string;
  };
  if (!empleado || !monto || Number(monto) <= 0 || !concepto?.trim()) {
    res.status(400).json({ error: 'Datos incompletos' });
    return;
  }
  if (tipo === 'Cargo' && !isAdm) {
    res.status(403).json({
      error: 'Solo un administrador puede agregar préstamos o cargos a empleados.',
    });
    return;
  }
  if (tipo === 'Abono' && !canAbono) {
    res.status(403).json({
      error: 'Solo administración, caja o usuarios con contabilidad pueden registrar abonos.',
    });
    return;
  }
  const p = getCompanyFile(companyId, 'logs/cuentas_empleados.json');
  const accounts = loadJson<AccountLedgerEntry[]>(p, []);
  const prevEmpBal = accounts
    .filter((e) => e.empleado === empleado)
    .reduce((sum, e) => sum + (e.tipo === 'Cargo' ? Number(e.monto || 0) : -Number(e.monto || 0)), 0);
  accounts.push({
    id: `${Date.now()}`,
    fecha_hora: formatDateTime12h(new Date()),
    empleado,
    monto: Number(monto),
    tipo,
    concepto: concepto.trim(),
    ...(metodo ? { metodo } : {}),
    usuario: username,
  });
  const nextEmpBal = prevEmpBal + (tipo === 'Cargo' ? Number(monto) : -Number(monto));
  saveJson(p, accounts);
  broadcastToCompany(companyId, 'actualizar_cuentas_emp', accounts);
  recordAudit(
    companyId,
    req,
    username,
    tipo === 'Cargo' ? 'Cargo / Préstamo Empleado' : 'Abono Empleado (Contabilidad)',
    `Empleado: ${empleado} · ${tipo}: $${Number(monto).toFixed(2)}${metodo ? ` (${metodo})` : ''} · Motivo: "${concepto.trim()}" · Saldo: $${prevEmpBal.toFixed(2)} → $${nextEmpBal.toFixed(2)}`,
    {
      modulo: 'contabilidad',
      tipo: tipo === 'Cargo' ? 'cargo' : 'abono',
      entidad: empleado,
      role: actor?.role,
      cambios: [{ campo: 'Saldo Empleado', antes: `$${prevEmpBal.toFixed(2)}`, despues: `$${nextEmpBal.toFixed(2)}` }],
    }
  );
  res.json(accounts);
});

// ==========================================
// ADMIN, USERS (WITH GMAIL), BRANDING, MASTER & HELPDESK
// ==========================================
app.get('/api/admin/users', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const users = loadCompanyUsers(companyId).map(sanitizeUserPublic);
  res.json(users);
});

app.post('/api/admin/users', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const actor = req.auth!.username!;
  const { idOriginal, nombre, password, role, telefono, correo, direccion, modulos } = req.body as {
    idOriginal?: string;
    nombre: string;
    password?: string;
    role: UserRole;
    telefono?: string;
    correo?: string;
    direccion?: string;
    modulos?: UserRecord['modulos'];
  };

  if (!nombre?.trim()) {
    res.status(400).json({ error: 'Nombre de usuario obligatorio' });
    return;
  }

  let assignedRole: UserRole = role || 'user';
  if (assignedRole === 'creador' && companyId !== 'master') {
    assignedRole = 'admin';
  }

  const users = loadCompanyUsers(companyId);
  const comp = loadCompanies().find((c) => c.id === companyId);
  const allowPos = comp ? Boolean(comp.modulos?.punto_venta) : true;
  const allowRest = comp ? Boolean(comp.modulos?.restaurante) : true;
  const allowGym = comp ? Boolean(comp.modulos?.gimnasio || comp.renta?.gimnasio?.activa) : true;

  const clampModulos = (raw?: UserRecord['modulos']): UserRecord['modulos'] => {
    const base: UserRecord['modulos'] = raw || {
      archivos: true,
      punto_venta: allowPos,
      restaurante: allowRest,
      gimnasio: allowGym,
      contabilidad: false,
      configuracion: false,
      ventas: allowPos,
      inventario_compras: allowPos,
      restaurante_meseros: allowRest,
      restaurante_cocina: allowRest,
      restaurante_caja: allowRest,
      gimnasio_coach: allowGym,
      gimnasio_cliente: false,
    };
    const gymCoach = allowGym && Boolean(base.gimnasio_coach);
    const gymClient = allowGym && Boolean(base.gimnasio_cliente) && !gymCoach;
    const allowedExtraIds = new Set(
      (comp?.areas_personalizadas || []).filter((a) => a.activa && a.id).map((a) => a.id)
    );
    const clampedExtras: Record<string, boolean> = {};
    if (base.extra_modulos && typeof base.extra_modulos === 'object') {
      for (const [k, v] of Object.entries(base.extra_modulos)) {
        if (v && (allowedExtraIds.size === 0 || allowedExtraIds.has(k))) {
          clampedExtras[k] = true;
        }
      }
    }
    return {
      ...base,
      punto_venta: allowPos && Boolean(base.punto_venta),
      ventas: allowPos && Boolean(base.ventas ?? base.punto_venta),
      inventario_compras: allowPos && Boolean(base.inventario_compras),
      restaurante: allowRest && Boolean(base.restaurante),
      restaurante_meseros: allowRest && Boolean(base.restaurante_meseros ?? base.restaurante),
      restaurante_cocina: allowRest && Boolean(base.restaurante_cocina ?? base.restaurante),
      restaurante_caja: allowRest && Boolean(base.restaurante_caja ?? base.restaurante),
      gimnasio: allowGym && Boolean(base.gimnasio || gymCoach || gymClient),
      gimnasio_coach: gymCoach,
      gimnasio_cliente: gymClient,
      extra_modulos: clampedExtras,
    };
  };

  const existing = idOriginal ? users.find((u) => u.id === idOriginal || u.nombre === idOriginal) : undefined;

  if (existing) {
    const cleanNombre = nombre.trim();
    const cleanEmail = (correo ?? existing.correo ?? '').trim().toLowerCase();
    if (
      users.some(
        (u) =>
          u.id !== existing.id &&
          u.status !== 'baja' &&
          u.nombre.trim().toLowerCase() === cleanNombre.toLowerCase()
      )
    ) {
      res.status(409).json({ error: 'Ese nombre de usuario ya existe en esta empresa.' });
      return;
    }
    if (
      cleanEmail &&
      users.some(
        (u) =>
          u.id !== existing.id &&
          u.status !== 'baja' &&
          u.correo?.trim().toLowerCase() === cleanEmail
      )
    ) {
      res.status(409).json({ error: 'Ese correo Gmail ya está vinculado a otro usuario activo' });
      return;
    }
    if (
      cleanEmail &&
      loadCompanies().some(
        (c) =>
          c.id !== companyId &&
          loadCompanyUsers(c.id).some(
            (u) => u.status !== 'baja' && u.correo?.trim().toLowerCase() === cleanEmail
          )
      )
    ) {
      res.status(409).json({
        error: 'Ese correo Gmail ya está vinculado a un usuario en otra empresa.',
      });
      return;
    }
    const prevUserSnap = {
      nombre: existing.nombre,
      role: existing.role,
      correo: existing.correo || '',
      telefono: existing.telefono || '',
      direccion: existing.direccion || '',
      modulos: listEnabledModulos(existing.modulos).join(', '),
    };
    existing.nombre = cleanNombre;
    existing.role = assignedRole;
    existing.telefono = telefono ?? existing.telefono ?? '';
    existing.correo = cleanEmail;
    existing.direccion = direccion ?? existing.direccion ?? '';
    if (modulos) existing.modulos = clampModulos(modulos);
    if (password?.trim()) existing.passwordHash = hashPassword(password.trim());
    saveUser(companyId, existing);
    broadcastToUser(companyId, existing.nombre, 'usuario_actualizado', sanitizeUserPublic(existing));
    const userChanges = diffGenericFields(
      prevUserSnap,
      {
        nombre: existing.nombre,
        role: existing.role,
        correo: existing.correo || '',
        telefono: existing.telefono || '',
        direccion: existing.direccion || '',
        modulos: listEnabledModulos(existing.modulos).join(', '),
      },
      [
        { key: 'nombre', label: 'Nombre' },
        { key: 'role', label: 'Rol' },
        { key: 'correo', label: 'Correo Gmail' },
        { key: 'telefono', label: 'Teléfono' },
        { key: 'direccion', label: 'Dirección' },
        { key: 'modulos', label: 'Módulos Activos' },
      ]
    );
    if (password?.trim()) {
      userChanges.push({ campo: 'Contraseña', antes: '••••••', despues: 'Actualizada' });
    }
    recordAudit(
      companyId,
      req,
      actor,
      'Modifica Usuario',
      `Editó usuario "${existing.nombre}" (Rol: ${existing.role})${userChanges.length ? ` · ${userChanges.length} cambio(s)` : ''}`,
      { modulo: 'usuarios', tipo: 'editar', entidad: existing.nombre, cambios: userChanges }
    );
  } else {
    if (!password?.trim()) {
      res.status(400).json({ error: 'Contraseña obligatoria para usuario nuevo' });
      return;
    }
    const cleanEmail = (correo || '').trim().toLowerCase();
    if (
      users.some(
        (u) =>
          u.status !== 'baja' &&
          (u.nombre.trim().toLowerCase() === nombre.trim().toLowerCase() ||
            (cleanEmail && u.correo?.trim().toLowerCase() === cleanEmail))
      )
    ) {
      res.status(409).json({ error: 'El nombre o correo Gmail ya pertenece a otro usuario de esta empresa' });
      return;
    }
    if (
      cleanEmail &&
      loadCompanies().some(
        (c) =>
          c.id !== companyId &&
          loadCompanyUsers(c.id).some(
            (u) => u.status !== 'baja' && u.correo?.trim().toLowerCase() === cleanEmail
          )
      )
    ) {
      res.status(409).json({
        error: 'Ese correo Gmail ya está vinculado a un usuario en otra empresa.',
      });
      return;
    }
    const newUser: UserRecord = {
      id: `usr_${Date.now()}`,
      nombre: nombre.trim(),
      correo: cleanEmail,
      passwordHash: hashPassword(password.trim()),
      role: assignedRole,
      telefono: (telefono || '').trim(),
      direccion: (direccion || '').trim(),
      status: 'activo',
      modulos: clampModulos(modulos),
      notas: [],
      prefs: {
        tema: 'dark',
        layout: 'layout-left',
        chat_size: 13,
        formato_hora: '12',
        notif_duration: 10,
        alert_sound: 'alerta_corporativa',
        calendar_sound: 'calendario_campana',
        chat_sound: 'chat_burbuja',
      },
    };
    saveUser(companyId, newUser);
    const activeMods = listEnabledModulos(newUser.modulos);
    recordAudit(
      companyId,
      req,
      actor,
      'Crea Usuario',
      `Creó al usuario "${newUser.nombre}" · Rol: ${newUser.role}${newUser.correo ? ` · Correo: ${newUser.correo}` : ''}${activeMods.length ? ` · Permisos: ${activeMods.join(', ')}` : ''}`,
      { modulo: 'usuarios', tipo: 'crear', entidad: newUser.nombre }
    );
  }

  const updated = loadCompanyUsers(companyId).filter((u) => u.status !== 'baja');
  broadcastToCompany(
    companyId,
    'usuarios_chat_actualizados',
    updated.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      correo: u.correo,
      role: u.role,
      modulos: u.modulos,
      foto: u.foto || '',
    }))
  );
  res.json(updated.map(sanitizeUserPublic));
});

app.post('/api/admin/users/:id/unlink-email', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const actor = req.auth!.username!;
  const users = loadCompanyUsers(companyId);
  const target = users.find((u) => u.id === req.params.id || u.nombre === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Usuario no encontrado' });
    return;
  }
  if (target.role === 'creador') {
    res.status(400).json({ error: 'No se puede desvincular el correo de una cuenta creadora.' });
    return;
  }
  const previousEmail = target.correo || '';
  target.correo = '';
  saveUser(companyId, target);
  broadcastToUser(companyId, target.nombre, 'usuario_actualizado', sanitizeUserPublic(target));
  recordAudit(
    companyId,
    req,
    actor,
    'Desvincula Correo Usuario',
    `Desvinculó el correo (${previousEmail || 'ninguno'}) de "${target.nombre}"`,
    {
      modulo: 'usuarios',
      tipo: 'permiso',
      entidad: target.nombre,
      cambios: [{ campo: 'Correo Gmail', antes: previousEmail || '—', despues: '—' }],
    }
  );

  const updated = loadCompanyUsers(companyId).filter((u) => u.status !== 'baja');
  broadcastToCompany(
    companyId,
    'usuarios_chat_actualizados',
    updated.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      correo: u.correo,
      role: u.role,
      modulos: u.modulos,
      foto: u.foto || '',
    }))
  );
  res.json(updated.map(sanitizeUserPublic));
});

app.post('/api/admin/users/:id/deactivate', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const actor = req.auth!.username!;
  const users = loadCompanyUsers(companyId);
  const target = users.find((u) => u.id === req.params.id || u.nombre === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Usuario no encontrado' });
    return;
  }
  if (target.role === 'creador' || target.id === req.auth?.userId) {
    res.status(400).json({ error: 'No puedes dar de baja tu propia cuenta activa ni al Creador General' });
    return;
  }
  const previousEmail = target.correo || '';
  target.status = 'baja';
  target.correo = '';
  saveUser(companyId, target);
  recordAudit(
    companyId,
    req,
    actor,
    'Baja de Usuario',
    `Dio de baja a "${target.nombre}" (Rol: ${target.role}) y desvinculó correo (${previousEmail || 'ninguno'})`,
    {
      modulo: 'usuarios',
      tipo: 'eliminar',
      entidad: target.nombre,
      cambios: [
        { campo: 'Estatus', antes: 'activo', despues: 'baja' },
        { campo: 'Correo Gmail', antes: previousEmail || '—', despues: '—' },
      ],
    }
  );

  const updated = loadCompanyUsers(companyId).filter((u) => u.status !== 'baja');
  broadcastToCompany(
    companyId,
    'usuarios_chat_actualizados',
    updated.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      correo: u.correo,
      role: u.role,
      modulos: u.modulos,
      foto: u.foto || '',
    }))
  );
  res.json(updated.map(sanitizeUserPublic));
});

app.delete('/api/admin/users/:id', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const actor = req.auth!.username!;
  const users = loadCompanyUsers(companyId);
  const target = users.find((u) => u.id === req.params.id || u.nombre === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Usuario no encontrado' });
    return;
  }
  if (target.role === 'creador' || target.id === req.auth?.userId) {
    res.status(400).json({ error: 'No puedes eliminar tu propia cuenta activa ni al Creador General' });
    return;
  }

  deleteUserFile(companyId, target.id || target.nombre);
  recordAudit(
    companyId,
    req,
    actor,
    'Elimina Usuario',
    `Eliminó definitivamente al usuario "${target.nombre}" (Rol: ${target.role}${target.correo ? `, Correo: ${target.correo}` : ''})`,
    { modulo: 'usuarios', tipo: 'eliminar', entidad: target.nombre }
  );

  const updated = loadCompanyUsers(companyId).filter((u) => u.status !== 'baja');
  broadcastToCompany(
    companyId,
    'usuarios_chat_actualizados',
    updated.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      correo: u.correo,
      role: u.role,
      modulos: u.modulos,
      foto: u.foto || '',
    }))
  );
  res.json(updated.map(sanitizeUserPublic));
});

app.post('/api/admin/system-config', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const body = req.body as SystemConfig;
  const p = getCompanyFile(companyId, 'config/sistema.json');
  const current = loadJson<SystemConfig>(p, {});
  const updated: SystemConfig = { ...current, ...body };
  if (req.auth!.role !== 'creador' || companyId !== 'master') {
    updated.fondo_estacional = current.fondo_estacional;
  }
  saveJson(p, updated);
  broadcastToCompany(companyId, 'sys_actualizado', updated);
  const cfgChanges = diffGenericFields(
    current as unknown as Record<string, unknown>,
    updated as unknown as Record<string, unknown>,
    [
      { key: 'color_bg', label: 'Color Fondo' },
      { key: 'color_panel', label: 'Color Panel' },
      { key: 'color_accent', label: 'Color Acento' },
      { key: 'logo', label: 'Logotipo' },
      { key: 'hora_limpieza', label: 'Hora Limpieza' },
      { key: 'default_notif_duration', label: 'Duración Alertas (s)' },
      { key: 'default_alert_sound', label: 'Sonido Alerta' },
      { key: 'default_calendar_sound', label: 'Sonido Calendario' },
      { key: 'default_chat_sound', label: 'Sonido Chat' },
      { key: 'dashboard_finalized_mode', label: 'Limpieza Finalizadas' },
      { key: 'dashboard_finalized_retention_minutes', label: 'Retención Finalizadas (min)' },
      { key: 'tasks_enable_progress_pct', label: 'Progreso % Tareas' },
    ]
  );
  if (cfgChanges.length > 0) {
    recordAudit(
      companyId,
      req,
      req.auth!.username!,
      'Configuración del Sistema',
      `Actualizó ${cfgChanges.length} ajuste(s) del sistema`,
      { modulo: 'configuracion', tipo: 'config', entidad: 'Sistema', cambios: cfgChanges }
    );
  }
  res.json(updated);
});

app.post('/api/admin/renew-internal', requireAdmin, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const { key } = req.body as { key?: string };
  const cleanKey = (key || '').trim().toUpperCase();
  const companies = loadCompanies();
  const comp = companies.find((c) => c.id === companyId);
  if (!comp) {
    res.status(404).json({ error: 'Empresa no encontrada' });
    return;
  }

  const keys = loadKeys();
  const idx = keys.findIndex((k) => k.key === cleanKey && k.correo === comp.correo.toLowerCase());
  if (idx === -1) {
    res.status(400).json({ error: 'Key inválida o no corresponde a esta empresa' });
    return;
  }
  const foundKey = keys[idx];
  const prevExpiry = comp.vencimiento || '—';
  const now = new Date();
  let base = comp.vencimiento ? new Date(`${comp.vencimiento}T00:00:00`) : now;
  if (Number.isNaN(base.getTime()) || base < now) base = now;
  base.setDate(base.getDate() + 30 * Number(foundKey.meses || 1));
  comp.vencimiento = formatDate10(base);
  comp.status = 'activo';
  comp.plan = `${foundKey.meses} Mes(es) (Key)`;
  saveCompanies(companies);
  keys.splice(idx, 1);
  saveKeys(keys);
  recordAudit(
    companyId,
    req,
    req.auth!.username!,
    'Renovación de Licencia',
    `Renovó ${comp.nombre} por ${foundKey.meses} mes(es) · Vencimiento: ${prevExpiry} → ${comp.vencimiento}`,
    {
      modulo: 'empresas',
      tipo: 'editar',
      entidad: comp.nombre,
      cambios: [{ campo: 'Vencimiento', antes: prevExpiry, despues: comp.vencimiento }],
    }
  );
  res.json({ vencimiento: comp.vencimiento });
});

function sanitizeCompanyList(companies: CompanyRecord[]) {
  return companies.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    rfc: c.rfc,
    fiscal: c.fiscal,
    correo: c.correo,
    almacenaje: c.almacenaje,
    vencimiento: c.vencimiento,
    status: c.status,
    plan: c.plan || (c.id === 'master' ? 'Master Ilimitado' : 'Corporativo'),
    createdViaGoogle: Boolean(c.createdViaGoogle),
    renta: c.renta,
    modulos: c.modulos,
    areas_personalizadas: Array.isArray(c.areas_personalizadas) ? c.areas_personalizadas : [],
  }));
}

// MASTER SUPERADMIN ENDPOINTS
app.get('/api/master/companies', requireMasterCreator, (_req, res) => {
  res.json(sanitizeCompanyList(loadCompanies()));
});

app.post('/api/master/companies', requireMasterCreator, (req, res) => {
  const {
    id,
    nombre,
    rfc,
    fiscal,
    correo,
    password,
    almacenaje,
    vencimiento,
    status,
    plan,
    renta,
    modulos,
    areas_personalizadas,
  } = req.body as {
    id?: string;
    nombre: string;
    rfc?: string;
    fiscal?: FiscalData;
    correo: string;
    password?: string;
    almacenaje?: number;
    vencimiento?: string;
    status?: 'activo' | 'inactivo';
    plan?: string;
    renta?: CompanyRecord['renta'];
    modulos?: CompanyRecord['modulos'];
    areas_personalizadas?: CompanyRecord['areas_personalizadas'];
  };
  const cleanEmail = (correo || '').trim().toLowerCase();
  if (!nombre?.trim() || !cleanEmail) {
    res.status(400).json({ error: 'Nombre y correo son obligatorios' });
    return;
  }

  const syncModsWithRenta = (baseMods: CompanyRecord['modulos'], r?: CompanyRecord['renta']): CompanyRecord['modulos'] => {
    if (!r) return baseMods;
    const posAct = Boolean(r.tienda?.activa);
    const restAct = Boolean(r.restaurante?.activa);
    const gymAct = Boolean(r.gimnasio?.activa);
    return {
      ...baseMods,
      punto_venta: posAct,
      ventas: posAct,
      inventario_compras: posAct,
      restaurante: restAct,
      restaurante_meseros: restAct,
      restaurante_cocina: restAct,
      restaurante_caja: restAct,
      gimnasio: gymAct,
      gimnasio_coach: gymAct,
    };
  };

  const cleanAreasPersonalizadas = Array.isArray(areas_personalizadas)
    ? areas_personalizadas
        .filter((a) => a && typeof a === 'object' && String(a.id || '').trim() && String(a.nombre || '').trim())
        .map((a) => ({
          id: String(a.id)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .slice(0, 32),
          nombre: String(a.nombre).trim().slice(0, 60),
          descripcion: String(a.descripcion || '').trim().slice(0, 180),
          icon: (['monitor', 'gamepad', 'layers', 'wrench', 'sparkles'].includes(String(a.icon))
            ? a.icon
            : 'layers') as 'monitor' | 'gamepad' | 'layers' | 'wrench' | 'sparkles',
          monto: Math.max(0, Number(a.monto || 0)),
          pagado: Boolean(a.pagado),
          activa: a.activa !== false,
        }))
    : undefined;

  const companies = loadCompanies();
  const existing = id ? companies.find((c) => c.id === id) : undefined;
  if (existing) {
    if (companies.some((c) => c.correo.toLowerCase() === cleanEmail && c.id !== existing.id)) {
      res.status(409).json({ error: 'El correo ya pertenece a otra empresa' });
      return;
    }
    existing.nombre = nombre.trim();
    existing.rfc = fiscal?.rfc || rfc || existing.rfc;
    if (fiscal) existing.fiscal = fiscal;
    existing.correo = cleanEmail;
    if (password?.trim()) existing.passwordHash = hashPassword(password.trim());
    existing.almacenaje = Number(almacenaje ?? existing.almacenaje ?? 0);
    existing.vencimiento = vencimiento || existing.vencimiento;
    if (status) existing.status = status;
    if (plan) existing.plan = plan;
    if (renta) existing.renta = renta;
    if (cleanAreasPersonalizadas !== undefined) {
      existing.areas_personalizadas = cleanAreasPersonalizadas;
    }
    if (modulos) existing.modulos = syncModsWithRenta(modulos, renta || existing.renta);
    else if (renta) existing.modulos = syncModsWithRenta(existing.modulos, renta);
  } else {
    if (!password?.trim()) {
      res.status(400).json({ error: 'Contraseña requerida para empresa nueva' });
      return;
    }
    if (companies.some((c) => c.correo.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'El correo ya está registrado' });
      return;
    }
    const newId = `emp_${Date.now()}`;
    const defaultMods: CompanyRecord['modulos'] = modulos || {
      archivos: true,
      punto_venta: true,
      restaurante: true,
      gimnasio: Boolean(renta?.gimnasio?.activa),
      contabilidad: true,
      configuracion: true,
      ventas: true,
      inventario_compras: true,
    };
    const syncedMods = syncModsWithRenta(defaultMods, renta);
    companies.push({
      id: newId,
      nombre: nombre.trim(),
      rfc: fiscal?.rfc || rfc || 'Pendiente',
      fiscal,
      correo: cleanEmail,
      passwordHash: hashPassword(password.trim()),
      almacenaje: Number(almacenaje || 0),
      vencimiento: vencimiento || '2099-12-31',
      status: status || 'activo',
      plan: plan || 'Corporativo',
      renta,
      modulos: syncedMods,
      areas_personalizadas: cleanAreasPersonalizadas || [],
    });
    getCompanyDir(newId);
    getCompanyUploadsDir(newId);
  }
  saveCompanies(companies);
  if (existing) {
    broadcastToCompany(existing.id, 'compania_actualizada', {
      renta: existing.renta,
      modulos: existing.modulos,
      areas_personalizadas: existing.areas_personalizadas || [],
      plan: existing.plan,
      status: existing.status,
      vencimiento: existing.vencimiento,
    });
  }
  res.json(sanitizeCompanyList(companies));
});

// Exclusive subscription approval & time assignment endpoint (ckriecss@gmail.com only)
app.post('/api/master/companies/:id/subscription', requireCkriecsSuperAdmin, (req, res) => {
  const companies = loadCompanies();
  const target = companies.find((c) => c.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Empresa no encontrada' });
    return;
  }
  if (target.id === 'master') {
    res.status(400).json({ error: 'La empresa Master no requiere cambios de vigencia' });
    return;
  }

  const { status, meses, dias, vencimiento, plan, resetFromToday, renta } = req.body as {
    status?: 'activo' | 'inactivo';
    meses?: number;
    dias?: number;
    vencimiento?: string;
    plan?: string;
    resetFromToday?: boolean;
    renta?: CompanyRecord['renta'];
  };

  const now = new Date();
  let baseDate =
    !resetFromToday && target.vencimiento ? new Date(`${target.vencimiento}T00:00:00`) : now;
  if (Number.isNaN(baseDate.getTime()) || baseDate < now) {
    baseDate = now;
  }

  if (vencimiento && /^\d{4}-\d{2}-\d{2}$/.test(vencimiento)) {
    target.vencimiento = vencimiento;
  } else if (meses && Number(meses) > 0) {
    const nextDate = new Date(baseDate.getTime());
    nextDate.setMonth(nextDate.getMonth() + Number(meses));
    target.vencimiento = formatDate10(nextDate);
    target.plan =
      plan ||
      (Number(meses) >= 12
        ? 'Anualidad (12 Meses)'
        : Number(meses) === 6
        ? 'Semestral (6 Meses)'
        : Number(meses) === 3
        ? 'Trimestral (3 Meses)'
        : 'Mensualidad (1 Mes)');
  } else if (dias && Number(dias) > 0) {
    const nextDate = new Date(baseDate.getTime());
    nextDate.setDate(nextDate.getDate() + Number(dias));
    target.vencimiento = formatDate10(nextDate);
    target.plan = plan || `+${Number(dias)} Días`;
  } else if (plan) {
    target.plan = plan;
  }

  if (renta) {
    target.renta = renta;
    const posAct = Boolean(renta.tienda?.activa);
    const restAct = Boolean(renta.restaurante?.activa);
    const gymAct = Boolean(renta.gimnasio?.activa);
    target.modulos = {
      ...target.modulos,
      punto_venta: posAct,
      ventas: posAct,
      inventario_compras: posAct,
      restaurante: restAct,
      restaurante_meseros: restAct,
      restaurante_cocina: restAct,
      restaurante_caja: restAct,
      gimnasio: gymAct,
      gimnasio_coach: gymAct,
    };
  }

  if (status) {
    target.status = status;
  } else if (meses || dias || vencimiento) {
    target.status = 'activo';
  }

  saveCompanies(companies);
  broadcastToCompany(target.id, 'compania_actualizada', {
    renta: target.renta,
    modulos: target.modulos,
    plan: target.plan,
    status: target.status,
    vencimiento: target.vencimiento,
  });
  res.json({
    updated: {
      id: target.id,
      nombre: target.nombre,
      correo: target.correo,
      rfc: target.rfc,
      almacenaje: target.almacenaje,
      vencimiento: target.vencimiento,
      status: target.status,
      plan: target.plan,
      renta: target.renta,
      modulos: target.modulos,
    },
    companies: sanitizeCompanyList(companies),
  });
});

app.delete('/api/master/companies/:id', requireMasterCreator, (req, res) => {
  if (req.params.id === 'master') {
    res.status(400).json({ error: 'No se puede eliminar la empresa Master' });
    return;
  }
  const companies = loadCompanies().filter((c) => c.id !== req.params.id);
  saveCompanies(companies);
  const cdir = getCompanyDir(req.params.id);
  if (fs.existsSync(cdir)) fs.rmSync(cdir, { recursive: true, force: true });
  const udir = getCompanyUploadsDir(req.params.id);
  if (fs.existsSync(udir)) fs.rmSync(udir, { recursive: true, force: true });
  res.json({ ok: true });
});

app.get('/api/global-ui', (_req, res) => {
  res.json(loadGlobalUiConfig());
});

app.post('/api/master/global-ui', requireMasterCreator, (req: AuthedRequest, res) => {
  const body = req.body as Partial<GlobalUiConfig>;
  const current = loadGlobalUiConfig();
  const dashboardLayout =
    body.dashboardLayout && VALID_DASHBOARD_LAYOUTS.has(body.dashboardLayout)
      ? body.dashboardLayout
      : current.dashboardLayout;
  const rawColor = body.globalColorTheme !== undefined ? body.globalColorTheme : current.globalColorTheme;
  const globalColorTheme =
    rawColor && VALID_COLOR_THEMES.has(rawColor as ColorThemeId) ? (rawColor as ColorThemeId) : '';
  const forceGlobalColorTheme = Boolean(
    (body.forceGlobalColorTheme !== undefined ? body.forceGlobalColorTheme : current.forceGlobalColorTheme) &&
      globalColorTheme
  );
  const seasonalMode =
    body.seasonalMode && VALID_SEASONAL_MODES.has(body.seasonalMode)
      ? body.seasonalMode
      : current.seasonalMode;
  const next: GlobalUiConfig = {
    dashboardLayout,
    globalColorTheme,
    forceGlobalColorTheme,
    seasonalMode,
    updatedAt: new Date().toISOString(),
    updatedBy: req.auth?.username || 'Creador',
  };
  saveGlobalUiConfig(next);
  broadcastToAll('global_ui_updated', next);
  res.json(next);
});

app.post('/api/master/generate-key', requireMasterCreator, (req, res) => {
  const { correo, meses } = req.body as { correo?: string; meses?: number };
  const cleanEmail = (correo || '').trim().toLowerCase();
  if (!cleanEmail || !meses || meses < 1) {
    res.status(400).json({ error: 'Correo y meses válidos requeridos' });
    return;
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const groups: string[] = [];
  for (let g = 0; g < 6; g++) {
    let seg = '';
    for (let i = 0; i < 4; i++) {
      seg += chars[crypto.randomInt(chars.length)];
    }
    groups.push(seg);
  }
  const key = groups.join('-');
  const keys = loadKeys();
  keys.push({
    key,
    correo: cleanEmail,
    meses: Number(meses),
    fecha_generacion: formatDateTime12h(new Date()),
  });
  saveKeys(keys);
  res.json({ key });
});

// ==========================================
// SYSTEM UPDATES & AUTO-DEPLOY (CREATOR ONLY)
// ==========================================
const ALLOWED_RELEASE_EXT = new Set(['.apk', '.exe', '.zip']);
const RELEASE_ID_REGEX = /^rel_[a-zA-Z0-9_-]{6,64}$/;

const releaseStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      ensureReleaseDirs();
      cb(null, RELEASES_TMP_DIR);
    } catch (err) {
      cb(err as Error, RELEASES_TMP_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_RELEASE_EXT.has(ext) ? ext : '.bin';
    const token = crypto.randomBytes(8).toString('hex');
    cb(null, `upload_${Date.now()}_${token}${safeExt}`);
  },
});

const releaseMulter = multer({
  storage: releaseStorage,
  limits: { fileSize: MAX_RELEASE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_RELEASE_EXT.has(ext)) {
      cb(new Error('Formato no permitido. Solo se aceptan .apk (Android), .exe (Windows) o .zip (paquete web).'));
      return;
    }
    cb(null, true);
  },
});

function handleReleaseUpload(req: AuthedRequest, res: express.Response, next: express.NextFunction): void {
  releaseMulter.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    const e = err as { code?: string; message?: string };
    if (e.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: `El archivo supera el límite permitido de ${Math.round(MAX_RELEASE_BYTES / (1024 * 1024))} MB.`,
      });
      return;
    }
    res.status(400).json({ error: e.message || 'No se pudo recibir el archivo de actualización.' });
  });
}

let cachedStaticDist: { dir: string; handler: express.RequestHandler } | null = null;
function invalidateStaticDistCache(): void {
  cachedStaticDist = null;
}

function buildPublicLatestPayload() {
  const manifest = loadReleasesManifest();
  const findActive = (platform: ReleasePlatform) => {
    const id = manifest.active[platform];
    if (!id) return null;
    const rec = manifest.releases.find((r) => r.id === id && r.platform === platform);
    if (!rec) return null;
    try {
      const diskPath = resolveInside(RELEASES_DIR, path.basename(rec.fileName));
      if (!fs.existsSync(diskPath)) return null;
    } catch {
      return null;
    }
    return toPublicRelease(rec);
  };
  const activeWeb = getActiveWebDistDir();
  return {
    serverVersion: getAppPackageVersion(),
    activeWebVersion: activeWeb.version,
    activeWebReleaseId: activeWeb.releaseId,
    updatedAt: manifest.updatedAt,
    settings: manifest.settings,
    latest: {
      windows: findActive('windows'),
      android: findActive('android'),
      web: findActive('web'),
    },
  };
}

function activateReleaseRecord(
  manifest: ReturnType<typeof loadReleasesManifest>,
  target: SystemReleaseRecord
): void {
  if (target.platform === 'web') {
    const zipPath = resolveInside(RELEASES_DIR, path.basename(target.fileName));
    if (!fs.existsSync(zipPath)) {
      throw new Error('El archivo ZIP de esta versión ya no existe en el servidor.');
    }
    extractWebBundleToDir(zipPath, target.id);
    invalidateStaticDistCache();
  }
  const nowIso = new Date().toISOString();
  for (const r of manifest.releases) {
    if (r.platform === target.platform && r.id !== target.id && r.status === 'active') {
      r.status = 'archived';
    }
  }
  target.status = 'active';
  target.publishedAt = target.publishedAt || nowIso;
  manifest.active[target.platform] = target.id;
}

app.get('/api/updates/latest', (req, res) => {
  const payload = buildPublicLatestPayload();
  const auth = verifyToken(extractBearerToken(req));
  const canManage = Boolean(
    auth &&
      auth.type === 'user' &&
      auth.companyId === 'master' &&
      auth.role === 'creador' &&
      isCreatorEmail(auth.email)
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ...payload, canManage });
});

app.get('/api/updates/releases', requireCkriecsSuperAdmin, (_req, res) => {
  const manifest = loadReleasesManifest();
  const activeWeb = getActiveWebDistDir();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    serverVersion: getAppPackageVersion(),
    isProduction: process.env.NODE_ENV === 'production',
    activeWebVersion: activeWeb.version,
    activeWebReleaseId: activeWeb.releaseId,
    maxUploadMb: Math.round(MAX_RELEASE_BYTES / (1024 * 1024)),
    connectedClients: wss.clients.size,
    manifest,
  });
});

app.post(
  '/api/updates/upload',
  requireCkriecsSuperAdmin,
  handleReleaseUpload,
  async (req: AuthedRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Selecciona un archivo .apk, .exe o .zip para subir.' });
      return;
    }
    const tmpPath = file.path;
    const cleanupTmp = () => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
    };

    try {
      const originalName = path.basename(file.originalname || 'actualizacion');
      const scan = scanReleasePackage(tmpPath, originalName);
      const sha256 = await computeFileSha256(tmpPath);

      const body = (req.body || {}) as {
        version?: string;
        versionCode?: string;
        notes?: string;
        variant?: string;
        mandatory?: string | boolean;
        publishNow?: string | boolean;
      };

      const manualVersion = normalizeVersion(body.version);
      const finalVersion = manualVersion || scan.detectedVersion || '';
      if (!finalVersion) {
        cleanupTmp();
        res.status(400).json({
          error:
            'No se pudo detectar automáticamente la versión dentro del archivo. Escribe la versión (ej. 3.1.0) e inténtalo de nuevo.',
          scan,
        });
        return;
      }

      if (
        (scan.detectedPlatform === 'windows' || scan.detectedPlatform === 'android') &&
        manualVersion &&
        scan.detectedVersion &&
        compareVersions(manualVersion, scan.detectedVersion) > 0
      ) {
        cleanupTmp();
        res.status(400).json({
          error: `La versión que escribiste (v${manualVersion}) es mayor que la versión interna real del archivo (v${scan.detectedVersion}). Publicarlo así causará un bucle de actualización infinito porque el equipo seguirá reportando v${scan.detectedVersion} tras instalarlo. Actualiza la versión en package.json antes de compilar o usa v${scan.detectedVersion}.`,
          scan,
        });
        return;
      }

      const parsedCode = body.versionCode ? parseInt(String(body.versionCode), 10) : NaN;
      const finalVersionCode =
        Number.isFinite(parsedCode) && parsedCode > 0
          ? parsedCode
          : scan.detectedVersionCode && !manualVersion
          ? scan.detectedVersionCode
          : versionToCode(finalVersion);

      const allowedVariants: ReleaseVariant[] =
        scan.detectedPlatform === 'windows'
          ? ['setup', 'portable']
          : scan.detectedPlatform === 'android'
          ? ['apk']
          : ['web-bundle'];
      const requestedVariant = body.variant as ReleaseVariant | undefined;
      const finalVariant: ReleaseVariant =
        requestedVariant && allowedVariants.includes(requestedVariant)
          ? requestedVariant
          : scan.detectedVariant;

      const mandatory = body.mandatory === true || body.mandatory === 'true' || body.mandatory === '1';
      const publishNow =
        body.publishNow === undefined ||
        body.publishNow === true ||
        body.publishNow === 'true' ||
        body.publishNow === '1';
      const notes = String(body.notes || '').trim().slice(0, 2000);

      const manifest = loadReleasesManifest();
      const prevActiveId = manifest.active[scan.detectedPlatform];
      const prevActive = prevActiveId
        ? manifest.releases.find((r) => r.id === prevActiveId)
        : undefined;
      if (prevActive && compareVersions(finalVersion, prevActive.version) <= 0) {
        scan.warnings.push(
          `La versión subida (v${finalVersion}) no es mayor que la activa actual (v${prevActive.version}). Los equipos que ya tengan v${prevActive.version} no se degradarán salvo que actives permitir downgrade.`
        );
      }

      ensureReleaseDirs();
      const releaseId = `rel_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const ext = path.extname(originalName).toLowerCase();
      const safeFileName = `${releaseId}_${sanitizeIdentifier(path.basename(originalName, ext)).slice(0, 40)}${ext}`;
      const finalPath = resolveInside(RELEASES_DIR, safeFileName);
      try {
        fs.renameSync(tmpPath, finalPath);
      } catch {
        fs.copyFileSync(tmpPath, finalPath);
        cleanupTmp();
      }

      const updateKey = `uk_${crypto.randomBytes(8).toString('hex')}`;
      const record: SystemReleaseRecord = {
        id: releaseId,
        platform: scan.detectedPlatform,
        variant: finalVariant,
        version: finalVersion,
        versionCode: finalVersionCode,
        fileName: safeFileName,
        originalName,
        sizeBytes: file.size,
        sha256,
        notes,
        mandatory,
        status: 'draft',
        uploadedBy: req.auth?.username || req.auth?.email || 'Creador',
        uploadedAt: new Date().toISOString(),
        publishedAt: null,
        downloadCount: 0,
        updateKey,
        scan,
      };

      manifest.releases.unshift(record);
      if (publishNow) {
        activateReleaseRecord(manifest, record);
      }
      saveReleasesManifest(manifest);

      const audit = appendAudit(
        'master',
        record.uploadedBy,
        publishNow ? 'ACTUALIZACION_PUBLICADA' : 'ACTUALIZACION_SUBIDA',
        `${record.platform.toUpperCase()} v${record.version} (${originalName}, ${(file.size / (1024 * 1024)).toFixed(1)} MB) · SHA-256 ${sha256.slice(0, 12)}`
      );
      broadcastToCompany('master', 'actualizar_auditoria', audit);

      if (publishNow) {
        const latestPayload = buildPublicLatestPayload();
        broadcastToAll('sistema_actualizacion_disponible', {
          ...latestPayload,
          triggeredPlatform: record.platform,
          triggeredRelease: toPublicRelease(record),
        });
      }

      const activeWeb = getActiveWebDistDir();
      res.status(201).json({
        release: record,
        manifest,
        activeWebVersion: activeWeb.version,
        activeWebReleaseId: activeWeb.releaseId,
        notifiedClients: publishNow ? wss.clients.size : 0,
      });
    } catch (err) {
      cleanupTmp();
      res.status(400).json({ error: (err as Error).message || 'El archivo no pasó el escaneo automático.' });
    }
  }
);

app.post('/api/updates/:id/activate', requireCkriecsSuperAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id || '');
  if (!RELEASE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Identificador de versión inválido.' });
    return;
  }
  const manifest = loadReleasesManifest();
  const target = manifest.releases.find((r) => r.id === id);
  if (!target) {
    res.status(404).json({ error: 'Versión no encontrada.' });
    return;
  }
  try {
    activateReleaseRecord(manifest, target);
    saveReleasesManifest(manifest);
    const audit = appendAudit(
      'master',
      req.auth?.username || 'Creador',
      'ACTUALIZACION_ACTIVADA',
      `${target.platform.toUpperCase()} v${target.version} activada como versión vigente`
    );
    broadcastToCompany('master', 'actualizar_auditoria', audit);
    const latestPayload = buildPublicLatestPayload();
    broadcastToAll('sistema_actualizacion_disponible', {
      ...latestPayload,
      triggeredPlatform: target.platform,
      triggeredRelease: toPublicRelease(target),
    });
    const activeWeb = getActiveWebDistDir();
    res.json({
      ok: true,
      release: target,
      manifest,
      activeWebVersion: activeWeb.version,
      activeWebReleaseId: activeWeb.releaseId,
      notifiedClients: wss.clients.size,
    });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'No se pudo activar la versión.' });
  }
});

app.post('/api/updates/:id/rescan', requireCkriecsSuperAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  if (!RELEASE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Identificador de versión inválido.' });
    return;
  }
  const manifest = loadReleasesManifest();
  const target = manifest.releases.find((r) => r.id === id);
  if (!target) {
    res.status(404).json({ error: 'Versión no encontrada.' });
    return;
  }
  try {
    const diskPath = resolveInside(RELEASES_DIR, path.basename(target.fileName));
    if (!fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'El archivo ya no existe en disco.' });
      return;
    }
    const freshHash = await computeFileSha256(diskPath);
    const integrityOk = freshHash === target.sha256;
    const scan = scanReleasePackage(diskPath, target.originalName);
    scan.checks.unshift({
      label: 'Integridad SHA-256',
      ok: integrityOk,
      detail: integrityOk
        ? `Coincide (${freshHash.slice(0, 16)}…)`
        : '¡El archivo cambió en disco respecto al hash original!',
    });
    if (!integrityOk) {
      scan.valid = false;
      scan.warnings.unshift('Alerta: el hash SHA-256 en disco no coincide con el registrado al subir.');
    }
    target.scan = scan;
    saveReleasesManifest(manifest);
    res.json({ ok: integrityOk, integrityOk, release: target, manifest });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Error al re-escanear el paquete.' });
  }
});

app.patch('/api/updates/:id', requireCkriecsSuperAdmin, (req, res) => {
  const id = String(req.params.id || '');
  if (!RELEASE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Identificador de versión inválido.' });
    return;
  }
  const manifest = loadReleasesManifest();
  const target = manifest.releases.find((r) => r.id === id);
  if (!target) {
    res.status(404).json({ error: 'Versión no encontrada.' });
    return;
  }
  const body = (req.body || {}) as { notes?: string; mandatory?: boolean; version?: string };
  if (typeof body.notes === 'string') target.notes = body.notes.trim().slice(0, 2000);
  if (typeof body.mandatory === 'boolean') target.mandatory = body.mandatory;
  if (typeof body.version === 'string' && normalizeVersion(body.version)) {
    target.version = normalizeVersion(body.version);
    target.versionCode = versionToCode(target.version);
  }
  saveReleasesManifest(manifest);
  res.json({ ok: true, release: target, manifest });
});

app.delete('/api/updates/:id', requireCkriecsSuperAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id || '');
  if (!RELEASE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Identificador de versión inválido.' });
    return;
  }
  const manifest = loadReleasesManifest();
  const idx = manifest.releases.findIndex((r) => r.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Versión no encontrada.' });
    return;
  }
  const [removed] = manifest.releases.splice(idx, 1);
  if (manifest.active[removed.platform] === removed.id) {
    manifest.active[removed.platform] = null;
    if (removed.platform === 'web') invalidateStaticDistCache();
  }
  try {
    const diskPath = resolveInside(RELEASES_DIR, path.basename(removed.fileName));
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
  } catch {
    // Ignore file removal error
  }
  if (removed.platform === 'web') {
    try {
      const webDir = resolveInside(WEB_RELEASES_DIR, sanitizeIdentifier(removed.id));
      if (fs.existsSync(webDir)) fs.rmSync(webDir, { recursive: true, force: true });
    } catch {
      // Ignore web dir cleanup error
    }
  }
  saveReleasesManifest(manifest);
  const audit = appendAudit(
    'master',
    req.auth?.username || 'Creador',
    'ACTUALIZACION_ELIMINADA',
    `${removed.platform.toUpperCase()} v${removed.version} (${removed.originalName})`
  );
  broadcastToCompany('master', 'actualizar_auditoria', audit);
  const activeWeb = getActiveWebDistDir();
  res.json({
    ok: true,
    manifest,
    activeWebVersion: activeWeb.version,
    activeWebReleaseId: activeWeb.releaseId,
  });
});

app.post('/api/updates/web/rollback-base', requireCkriecsSuperAdmin, (req: AuthedRequest, res) => {
  const manifest = loadReleasesManifest();
  manifest.active.web = null;
  for (const r of manifest.releases) {
    if (r.platform === 'web' && r.status === 'active') {
      r.status = 'archived';
    }
  }
  saveReleasesManifest(manifest);
  invalidateStaticDistCache();
  const audit = appendAudit(
    'master',
    req.auth?.username || 'Creador',
    'WEB_RESTAURADA_BASE',
    `Interfaz web restaurada a la versión base v${getAppPackageVersion()}`
  );
  broadcastToCompany('master', 'actualizar_auditoria', audit);
  broadcastToAll('sistema_actualizacion_disponible', {
    ...buildPublicLatestPayload(),
    triggeredPlatform: 'web',
    triggeredRelease: null,
  });
  res.json({
    ok: true,
    manifest,
    activeWebVersion: null,
    activeWebReleaseId: null,
  });
});

app.patch('/api/updates/settings', requireCkriecsSuperAdmin, (req, res) => {
  const body = (req.body || {}) as Partial<{
    autoCheckIntervalMinutes: number;
    autoApplyDesktop: boolean;
    autoPromptAndroid: boolean;
    autoReloadWeb: boolean;
    allowDowngrade: boolean;
  }>;
  const manifest = loadReleasesManifest();
  if (body.autoCheckIntervalMinutes !== undefined) {
    const mins = Math.round(Number(body.autoCheckIntervalMinutes));
    if (Number.isFinite(mins) && mins >= 1 && mins <= 1440) {
      manifest.settings.autoCheckIntervalMinutes = mins;
    }
  }
  if (typeof body.autoApplyDesktop === 'boolean') manifest.settings.autoApplyDesktop = body.autoApplyDesktop;
  if (typeof body.autoPromptAndroid === 'boolean') manifest.settings.autoPromptAndroid = body.autoPromptAndroid;
  if (typeof body.autoReloadWeb === 'boolean') manifest.settings.autoReloadWeb = body.autoReloadWeb;
  if (typeof body.allowDowngrade === 'boolean') manifest.settings.allowDowngrade = body.allowDowngrade;
  saveReleasesManifest(manifest);
  broadcastToAll('sistema_actualizacion_disponible', buildPublicLatestPayload());
  res.json({ ok: true, settings: manifest.settings, manifest });
});

app.get('/api/updates/download/:id', (req, res) => {
  try {
    const id = String(req.params.id || '');
    if (!RELEASE_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Identificador de descarga inválido.' });
      return;
    }
    const manifest = loadReleasesManifest();
    const rec = manifest.releases.find((r) => r.id === id);
    if (!rec) {
      res.status(404).json({ error: 'Actualización no encontrada.' });
      return;
    }
    if (rec.status === 'draft') {
      const auth = verifyToken(extractBearerToken(req));
      const isCreator = Boolean(
        auth &&
          auth.type === 'user' &&
          auth.companyId === 'master' &&
          auth.role === 'creador' &&
          isCreatorEmail(auth.email)
      );
      if (!isCreator) {
        res.status(403).json({ error: 'Esta versión aún es un borrador.' });
        return;
      }
    }
    const diskPath = resolveInside(RELEASES_DIR, path.basename(rec.fileName));
    if (!fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Archivo de actualización no disponible en disco.' });
      return;
    }
    const stat = fs.statSync(diskPath);
    const ext = path.extname(rec.originalName).toLowerCase();
    const safeDownloadName = sanitizeIdentifier(rec.originalName) || `CISTek-ERP-${rec.version}${ext}`;
    const mime =
      ext === '.apk'
        ? 'application/vnd.android.package-archive'
        : ext === '.exe'
        ? 'application/vnd.microsoft.portable-executable'
        : 'application/zip';

    rec.downloadCount = (rec.downloadCount || 0) + 1;
    try {
      saveReleasesManifest(manifest);
    } catch {
      // Non-fatal download counter failure
    }
    if (rec.status === 'active') {
      const nowMs = Date.now();
      const mapKey = `dl_bcast_${rec.id}`;
      const g = globalThis as unknown as { __cistekLastDlBcast?: Record<string, number> };
      if (!g.__cistekLastDlBcast) g.__cistekLastDlBcast = {};
      if (!g.__cistekLastDlBcast[mapKey] || nowMs - g.__cistekLastDlBcast[mapKey] > 30_000) {
        g.__cistekLastDlBcast[mapKey] = nowMs;
        try {
          broadcastToAll('sistema_actualizacion_disponible', {
            ...buildPublicLatestPayload(),
            triggeredPlatform: rec.platform,
            triggeredRelease: toPublicRelease(rec),
          });
        } catch {
          // Non-fatal broadcast failure
        }
      }
    }

    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Cistek-Sha256', rec.sha256);
    res.setHeader('Cache-Control', 'no-store');
    const stream = fs.createReadStream(diskPath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  } catch {
    res.status(400).json({ error: 'Solicitud de descarga inválida.' });
  }
});

// HELPDESK
app.post('/api/helpdesk', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username!;
  const { asunto } = req.body as { asunto?: string };
  if (!asunto?.trim()) {
    res.status(400).json({ error: 'Describe el problema' });
    return;
  }
  const comp = loadCompanies().find((c) => c.id === companyId);
  const tickets = loadHelpdesk();
  const ticket: HelpdeskTicket = {
    id: `tkt_${Date.now()}`,
    empresaId: companyId,
    empresa: comp?.nombre || companyId,
    usuario: username,
    asunto: asunto.trim(),
    fecha_hora: formatDateTime12h(new Date()),
    estado: 'Abierto',
  };
  tickets.push(ticket);
  saveHelpdesk(tickets);
  broadcastToCompany('master', 'actualizar_helpdesk', tickets);
  res.json(ticket);
});

app.patch('/api/helpdesk/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const username = req.auth!.username!;
  const { estado } = req.body as { estado: HelpdeskTicket['estado'] };
  const tickets = loadHelpdesk();
  const t = tickets.find((x) => x.id === req.params.id);
  if (t) {
    if (estado === 'En Proceso' && req.auth!.companyId === 'master') {
      t.estado = 'En Proceso';
      t.atendido_por = username;
    } else if (estado === 'Resuelto') {
      t.estado = 'Resuelto';
      t.fecha_cierre = formatDateTime12h(new Date());
    }
    saveHelpdesk(tickets);
    broadcastToCompany('master', 'actualizar_helpdesk', tickets);
  }
  res.json(tickets);
});

// ==========================================
// CALENDAR REAL-TIME ALARM WATCHER
// ==========================================
setInterval(() => {
  try {
    const now = new Date();
    const todayPrefix = formatDate10(now);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const currentKey = `${todayPrefix} ${hhmm}`;
    const companies = loadCompanies();
    for (const comp of companies) {
      const calPath = getCompanyFile(comp.id, 'scheduled/prog.json');
      if (!fs.existsSync(calPath)) continue;
      const events = loadJson<CalendarEvent[]>(calPath, []);
      let changed = false;
      for (const ev of events) {
        if (!ev.completada && !ev.notificado && ev.fecha_hora && ev.fecha_hora.slice(0, 16) === currentKey) {
          ev.notificado = true;
          changed = true;
          broadcastCalendarAlarmFiltered(comp.id, ev);
        }
      }
      if (changed) {
        saveJson(calPath, events);
        broadcastCalendarFiltered(comp.id, events);
      }
    }
  } catch {
    // Keep calendar scheduler resilient
  }
}, 15_000);

// ==========================================
// CYBER / CENTRO DE CÓMPUTO POS API
// ==========================================

function resolveRequestOrigin(req: express.Request): string {
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = protoHeader || req.protocol || 'http';
  const hostHeader = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = hostHeader || req.get('host') || `localhost:${process.env.PORT || 3000}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function getPrimaryLanInfo(): { hostname: string; lanUrls: string[] } {
  const port = Number(process.env.PORT || 3000);
  const nets = os.networkInterfaces();
  const lanUrls: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        lanUrls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return { hostname: os.hostname(), lanUrls };
}

function verifyCompanyAdminOrMaster(
  companyId: string,
  identifierRaw: string,
  passwordRaw: string
): UserRecord | null {
  const cleanId = identifierRaw.trim();
  const cleanPass = passwordRaw.trim();
  if (!cleanId || !cleanPass) return null;
  const local = findUserByIdentifier(companyId, cleanId);
  if (
    local &&
    local.status !== 'baja' &&
    (local.role === 'admin' || local.role === 'creador' || Boolean(local.modulos?.configuracion)) &&
    verifyPassword(cleanPass, local.passwordHash)
  ) {
    return local;
  }
  if (companyId !== 'master') {
    const masterUser = findUserByIdentifier('master', cleanId);
    if (
      masterUser &&
      masterUser.status !== 'baja' &&
      masterUser.role === 'creador' &&
      (masterUser.passwordHash
        ? verifyPassword(cleanPass, masterUser.passwordHash)
        : verifyEnvMasterPassword(cleanPass))
    ) {
      return masterUser;
    }
  }
  return null;
}

function emitCyberState(companyId: string, fallbackUrl = ''): void {
  const payload = buildPublicCyberState(companyId, fallbackUrl);
  broadcastToCompany(companyId, 'actualizar_cyber', payload);
}

app.get('/api/cyber/state', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const fallbackUrl = resolveRequestOrigin(req);
  const state = buildPublicCyberState(companyId, fallbackUrl);
  const netInfo = getPrimaryLanInfo();
  res.json({
    ...state,
    serverInfo: netInfo,
  });
});

app.post('/api/cyber/config', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username || 'Admin';
  const actor = findUserByIdentifier(companyId, username);
  const isAllowed =
    req.auth!.role === 'admin' ||
    req.auth!.role === 'creador' ||
    Boolean(actor?.modulos?.configuracion) ||
    Boolean(actor?.modulos?.extra_modulos?.cyber);
  if (!isAllowed) {
    res.status(403).json({ error: 'No tienes permiso para modificar la configuración Cyber.' });
    return;
  }

  const body = (req.body || {}) as Partial<CyberConfig> & {
    offlineAdminUsuario?: string;
    offlineAdminPassword?: string;
    clearOfflineAdmin?: boolean;
  };
  const current = loadCyberConfig(companyId, resolveRequestOrigin(req));
  const next: CyberConfig = {
    ...current,
    servidorNombre: String(body.servidorNombre ?? current.servidorNombre).trim().slice(0, 80) || 'Servidor Principal Cyber',
    servidorUrl: String(body.servidorUrl ?? current.servidorUrl).trim().replace(/\/+$/, '').slice(0, 220),
    tarifaHora: Math.max(0, Number(body.tarifaHora ?? current.tarifaHora) || 0),
    tarifaMinuto: Math.max(0, Number(body.tarifaMinuto ?? current.tarifaMinuto) || 0),
    cargoMinimo: Math.max(0, Number(body.cargoMinimo ?? current.cargoMinimo) || 0),
    minutosMinimos: Math.max(1, Math.min(240, Math.round(Number(body.minutosMinimos ?? current.minutosMinimos) || 15))),
    redondeoMultiplo: Math.max(0.5, Number(body.redondeoMultiplo ?? current.redondeoMultiplo) || 1),
    mensajeBloqueo: String(body.mensajeBloqueo ?? current.mensajeBloqueo).trim().slice(0, 240),
    paquetes: Array.isArray(body.paquetes)
      ? body.paquetes
          .map((p: CyberRatePackage, idx: number) => ({
            id: String(p.id || `pkg_${idx}_${Date.now()}`).slice(0, 40),
            nombre: String(p.nombre || `${p.minutos} min`).trim().slice(0, 40),
            minutos: Math.max(1, Math.min(1440, Math.round(Number(p.minutos) || 60))),
            precio: Math.max(0, Number(p.precio) || 0),
          }))
          .slice(0, 16)
      : current.paquetes,
    updatedAt: formatDateTime12h(new Date()),
  };

  if (body.clearOfflineAdmin) {
    delete next.offlineAdmin;
  } else if (body.offlineAdminPassword && String(body.offlineAdminPassword).trim().length >= 4) {
    const { salt, hash } = hashOfflineAdminCredential(String(body.offlineAdminPassword));
    next.offlineAdmin = {
      usuario: String(body.offlineAdminUsuario || username).trim().slice(0, 80),
      salt,
      hash,
      updatedAt: formatDateTime12h(new Date()),
    };
  } else if (body.offlineAdminUsuario && next.offlineAdmin) {
    next.offlineAdmin = {
      ...next.offlineAdmin,
      usuario: String(body.offlineAdminUsuario).trim().slice(0, 80),
    };
  }

  saveCyberConfig(companyId, next);
  const audit = appendAudit(companyId, username, 'Cyber Config', `Actualizó configuración de Cyber (${next.servidorNombre})`);
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username || 'Admin';
  const body = (req.body || {}) as {
    id?: string;
    nombre?: string;
    grupo?: CyberStation['grupo'];
    ipLabel?: string;
    notas?: string;
    tarifaHoraCustom?: number | null;
    regenerateToken?: boolean;
  };
  const nombre = String(body.nombre || '').trim().slice(0, 60);
  if (!nombre) {
    res.status(400).json({ error: 'El nombre o número de la PC es obligatorio.' });
    return;
  }
  const stations = loadCyberStations(companyId);
  const existing = body.id ? stations.find((s) => s.id === body.id) : undefined;
  const validGroups = new Set<CyberStation['grupo']>(['Cyber', 'Videojuegos', 'VIP', 'Impresiones']);
  const grupo: CyberStation['grupo'] = body.grupo && validGroups.has(body.grupo) ? body.grupo : 'Cyber';

  if (existing) {
    if (
      stations.some(
        (s) => s.id !== existing.id && s.nombre.trim().toLowerCase() === nombre.toLowerCase()
      )
    ) {
      res.status(409).json({ error: 'Ya existe otra estación con ese mismo nombre.' });
      return;
    }
    existing.nombre = nombre;
    existing.grupo = grupo;
    existing.ipLabel = String(body.ipLabel ?? existing.ipLabel ?? '').trim().slice(0, 64);
    existing.notas = String(body.notas ?? existing.notas ?? '').trim().slice(0, 160);
    existing.tarifaHoraCustom =
      body.tarifaHoraCustom && Number(body.tarifaHoraCustom) > 0
        ? Number(body.tarifaHoraCustom)
        : undefined;
    if (body.regenerateToken) {
      existing.token = generateStationToken();
    }
  } else {
    if (stations.some((s) => s.nombre.trim().toLowerCase() === nombre.toLowerCase())) {
      res.status(409).json({ error: 'Ya existe una estación con ese mismo nombre.' });
      return;
    }
    stations.push({
      id: `pc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      nombre,
      grupo,
      token: generateStationToken(),
      ipLabel: String(body.ipLabel || '').trim().slice(0, 64),
      notas: String(body.notas || '').trim().slice(0, 160),
      tarifaHoraCustom:
        body.tarifaHoraCustom && Number(body.tarifaHoraCustom) > 0
          ? Number(body.tarifaHoraCustom)
          : undefined,
      estado: 'disponible',
      modo: 'ninguno',
      cliente: '',
      inicioTs: null,
      finTs: null,
      pausadoTs: null,
      segundosPausados: 0,
      segundosRestantesAlPausar: 0,
      minutosContratados: 0,
      precioAcordado: 0,
      registradoPor: username,
      creadoAt: formatDateTime12h(new Date()),
    });
  }

  saveCyberStations(companyId, stations);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.delete('/api/cyber/stations/:id', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const stations = loadCyberStations(companyId);
  const next = stations.filter((s) => s.id !== req.params.id);
  if (next.length === stations.length) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  saveCyberStations(companyId, next);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations/:id/start', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.id === req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const { modo, minutos, cliente, precioAcordado } = (req.body || {}) as {
    modo?: 'fijo' | 'libre';
    minutos?: number;
    cliente?: string;
    precioAcordado?: number;
  };
  const cfg = loadCyberConfig(companyId, resolveRequestOrigin(req));
  const nowTs = Date.now();
  st.cliente = String(cliente || 'Cliente Mostrador').trim().slice(0, 80);
  st.inicioTs = nowTs;
  st.pausadoTs = null;
  st.segundosPausados = 0;
  st.segundosRestantesAlPausar = 0;
  st.desbloqueadoPor = req.auth!.username || 'Mostrador';

  if (modo === 'libre') {
    st.modo = 'libre';
    st.estado = 'libre';
    st.finTs = null;
    st.minutosContratados = 0;
    st.precioAcordado = 0;
  } else {
    const mins = Math.max(1, Math.min(1440, Math.round(Number(minutos) || cfg.minutosMinimos || 60)));
    st.modo = 'fijo';
    st.estado = 'en_uso';
    st.minutosContratados = mins;
    st.finTs = nowTs + mins * 60_000;
    st.precioAcordado =
      typeof precioAcordado === 'number' && precioAcordado >= 0
        ? Number(precioAcordado.toFixed(2))
        : computeStationPrice(st, cfg, mins);
  }

  saveCyberStations(companyId, stations);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations/:id/add-time', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.id === req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const addMin = Math.max(1, Math.min(1440, Math.round(Number(req.body?.minutos) || 15)));
  const cfg = loadCyberConfig(companyId, resolveRequestOrigin(req));
  const nowTs = Date.now();
  const baseFin =
    st.estado === 'pausada'
      ? nowTs + (st.segundosRestantesAlPausar || 0) * 1000
      : st.finTs && st.finTs > nowTs
        ? st.finTs
        : nowTs;

  st.modo = 'fijo';
  if (!st.inicioTs) st.inicioTs = nowTs;
  st.minutosContratados = (st.minutosContratados || 0) + addMin;
  if (st.estado === 'pausada') {
    st.segundosRestantesAlPausar = (st.segundosRestantesAlPausar || 0) + addMin * 60;
  } else {
    st.finTs = baseFin + addMin * 60_000;
    st.estado = 'en_uso';
  }
  const extraPrice =
    typeof req.body?.precioExtra === 'number' && req.body.precioExtra >= 0
      ? Number(req.body.precioExtra)
      : computeStationPrice(st, cfg, addMin);
  st.precioAcordado = Number(((st.precioAcordado || 0) + extraPrice).toFixed(2));

  saveCyberStations(companyId, stations);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations/:id/pause', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.id === req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const nowTs = Date.now();
  if (st.estado === 'pausada') {
    const pausedSec = st.pausadoTs ? Math.max(0, Math.round((nowTs - st.pausadoTs) / 1000)) : 0;
    st.segundosPausados = (st.segundosPausados || 0) + pausedSec;
    st.pausadoTs = null;
    if (st.modo === 'fijo') {
      st.finTs = nowTs + Math.max(0, st.segundosRestantesAlPausar || 0) * 1000;
      st.estado = (st.segundosRestantesAlPausar || 0) > 0 ? 'en_uso' : 'agotada';
    } else if (st.modo === 'admin_libre') {
      st.estado = 'admin_libre';
    } else {
      st.estado = 'libre';
    }
  } else if (st.estado === 'en_uso' || st.estado === 'libre' || st.estado === 'admin_libre') {
    st.segundosRestantesAlPausar = getStationRemainingSeconds(st, nowTs);
    st.pausadoTs = nowTs;
    st.estado = 'pausada';
  }

  saveCyberStations(companyId, stations);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations/:id/transfer', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const targetId = String(req.body?.targetStationId || '').trim();
  const stations = loadCyberStations(companyId);
  const src = stations.find((s) => s.id === req.params.id);
  const dst = stations.find((s) => s.id === targetId);
  if (!src || !dst) {
    res.status(404).json({ error: 'Estación origen o destino no encontrada.' });
    return;
  }
  if (src.id === dst.id) {
    res.status(400).json({ error: 'Selecciona una PC diferente.' });
    return;
  }
  if (dst.estado !== 'disponible') {
    res.status(409).json({ error: `${dst.nombre} no está disponible.` });
    return;
  }

  dst.estado = src.estado;
  dst.modo = src.modo;
  dst.cliente = src.cliente;
  dst.inicioTs = src.inicioTs;
  dst.finTs = src.finTs;
  dst.pausadoTs = src.pausadoTs;
  dst.segundosPausados = src.segundosPausados;
  dst.segundosRestantesAlPausar = src.segundosRestantesAlPausar;
  dst.minutosContratados = src.minutosContratados;
  dst.precioAcordado = src.precioAcordado;
  dst.desbloqueadoPor = src.desbloqueadoPor;

  src.estado = 'disponible';
  src.modo = 'ninguno';
  src.cliente = '';
  src.inicioTs = null;
  src.finTs = null;
  src.pausadoTs = null;
  src.segundosPausados = 0;
  src.segundosRestantesAlPausar = 0;
  src.minutosContratados = 0;
  src.precioAcordado = 0;
  src.desbloqueadoPor = '';

  saveCyberStations(companyId, stations);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations/:id/admin-unlock', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username || 'Admin';
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.id === req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const { mode, minutos } = (req.body || {}) as { mode?: 'fijo' | 'libre'; minutos?: number };
  const nowTs = Date.now();
  st.inicioTs = nowTs;
  st.pausadoTs = null;
  st.segundosPausados = 0;
  st.desbloqueadoPor = username;
  st.cliente = `Desbloqueo Admin (${username})`;
  if (mode === 'fijo') {
    const mins = Math.max(1, Math.min(720, Math.round(Number(minutos) || 60)));
    st.modo = 'fijo';
    st.estado = 'en_uso';
    st.finTs = nowTs + mins * 60_000;
    st.minutosContratados = mins;
    st.precioAcordado = 0;
  } else {
    st.modo = 'admin_libre';
    st.estado = 'admin_libre';
    st.finTs = null;
    st.minutosContratados = 0;
    st.precioAcordado = 0;
  }
  saveCyberStations(companyId, stations);
  const audit = appendAudit(
    companyId,
    username,
    'Cyber Desbloqueo',
    `${st.nombre} desbloqueada (${mode === 'fijo' ? `${minutos || 60} min` : 'Sin tiempo / Libre'})`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json(buildPublicCyberState(companyId, resolveRequestOrigin(req)));
});

app.post('/api/cyber/stations/:id/finish', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const username = req.auth!.username || 'Mostrador';
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.id === req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const cfg = loadCyberConfig(companyId, resolveRequestOrigin(req));
  const now = new Date();
  const nowTs = now.getTime();
  const elapsedSec = getStationElapsedSeconds(st, nowTs);
  const elapsedMin = Math.max(1, Math.ceil(elapsedSec / 60));

  const body = (req.body || {}) as {
    total?: number;
    metodoPago?: string;
    registrarEnPos?: boolean;
    notas?: string;
  };

  let computedTotal = 0;
  if (st.modo === 'admin_libre') {
    computedTotal = 0;
  } else if (st.modo === 'fijo' && typeof st.precioAcordado === 'number' && st.precioAcordado > 0) {
    computedTotal = st.precioAcordado;
  } else {
    computedTotal = computeStationPrice(st, cfg, elapsedMin);
  }
  const finalTotal =
    typeof body.total === 'number' && body.total >= 0 ? Number(body.total.toFixed(2)) : computedTotal;
  const metodoPago = String(body.metodoPago || 'Efectivo').trim().slice(0, 40);

  let folioVenta: number | undefined;
  if (body.registrarEnPos !== false && finalTotal > 0) {
    const ventasPath = getCompanyFile(companyId, 'logs/ventas.json');
    const ventas = loadJson<SaleRecord[]>(ventasPath, []);
    const nextSaleId = ventas.length > 0 ? Math.max(...ventas.map((v) => v.id)) + 1 : 1001;
    const saleRec: SaleRecord = {
      id: nextSaleId,
      fecha_registro: formatDateTime12h(now),
      cliente: st.cliente || 'Cliente Cyber',
      vendedor: username,
      metodo_pago: metodoPago,
      referencia: `Cyber ${st.nombre}`,
      origen: 'Local',
      gastos_adicionales: [],
      comentario: body.notas
        ? `Renta ${st.nombre} (${elapsedMin} min): ${body.notas}`
        : `Renta Cyber ${st.nombre} (${elapsedMin} min)`,
      productos: [
        {
          codigo: `CYBER-${st.nombre.replace(/\s+/g, '').toUpperCase()}`,
          descripcion: `Renta ${st.nombre} (${elapsedMin} min)`,
          cantidad: 1,
          precio_venta: finalTotal,
          precio_compra: 0,
        },
      ],
      total: finalTotal,
      registrado_por: username,
    };
    ventas.push(saleRec);
    saveJson(ventasPath, ventas);
    folioVenta = nextSaleId;
    broadcastToCompany(companyId, 'actualizar_ventas', ventas);
  }

  const sessions = loadCyberSessions(companyId);
  const record: CyberSessionRecord = {
    id: `cs_${nowTs}_${crypto.randomBytes(2).toString('hex')}`,
    stationId: st.id,
    stationNombre: st.nombre,
    cliente: st.cliente || 'Cliente Mostrador',
    modo: st.modo === 'ninguno' ? 'fijo' : st.modo,
    fecha: formatDate10(now),
    inicioHora: st.inicioTs ? formatTime12h(new Date(st.inicioTs)) : formatTime12h(now),
    finHora: formatTime12h(now),
    minutosUsados: st.modo === 'fijo' && st.minutosContratados ? st.minutosContratados : elapsedMin,
    total: finalTotal,
    metodoPago,
    folioVenta,
    cobradoPor: username,
    notas: body.notas ? String(body.notas).trim().slice(0, 180) : undefined,
  };
  sessions.push(record);
  saveCyberSessions(companyId, sessions);

  st.estado = 'disponible';
  st.modo = 'ninguno';
  st.cliente = '';
  st.inicioTs = null;
  st.finTs = null;
  st.pausadoTs = null;
  st.segundosPausados = 0;
  st.segundosRestantesAlPausar = 0;
  st.minutosContratados = 0;
  st.precioAcordado = 0;
  st.desbloqueadoPor = '';
  saveCyberStations(companyId, stations);

  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json({
    session: record,
    state: buildPublicCyberState(companyId, resolveRequestOrigin(req)),
  });
});

app.get('/api/cyber/stations/:id/download/:kind', requireUserAuth, (req: AuthedRequest, res) => {
  const companyId = req.auth!.companyId;
  const kind = req.params.kind;
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.id === req.params.id);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const comp = loadCompanies().find((c) => c.id === companyId);
  const cfg = loadCyberConfig(companyId, resolveRequestOrigin(req));
  const requestedUrl =
    typeof req.query.serverUrl === 'string' && req.query.serverUrl.trim()
      ? req.query.serverUrl.trim()
      : cfg.servidorUrl || resolveRequestOrigin(req);
  const safeFile = st.nombre.replace(/[^a-zA-Z0-9_-]/g, '_');

  if (kind === 'windows') {
    const bat = generateWindowsBlockerBat({
      companyId,
      companyName: comp?.nombre || 'CISTek Cyber',
      station: st,
      config: cfg,
      serverUrl: requestedUrl,
    });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="CISTek_Bloqueador_${safeFile}.bat"`);
    res.send(bat);
    return;
  }

  const html = generateStandaloneHtmlBlocker({
    companyId,
    companyName: comp?.nombre || 'CISTek Cyber',
    station: st,
    config: cfg,
    serverUrl: requestedUrl,
  });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="CISTek_Bloqueador_${safeFile}.html"`);
  res.send(html);
});

// Public Station Agent endpoints (authenticated strictly by companyId + unique stationToken)
app.post('/api/cyber/agent/heartbeat', (req, res) => {
  const { companyId: rawComp, token: rawToken, agentVersion } = (req.body || {}) as {
    companyId?: string;
    token?: string;
    agentVersion?: string;
  };
  const companyId = sanitizeIdentifier(String(rawComp || ''));
  const token = String(rawToken || '').trim();
  if (!companyId || !token) {
    res.status(400).json({ error: 'companyId y token de estación requeridos.' });
    return;
  }
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.token === token);
  if (!st) {
    res.status(404).json({ error: 'Estación no registrada o token actualizado.' });
    return;
  }
  const nowTs = Date.now();
  const prevEstado = st.estado;
  syncExpiredStations(stations, nowTs);
  st.lastSeenTs = nowTs;
  st.lastSeenIp = getClientIp(req);
  if (agentVersion) st.lastAgentVersion = String(agentVersion).slice(0, 40);
  saveCyberStations(companyId, stations);
  if (prevEstado !== st.estado) {
    emitCyberState(companyId, resolveRequestOrigin(req));
  } else {
    broadcastToCompany(companyId, 'actualizar_cyber', buildPublicCyberState(companyId, resolveRequestOrigin(req)));
  }

  const cfg = loadCyberConfig(companyId, resolveRequestOrigin(req));
  const comp = loadCompanies().find((c) => c.id === companyId);
  res.json({
    ok: true,
    companyName: comp?.nombre || 'CISTek Cyber',
    stationId: st.id,
    stationName: st.nombre,
    estado: st.estado,
    modo: st.modo,
    cliente: st.cliente || '',
    remainingSec: getStationRemainingSeconds(st, nowTs),
    elapsedSec: getStationElapsedSeconds(st, nowTs),
    mensajeBloqueo: cfg.mensajeBloqueo,
    offlineAdminUsuario: cfg.offlineAdmin?.usuario || '',
    offlineAdminSalt: cfg.offlineAdmin?.salt || '',
    offlineAdminHash: cfg.offlineAdmin?.hash || '',
    serverTimeTs: nowTs,
  });
});

app.post('/api/cyber/agent/unlock', (req, res) => {
  const { companyId: rawComp, token: rawToken, adminIdentifier, adminPassword, mode, minutes } = (req.body || {}) as {
    companyId?: string;
    token?: string;
    adminIdentifier?: string;
    adminPassword?: string;
    mode?: 'fijo' | 'libre';
    minutes?: number;
  };
  const companyId = sanitizeIdentifier(String(rawComp || ''));
  const token = String(rawToken || '').trim();
  if (!companyId || !token || !adminIdentifier || !adminPassword) {
    res.status(400).json({ error: 'Datos de desbloqueo incompletos.' });
    return;
  }
  const stations = loadCyberStations(companyId);
  const st = stations.find((s) => s.token === token);
  if (!st) {
    res.status(404).json({ error: 'Estación no encontrada.' });
    return;
  }
  const admin = verifyCompanyAdminOrMaster(companyId, String(adminIdentifier), String(adminPassword));
  if (!admin) {
    res.status(401).json({ error: 'Credenciales de administrador incorrectas.' });
    return;
  }

  const nowTs = Date.now();
  st.inicioTs = nowTs;
  st.pausadoTs = null;
  st.segundosPausados = 0;
  st.desbloqueadoPor = admin.nombre;
  st.cliente = `Desbloqueo Admin (${admin.nombre})`;
  if (mode === 'fijo') {
    const mins = Math.max(1, Math.min(720, Math.round(Number(minutes) || 60)));
    st.modo = 'fijo';
    st.estado = 'en_uso';
    st.finTs = nowTs + mins * 60_000;
    st.minutosContratados = mins;
    st.precioAcordado = 0;
  } else {
    st.modo = 'admin_libre';
    st.estado = 'admin_libre';
    st.finTs = null;
    st.minutosContratados = 0;
    st.precioAcordado = 0;
  }
  saveCyberStations(companyId, stations);
  const audit = appendAudit(
    companyId,
    admin.nombre,
    'Cyber Desbloqueo Remoto',
    `${st.nombre} desbloqueada desde terminal (${mode === 'fijo' ? `${minutes || 60} min` : 'Sin tiempo / Libre'})`
  );
  broadcastToCompany(companyId, 'actualizar_auditoria', audit);
  emitCyberState(companyId, resolveRequestOrigin(req));
  res.json({
    ok: true,
    estado: st.estado,
    modo: st.modo,
    remainingSec: getStationRemainingSeconds(st, nowTs),
    autorizadoPor: admin.nombre,
  });
});

// ==========================================
// VITE / STATIC SPA SERVING
// ==========================================
async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        hmr: hmrDisabled ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Ruta API no encontrada' });
    });
    const getStaticHandler = () => {
      const { dir } = getActiveWebDistDir();
      if (!cachedStaticDist || cachedStaticDist.dir !== dir) {
        cachedStaticDist = {
          dir,
          handler: express.static(dir, {
            setHeaders: (res, filePath) => {
              if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
                res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              }
            },
          }),
        };
      }
      return cachedStaticDist;
    };
    app.use((req, res, next) => {
      getStaticHandler().handler(req, res, next);
    });
    app.get('*', (_req, res) => {
      const { dir } = getStaticHandler();
      const indexPath = path.join(dir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexPath);
      } else {
        res.status(503).send('Aplicación no compilada. Ejecuta npm run build.');
      }
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  const useDualStack = process.env.CISTEK_DUAL_STACK === '1';

  const startLanDiscoveryResponder = (httpPort: number) => {
    if (
      process.env.CISTEK_DISABLE_DISCOVERY === '1' ||
      process.env.K_SERVICE ||
      process.env.RENDER ||
      process.env.RAILWAY_ENVIRONMENT
    ) {
      return;
    }
    try {
      const DISCOVERY_PORT = 41234;
      const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      udp.on('error', () => {
        try {
          udp.close();
        } catch {
          // Ignore close error
        }
      });
      udp.on('message', (msg, rinfo) => {
        if (msg.length > 64) return;
        if (msg.toString('utf8').trim() !== 'CISTEK_ERP_DISCOVER') return;
        try {
          const nets = os.networkInterfaces();
          const lanUrls: string[] = [];
          for (const name of Object.keys(nets)) {
            for (const net of nets[name] || []) {
              if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
                lanUrls.push(`http://${net.address}:${httpPort}`);
              }
            }
          }
          const reply = Buffer.from(
            JSON.stringify({
              app: 'cistek-erp',
              port: httpPort,
              host: os.hostname().slice(0, 64),
              version: getAppPackageVersion(),
              lanUrls: lanUrls.slice(0, 6),
            }),
            'utf8'
          );
          udp.send(reply, 0, reply.length, rinfo.port, rinfo.address);
        } catch {
          // Ignore transient UDP send error
        }
      });
      udp.bind(DISCOVERY_PORT, '0.0.0.0', () => {
        try {
          udp.setBroadcast(true);
          udp.unref();
        } catch {
          // Ignore
        }
      });
    } catch {
      // LAN discovery is optional; never block HTTP server
    }
  };

  const onListening = () => {
    console.log(`CISTek ERP servidor escuchando en http://0.0.0.0:${PORT}`);
    startLanDiscoveryResponder(PORT);
  };

  if (useDualStack) {
    const onInitialError = (err: NodeJS.ErrnoException) => {
      if (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL' || err.code === 'EINVAL') {
        server.off('error', onInitialError);
        server.on('error', (fatalErr) => {
          console.error('Error en servidor HTTP:', fatalErr);
          process.exit(1);
        });
        server.listen(PORT, '0.0.0.0', onListening);
        return;
      }
      console.error('Error en servidor HTTP:', err);
      process.exit(1);
    };
    server.once('error', onInitialError);
    server.listen({ port: PORT, host: '::', ipv6Only: false }, () => {
      server.off('error', onInitialError);
      server.on('error', (fatalErr) => {
        console.error('Error en servidor HTTP:', fatalErr);
        process.exit(1);
      });
      onListening();
    });
  } else {
    server.on('error', (err) => {
      console.error('Error en servidor HTTP:', err);
      process.exit(1);
    });
    server.listen(PORT, '0.0.0.0', onListening);
  }
}

start().catch((err) => {
  console.error('Error fatal al iniciar CISTek ERP:', err);
  process.exit(1);
});
