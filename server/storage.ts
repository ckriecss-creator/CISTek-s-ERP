import fs from 'fs';
import path from 'path';
import type {
  CompanyRecord,
  HelpdeskTicket,
  LicenseKeyRecord,
  SystemConfig,
  UserRecord,
  AuditEntry,
  AlertItem,
  StorageFolder,
} from './types.ts';

export const BASE_DIR = path.resolve(process.env.CISTEK_APP_ROOT || process.cwd());
export const DATA_DIR = process.env.CISTEK_DATA_DIR?.trim()
  ? path.resolve(process.env.CISTEK_DATA_DIR.trim())
  : path.resolve(BASE_DIR, 'data');
export const COMPANIES_DIR = path.resolve(DATA_DIR, 'companies');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

export const COMPANIES_INDEX_PATH = path.resolve(DATA_DIR, 'empresas_master.json');
export const KEYS_DB_PATH = path.resolve(DATA_DIR, 'keys.json');
export const HELPDESK_DB_PATH = path.resolve(DATA_DIR, 'helpdesk.json');

export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function sanitizeIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/\.{2,}/g, '_').slice(0, 80);
}

export function resolveInside(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, ...segments);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    throw new Error('Acceso a ruta fuera del directorio permitido');
  }
  return target;
}

export function loadJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8').trim();
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson<T>(filePath: string, data: T): void {
  ensureDir(path.dirname(filePath));
  const payload = JSON.stringify(data, null, 2);
  const rand = Math.random().toString(36).slice(2, 8);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${rand}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf-8');
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fs.renameSync(tmpPath, filePath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if ((code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') && attempt < 2) {
        continue;
      }
      if (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') {
        fs.copyFileSync(tmpPath, filePath);
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // Ignore temp cleanup error on Windows lock
        }
        return;
      }
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    }
  }
}

export function getCompanyDir(companyId: string): string {
  const safeId = sanitizeIdentifier(companyId || 'master');
  const cdir = resolveInside(COMPANIES_DIR, safeId);
  ensureDir(cdir);
  ensureDir(path.join(cdir, 'users'));
  ensureDir(path.join(cdir, 'config'));
  ensureDir(path.join(cdir, 'chat_logs'));
  ensureDir(path.join(cdir, 'scheduled'));
  ensureDir(path.join(cdir, 'logs'));
  return cdir;
}

export function getCompanyUploadsDir(companyId: string): string {
  const safeId = sanitizeIdentifier(companyId || 'master');
  const udir = resolveInside(UPLOADS_DIR, safeId);
  ensureDir(udir);
  return udir;
}

export function getCompanyFile(companyId: string, relPath: string): string {
  const cdir = getCompanyDir(companyId);
  return resolveInside(cdir, relPath);
}

export function getDirSizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      total += getDirSizeBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

export function validateStorageQuota(companyId: string, additionalBytes: number): boolean {
  const companies = loadCompanies();
  const company = companies.find((c) => c.id === companyId);
  const limitMb = Number(company?.almacenaje ?? 0);
  if (limitMb <= 0) return true;
  const currentBytes =
    getDirSizeBytes(getCompanyDir(companyId)) + getDirSizeBytes(getCompanyUploadsDir(companyId));
  return currentBytes + additionalBytes <= limitMb * 1024 * 1024;
}

export function loadCompanies(): CompanyRecord[] {
  return loadJson<CompanyRecord[]>(COMPANIES_INDEX_PATH, []);
}

export function saveCompanies(companies: CompanyRecord[]): void {
  saveJson(COMPANIES_INDEX_PATH, companies);
}

export function loadCompanyUsers(companyId: string): UserRecord[] {
  const usersDir = getCompanyFile(companyId, 'users');
  if (!fs.existsSync(usersDir)) return [];
  const files = fs.readdirSync(usersDir).filter((f) => f.endsWith('.json'));
  const list: UserRecord[] = [];
  for (const f of files) {
    const u = loadJson<UserRecord | null>(path.join(usersDir, f), null);
    if (u && u.nombre) list.push(u);
  }
  return list;
}

export function findUserByIdentifier(companyId: string, identifier: string): UserRecord | null {
  const needle = identifier.trim().toLowerCase();
  if (!needle) return null;
  const users = loadCompanyUsers(companyId);
  const matches = (u: UserRecord) =>
    u.nombre.toLowerCase() === needle || (u.correo && u.correo.toLowerCase() === needle);
  return users.find((u) => u.status !== 'baja' && matches(u)) ?? users.find(matches) ?? null;
}

export function saveUser(companyId: string, user: UserRecord): void {
  const usersDir = getCompanyFile(companyId, 'users');
  const fileName = `${sanitizeIdentifier(user.id || user.nombre)}.json`;
  const target = resolveInside(usersDir, fileName);
  saveJson(target, user);
}

export function deleteUserFile(companyId: string, userIdOrName: string): void {
  const usersDir = getCompanyFile(companyId, 'users');
  const fileName = `${sanitizeIdentifier(userIdOrName)}.json`;
  const target = resolveInside(usersDir, fileName);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

export interface AuditMeta {
  usuario_role?: string;
  modulo?: import('./types.ts').AuditModuleId;
  tipo?: import('./types.ts').AuditActionType;
  entidad?: string;
  cambios?: import('./types.ts').AuditFieldChange[];
  ip?: string;
}

function inferAuditMeta(accion: string): {
  modulo: import('./types.ts').AuditModuleId;
  tipo: import('./types.ts').AuditActionType;
} {
  const a = (accion || '').toLowerCase();
  let modulo: import('./types.ts').AuditModuleId = 'sistema';
  if (/sesi[oó]n|turno|break|permiso|salida de empresa/.test(a)) modulo = 'sesiones';
  else if (/contabil|gasto|egreso|pr[eé]stamo|empleado/.test(a)) modulo = 'contabilidad';
  else if (/usuario|personal|contrase[nñ]a|perfil|seguridad/.test(a)) modulo = 'usuarios';
  else if (/producto|inventario/.test(a)) modulo = 'pos_inventario';
  else if (/venta|ticket|devoluci[oó]n|cotizaci[oó]n|pedido|cfdi/.test(a)) modulo = 'pos_ventas';
  else if (/compra|factura/.test(a)) modulo = 'pos_compras';
  else if (/caja|corte/.test(a)) modulo = 'pos_caja';
  else if (/cliente/.test(a)) modulo = 'pos_clientes';
  else if (/proveedor/.test(a)) modulo = 'pos_proveedores';
  else if (/ruta|traslado|bodega|repartidor/.test(a)) modulo = 'pos_rutas';
  else if (/config pos|pos cat[aá]logo|b[aá]scula/.test(a)) modulo = 'pos_config';
  else if (/restaurante|mesa|cocina|men[uú]|platillo/.test(a)) modulo = 'restaurante';
  else if (/gimnasio|socio|rutina|promo|visita/.test(a)) modulo = 'gimnasio';
  else if (/cyber|estaci[oó]n|bloqueador/.test(a)) modulo = 'cyber';
  else if (/archivo|carpeta|cuota|almac[eé]n/.test(a)) modulo = 'archivos';
  else if (/calendario|evento|agenda/.test(a)) modulo = 'calendario';
  else if (/tarea|alerta|nota|post-it/.test(a)) modulo = 'tareas';
  else if (/chat/.test(a)) modulo = 'chat';
  else if (/empresa|suscripci[oó]n|licencia|key|master/.test(a)) modulo = 'empresas';
  else if (/config|actualiz|sistema|backup|respaldo|helpdesk/.test(a)) modulo = 'configuracion';

  let tipo: import('./types.ts').AuditActionType = 'otro';
  if (/abono/.test(a)) tipo = 'abono';
  else if (/cargo|pr[eé]stamo/.test(a)) tipo = 'cargo';
  else if (/pago|cobro/.test(a)) tipo = 'pago';
  else if (/devoluci[oó]n/.test(a)) tipo = 'devolucion';
  else if (/compra/.test(a)) tipo = 'compra';
  else if (/venta/.test(a)) tipo = 'venta';
  else if (/elimin|borr|vac[ií]|baja|cancel/.test(a)) tipo = 'eliminar';
  else if (/crea|alta|nuev|registr|agreg|gener/.test(a)) tipo = 'crear';
  else if (/modif|edit|actualiz|cambi/.test(a)) tipo = 'editar';
  else if (/sesi[oó]n|turno|break|salida/.test(a)) tipo = 'sesion';
  else if (/permiso|rol|desvincul/.test(a)) tipo = 'permiso';
  else if (/config/.test(a)) tipo = 'config';

  return { modulo, tipo };
}

export function appendAudit(
  companyId: string,
  usuario: string,
  accion: string,
  detalle: string,
  meta?: AuditMeta
): AuditEntry[] {
  const now = new Date();
  const auditPath = getCompanyFile(companyId, 'logs/auditoria.json');
  const audit = loadJson<AuditEntry[]>(auditPath, []);
  const inferred = inferAuditMeta(accion);
  const entry: AuditEntry = {
    id: `aud_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    fecha: formatDate10(now),
    fecha_hora: formatDateTime12h(now),
    ts: now.getTime(),
    usuario,
    ...(meta?.usuario_role ? { usuario_role: meta.usuario_role } : {}),
    modulo: meta?.modulo || inferred.modulo,
    tipo: meta?.tipo || inferred.tipo,
    accion,
    ...(meta?.entidad ? { entidad: meta.entidad } : {}),
    detalle,
    ...(meta?.cambios && meta.cambios.length > 0 ? { cambios: meta.cambios } : {}),
    ...(meta?.ip ? { ip: meta.ip } : {}),
  };
  audit.push(entry);
  // Keep latest 3000 entries to prevent unbounded disk growth while preserving rich history
  const trimmed = audit.slice(-3000);
  saveJson(auditPath, trimmed);
  return trimmed;
}

export function loadKeys(): LicenseKeyRecord[] {
  return loadJson<LicenseKeyRecord[]>(KEYS_DB_PATH, []);
}

export function saveKeys(keys: LicenseKeyRecord[]): void {
  saveJson(KEYS_DB_PATH, keys);
}

export function loadHelpdesk(): HelpdeskTicket[] {
  return loadJson<HelpdeskTicket[]>(HELPDESK_DB_PATH, []);
}

export function saveHelpdesk(tickets: HelpdeskTicket[]): void {
  saveJson(HELPDESK_DB_PATH, tickets);
}

export function formatDate10(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime12h(d: Date): string {
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${m} ${ap}`;
}

export function formatDateTime12h(d: Date): string {
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${formatDate10(d)} ${String(h).padStart(2, '0')}:${m}:${s} ${ap}`;
}

export function bootstrapDataDirs(): void {
  ensureDir(DATA_DIR);
  ensureDir(COMPANIES_DIR);
  ensureDir(UPLOADS_DIR);
  getCompanyDir('master');
  getCompanyUploadsDir('master');
  if (!fs.existsSync(KEYS_DB_PATH)) saveKeys([]);
  if (!fs.existsSync(HELPDESK_DB_PATH)) saveHelpdesk([]);
}

export function runMaintenanceCleanup(
  onAlertsUpdated: (companyId: string, alerts: AlertItem[]) => void,
  onFilesUpdated: (companyId: string, folders: StorageFolder[]) => void
): void {
  let lastCleanDate = '';
  setInterval(() => {
    try {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = formatDate10(now);
      const companies = loadCompanies();

      for (const comp of companies) {
        const alertPath = getCompanyFile(comp.id, 'config/alertas.json');
        const sysPath = getCompanyFile(comp.id, 'config/sistema.json');
        if (fs.existsSync(alertPath)) {
          const alerts = loadJson<AlertItem[]>(alertPath, []);
          const sysCfg = loadJson<SystemConfig>(sysPath, {});
          const cleanHour = sysCfg.hora_limpieza || '23:59';
          if (hhmm === cleanHour && lastCleanDate !== today) {
            let changed = false;
            for (const a of alerts) {
              if (a.atendido && !a.oculta_dashboard) {
                a.oculta_dashboard = true;
                changed = true;
              }
            }
            if (changed) {
              saveJson(alertPath, alerts);
              onAlertsUpdated(comp.id, alerts);
            }
          }
        }

        const almPath = getCompanyFile(comp.id, 'config/almacen.json');
        if (fs.existsSync(almPath)) {
          const folders = loadJson<StorageFolder[]>(almPath, []);
          let changed = false;
          for (const folder of folders) {
            const alive = [];
            for (const f of folder.archivos || []) {
              if (f.fecha_expiracion && new Date(f.fecha_expiracion.replace(' ', 'T')) < now) {
                changed = true;
                try {
                  const fileDisk = resolveInside(getCompanyUploadsDir(comp.id), path.basename(f.filename));
                  if (fs.existsSync(fileDisk)) fs.unlinkSync(fileDisk);
                } catch {
                  // Ignore invalid path during cleanup
                }
                continue;
              }
              alive.push(f);
            }
            folder.archivos = alive;
          }
          if (changed) {
            saveJson(almPath, folders);
            onFilesUpdated(comp.id, folders);
          }
        }
      }
      if (hhmm === '23:59') lastCleanDate = today;
    } catch {
      // Keep background cleanup resilient
    }
  }, 30_000);
}
