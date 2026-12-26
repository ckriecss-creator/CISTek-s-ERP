import { Capacitor, registerPlugin } from '@capacitor/core';
import { apiRequest, getAuthToken } from './api';
import { buildApiUrl, getTunnelHeaders, isElectronApp, isNativeCapacitorApp } from './serverConnection';

export type ReleasePlatform = 'windows' | 'android' | 'web';
export type ReleaseVariant = 'setup' | 'portable' | 'apk' | 'web-bundle';

export interface ReleaseScanCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface ReleaseScanReport {
  valid: boolean;
  scannedAt: string;
  detectedPlatform: ReleasePlatform;
  detectedVariant: ReleaseVariant;
  detectedVersion: string | null;
  detectedVersionCode: number | null;
  detectedPackageId: string | null;
  detectedAppName: string | null;
  architecture: string | null;
  isSigned: boolean;
  signatureInfo: string;
  entryCount?: number;
  serverUrlEmbedded?: string | null;
  warnings: string[];
  checks: ReleaseScanCheck[];
}

export interface SystemReleaseRecord {
  id: string;
  platform: ReleasePlatform;
  variant: ReleaseVariant;
  version: string;
  versionCode: number;
  fileName: string;
  originalName: string;
  sizeBytes: number;
  sha256: string;
  notes: string;
  mandatory: boolean;
  status: 'active' | 'archived' | 'draft';
  uploadedBy: string;
  uploadedAt: string;
  publishedAt: string | null;
  downloadCount: number;
  updateKey?: string;
  scan: ReleaseScanReport;
}

export interface PublicReleaseInfo {
  id: string;
  updateKey?: string;
  platform: ReleasePlatform;
  variant: ReleaseVariant;
  version: string;
  versionCode: number;
  originalName: string;
  sizeBytes: number;
  sha256: string;
  notes: string;
  mandatory: boolean;
  publishedAt: string | null;
  downloadUrl: string;
}

export interface UpdateSettings {
  autoCheckIntervalMinutes: number;
  autoApplyDesktop: boolean;
  autoPromptAndroid: boolean;
  autoReloadWeb: boolean;
  allowDowngrade: boolean;
}

export interface ReleasesManifest {
  updatedAt: string;
  settings: UpdateSettings;
  active: {
    windows: string | null;
    android: string | null;
    web: string | null;
  };
  releases: SystemReleaseRecord[];
}

export interface LatestUpdatesResponse {
  serverVersion: string;
  activeWebVersion: string | null;
  activeWebReleaseId: string | null;
  updatedAt: string;
  settings: UpdateSettings;
  latest: {
    windows: PublicReleaseInfo | null;
    android: PublicReleaseInfo | null;
    web: PublicReleaseInfo | null;
  };
  canManage?: boolean;
  triggeredPlatform?: ReleasePlatform;
  triggeredRelease?: PublicReleaseInfo | null;
}

export interface AdminReleasesResponse {
  serverVersion: string;
  isProduction: boolean;
  activeWebVersion: string | null;
  activeWebReleaseId: string | null;
  maxUploadMb: number;
  connectedClients: number;
  manifest: ReleasesManifest;
}

export interface UpdateProgressEvent {
  stage: 'downloading' | 'verifying' | 'installing' | 'permission' | 'done' | 'error';
  percent: number;
  receivedBytes?: number;
  totalBytes?: number;
  message: string;
}

export interface ClientRuntimeInfo {
  platform: ReleasePlatform;
  version: string;
  versionCode: number;
  isPackagedDesktop: boolean;
  isPortableDesktop: boolean;
  hasNativeAndroidUpdater: boolean;
}

interface CistekDesktopBridge {
  isDesktop: boolean;
  platform: string;
  openExternal?: (url: string) => Promise<boolean>;
  getInfo?: () => Promise<{
    serverUrl: string;
    logPath: string;
    dataDir: string;
    version: string;
    isPackaged?: boolean;
    isPortable?: boolean;
  }>;
  downloadAndInstallUpdate?: (opts: {
    url: string;
    sha256: string;
    version: string;
    variant: ReleaseVariant;
    fileName: string;
    silent?: boolean;
    releaseId?: string;
    updateKey?: string;
    force?: boolean;
  }) => Promise<{
    ok: boolean;
    installing?: boolean;
    devMode?: boolean;
    alreadyInjected?: boolean;
    loopPrevented?: boolean;
    filePath?: string;
    message?: string;
    error?: string;
  }>;
  getInjectedUpdateKeys?: () => Promise<string[]>;
  markUpdateKeyInjected?: (opts: {
    key: string;
    version?: string;
    releaseId?: string;
    sha256?: string;
  }) => Promise<{ ok: boolean }>;
  onUpdateProgress?: (cb: (payload: UpdateProgressEvent) => void) => () => void;
  relaunchApp?: () => Promise<boolean>;
  getKioskState?: () => Promise<{ locked: boolean; platform: string; supported: boolean }>;
  setKioskLock?: (locked: boolean) => Promise<{ ok: boolean; locked: boolean }>;
  shutdownSystem?: () => Promise<{ ok: boolean; error?: string }>;
}

interface CistekUpdaterPlugin {
  getAppInfo(): Promise<{ packageName: string; versionName: string; versionCode: number }>;
  canInstallPackages(): Promise<{ granted: boolean }>;
  openInstallSettings(): Promise<{ ok: boolean }>;
  openExternalUrl(opts: { url: string }): Promise<{ ok: boolean }>;
  getInjectedUpdateKeys(): Promise<{ keys: string[] }>;
  markUpdateKeyInjected(opts: { key: string }): Promise<{ ok: boolean }>;
  downloadAndInstall(opts: {
    url: string;
    sha256: string;
    fileName: string;
    updateKey?: string;
    force?: boolean;
    allowDowngrade?: boolean;
  }): Promise<{
    ok: boolean;
    installing?: boolean;
    needsPermission?: boolean;
    alreadyInjected?: boolean;
    loopPrevented?: boolean;
    filePath?: string;
    error?: string;
  }>;
  addListener(
    eventName: 'updateProgress',
    listenerFunc: (data: UpdateProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const CistekUpdater = registerPlugin<CistekUpdaterPlugin>('CistekUpdater');

export async function openUrlInExternalBrowser(url: string): Promise<boolean> {
  if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) return false;
  const desktop = getDesktopBridge();
  if (desktop?.openExternal) {
    try {
      await desktop.openExternal(url);
      return true;
    } catch {
      // fall through
    }
  }
  try {
    const res = await CistekUpdater.openExternalUrl({ url });
    if (res?.ok) return true;
  } catch {
    // older APK or web runtime without native method
  }
  return false;
}

function getDesktopBridge(): CistekDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { cistekDesktop?: CistekDesktopBridge }).cistekDesktop;
  return b && b.isDesktop ? b : null;
}

export function getBundledAppVersion(): string {
  try {
    return typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '3.12.0';
  } catch {
    return '3.12.0';
  }
}

export function normalizeVersion(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = cleaned.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) return '';
  return `${parseInt(match[1], 10)}.${parseInt(match[2], 10)}.${parseInt(match[3] || '0', 10)}`;
}

export function versionToCode(version: string): number {
  const norm = normalizeVersion(version);
  if (!norm) return 1;
  const [maj = 0, min = 0, pat = 0] = norm.split('.').map((n) => parseInt(n, 10) || 0);
  return Math.max(1, maj * 10000 + min * 100 + pat);
}

export function compareVersions(a: string, b: string): number {
  const na = normalizeVersion(a) || '0.0.0';
  const nb = normalizeVersion(b) || '0.0.0';
  const pa = na.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = nb.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) {
      return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
  }
  return 0;
}

export function guessVersionFromFileName(name: string): string {
  const match = name.match(/(?:^|[^0-9])v?(\d+\.\d+(?:\.\d+)?)(?:[^0-9]|$)/i);
  return match ? normalizeVersion(match[1]) : '';
}

// ==========================================
// PERSISTED INJECTED KEYS & ANTI-LOOP GUARD
// ==========================================
const UPDATE_GUARD_KEY = 'cistek_update_guard_v1';
const UPDATE_SKIPPED_KEY = 'cistek_update_skipped_v1';
const INJECTED_KEYS_STORAGE_KEY = 'cistek_injected_update_keys_v1';
const WEB_RELOAD_SESSION_KEY = 'cistek_web_reloaded_release';
const WEB_AUTO_RELOAD_COOLDOWN_MS = 30 * 60 * 1000;
const GUARD_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function getEffectiveUpdateKey(release: Pick<PublicReleaseInfo, 'id' | 'sha256' | 'updateKey'>): string {
  if (typeof release.updateKey === 'string' && release.updateKey.trim()) {
    return release.updateKey.trim();
  }
  const sha = typeof release.sha256 === 'string' ? release.sha256.trim().toLowerCase() : '';
  if (sha.length >= 12) {
    return `uk_${sha.slice(0, 12)}`;
  }
  return `uk_${release.id}`;
}

function readLocalInjectedKeys(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(INJECTED_KEYS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((k): k is string => typeof k === 'string' && k.trim().length > 0));
    }
    return new Set();
  } catch {
    return new Set();
  }
}

function writeLocalInjectedKeys(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INJECTED_KEYS_STORAGE_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

export async function loadInjectedUpdateKeys(): Promise<Set<string>> {
  const merged = readLocalInjectedKeys();

  const desktop = getDesktopBridge();
  if (desktop?.getInjectedUpdateKeys) {
    try {
      const nativeKeys = await desktop.getInjectedUpdateKeys();
      if (Array.isArray(nativeKeys)) {
        for (const k of nativeKeys) {
          if (typeof k === 'string' && k.trim()) merged.add(k.trim());
        }
      }
    } catch {
      // Ignore native read failure (older shell)
    }
  }

  if (isNativeCapacitorApp() && Capacitor.isPluginAvailable('CistekUpdater')) {
    try {
      const res = await CistekUpdater.getInjectedUpdateKeys();
      if (Array.isArray(res?.keys)) {
        for (const k of res.keys) {
          if (typeof k === 'string' && k.trim()) merged.add(k.trim());
        }
      }
    } catch {
      // Ignore native read failure (older APK)
    }
  }

  writeLocalInjectedKeys(merged);
  return merged;
}

export async function markUpdateKeyInjected(
  release: Pick<PublicReleaseInfo, 'id' | 'version' | 'sha256' | 'updateKey'>
): Promise<string> {
  const key = getEffectiveUpdateKey(release);
  const current = readLocalInjectedKeys();
  current.add(key);
  writeLocalInjectedKeys(current);

  const desktop = getDesktopBridge();
  if (desktop?.markUpdateKeyInjected) {
    try {
      await desktop.markUpdateKeyInjected({
        key,
        version: release.version,
        releaseId: release.id,
        sha256: release.sha256,
      });
    } catch {
      // Ignore native write failure (older shell)
    }
  }

  if (isNativeCapacitorApp() && Capacitor.isPluginAvailable('CistekUpdater')) {
    try {
      await CistekUpdater.markUpdateKeyInjected({ key });
    } catch {
      // Ignore native write failure (older APK)
    }
  }

  return key;
}

export interface UpdateAttemptRecord {
  releaseId: string;
  platform: ReleasePlatform;
  version: string;
  versionCode: number;
  sha256: string;
  attempts: number;
  lastAttemptAt: number;
  reportedVersion: string;
  reportedVersionCode: number;
}

interface SkippedReleaseEntry {
  version: string;
  skippedAt: number;
}

function readUpdateGuardMap(): Record<string, UpdateAttemptRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(UPDATE_GUARD_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, UpdateAttemptRecord>) : {};
  } catch {
    return {};
  }
}

function writeUpdateGuardMap(map: Record<string, UpdateAttemptRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UPDATE_GUARD_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

function readSkippedReleasesMap(): Record<string, SkippedReleaseEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(UPDATE_SKIPPED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SkippedReleaseEntry>) : {};
  } catch {
    return {};
  }
}

function writeSkippedReleasesMap(map: Record<string, SkippedReleaseEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UPDATE_SKIPPED_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function isReleaseSkipped(releaseId: string): boolean {
  if (!releaseId) return false;
  const map = readSkippedReleasesMap();
  return Boolean(map[releaseId]);
}

export function skipReleaseVersion(releaseId: string, version: string): void {
  if (!releaseId) return;
  const map = readSkippedReleasesMap();
  map[releaseId] = { version, skippedAt: Date.now() };
  writeSkippedReleasesMap(map);
}

export function unskipReleaseVersion(releaseId: string): void {
  if (!releaseId) return;
  const map = readSkippedReleasesMap();
  if (releaseId in map) {
    delete map[releaseId];
    writeSkippedReleasesMap(map);
  }
}

export function pruneCompletedUpdateGuards(runtime: ClientRuntimeInfo): void {
  const now = Date.now();
  const map = readUpdateGuardMap();
  const skipped = readSkippedReleasesMap();
  let guardChanged = false;
  let skippedChanged = false;

  for (const [id, rec] of Object.entries(map)) {
    if (!rec || typeof rec !== 'object' || now - (rec.lastAttemptAt || 0) > GUARD_MAX_AGE_MS) {
      delete map[id];
      guardChanged = true;
      continue;
    }
    if (rec.platform === runtime.platform && rec.platform !== 'web') {
      const verReached = compareVersions(runtime.version, rec.version) >= 0;
      const codeReached =
        rec.platform !== 'android' ||
        !rec.versionCode ||
        runtime.versionCode >= rec.versionCode;
      if (verReached && codeReached) {
        delete map[id];
        guardChanged = true;
        if (id in skipped) {
          delete skipped[id];
          skippedChanged = true;
        }
      }
    }
  }

  for (const [id, entry] of Object.entries(skipped)) {
    if (!entry || now - (entry.skippedAt || 0) > GUARD_MAX_AGE_MS) {
      delete skipped[id];
      skippedChanged = true;
    }
  }

  if (guardChanged) writeUpdateGuardMap(map);
  if (skippedChanged) writeSkippedReleasesMap(skipped);
}

export function recordUpdateAttempt(release: PublicReleaseInfo, runtime: ClientRuntimeInfo): void {
  const map = readUpdateGuardMap();
  const prev = map[release.id];
  const sameReported =
    prev &&
    compareVersions(prev.reportedVersion, runtime.version) === 0 &&
    (runtime.platform !== 'android' || prev.reportedVersionCode === runtime.versionCode);
  map[release.id] = {
    releaseId: release.id,
    platform: release.platform,
    version: release.version,
    versionCode: release.versionCode || 0,
    sha256: (release.sha256 || '').toLowerCase(),
    attempts: sameReported ? (prev.attempts || 0) + 1 : 1,
    lastAttemptAt: Date.now(),
    reportedVersion: runtime.version,
    reportedVersionCode: runtime.versionCode || 0,
  };
  writeUpdateGuardMap(map);

  if (release.platform === 'web' || runtime.platform === 'web') {
    try {
      window.sessionStorage.setItem(WEB_RELOAD_SESSION_KEY, release.id);
    } catch {
      // Ignore sessionStorage errors
    }
  }
}

export function clearUpdateGuardForRelease(releaseId: string): void {
  if (!releaseId) return;
  const map = readUpdateGuardMap();
  if (releaseId in map) {
    delete map[releaseId];
    writeUpdateGuardMap(map);
  }
}

export function getUpdateLoopStatus(
  release: PublicReleaseInfo,
  runtime: ClientRuntimeInfo
): { blocked: boolean; record: UpdateAttemptRecord | null; reason: string } {
  const map = readUpdateGuardMap();
  const sha = (release.sha256 || '').toLowerCase();

  let match: UpdateAttemptRecord | null = map[release.id] || null;
  if (!match && sha && release.platform !== 'web') {
    for (const rec of Object.values(map)) {
      if (
        rec &&
        rec.platform === release.platform &&
        rec.sha256 &&
        rec.sha256 === sha &&
        rec.version === release.version
      ) {
        match = rec;
        break;
      }
    }
  }

  if (release.platform === 'web' || runtime.platform === 'web') {
    try {
      if (window.sessionStorage.getItem(WEB_RELOAD_SESSION_KEY) === release.id) {
        return {
          blocked: true,
          record: match,
          reason: 'Esta versión web ya se recargó en esta sesión. Se pausó la recarga automática para evitar un bucle.',
        };
      }
    } catch {
      // Ignore sessionStorage errors
    }
    if (match && match.attempts >= 1 && Date.now() - match.lastAttemptAt < WEB_AUTO_RELOAD_COOLDOWN_MS) {
      return {
        blocked: true,
        record: match,
        reason: 'Se intentó recargar esta versión web recientemente. Se pausó la recarga automática para evitar un bucle.',
      };
    }
    return { blocked: false, record: match, reason: '' };
  }

  if (!match || match.attempts < 1) {
    return { blocked: false, record: null, reason: '' };
  }

  const stillSameOrOlderVersion = compareVersions(runtime.version, match.reportedVersion) <= 0;
  const stillSameOrOlderCode =
    runtime.platform !== 'android' || runtime.versionCode <= (match.reportedVersionCode || 0);

  if (stillSameOrOlderVersion && stillSameOrOlderCode) {
    return {
      blocked: true,
      record: match,
      reason: `Se pausó la instalación automática para evitar un bucle: este equipo ya intentó instalar v${release.version} y sigue reportando v${runtime.version}.`,
    };
  }

  return { blocked: false, record: match, reason: '' };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function getClientRuntimeInfo(): Promise<ClientRuntimeInfo> {
  const bundled = getBundledAppVersion();
  const desktop = getDesktopBridge();
  if (desktop && isElectronApp()) {
    try {
      const info = desktop.getInfo ? await desktop.getInfo() : null;
      const version = normalizeVersion(info?.version) || bundled;
      return {
        platform: 'windows',
        version,
        versionCode: versionToCode(version),
        isPackagedDesktop: Boolean(info?.isPackaged),
        isPortableDesktop: Boolean(info?.isPortable),
        hasNativeAndroidUpdater: false,
      };
    } catch {
      return {
        platform: 'windows',
        version: bundled,
        versionCode: versionToCode(bundled),
        isPackagedDesktop: false,
        isPortableDesktop: false,
        hasNativeAndroidUpdater: false,
      };
    }
  }

  if (isNativeCapacitorApp()) {
    const available = Capacitor.isPluginAvailable('CistekUpdater');
    if (available) {
      try {
        const info = await CistekUpdater.getAppInfo();
        const version = normalizeVersion(info.versionName) || bundled;
        return {
          platform: 'android',
          version,
          versionCode: Number(info.versionCode) || versionToCode(version),
          isPackagedDesktop: false,
          isPortableDesktop: false,
          hasNativeAndroidUpdater: true,
        };
      } catch {
        // Fall through
      }
    }
    return {
      platform: 'android',
      version: bundled,
      versionCode: versionToCode(bundled),
      isPackagedDesktop: false,
      isPortableDesktop: false,
      hasNativeAndroidUpdater: false,
    };
  }

  return {
    platform: 'web',
    version: bundled,
    versionCode: versionToCode(bundled),
    isPackagedDesktop: false,
    isPortableDesktop: false,
    hasNativeAndroidUpdater: false,
  };
}

export function fetchLatestUpdates(): Promise<LatestUpdatesResponse> {
  return apiRequest<LatestUpdatesResponse>('/api/updates/latest');
}

export function fetchAdminReleases(): Promise<AdminReleasesResponse> {
  return apiRequest<AdminReleasesResponse>('/api/updates/releases');
}

export interface UploadReleaseOptions {
  file: File;
  version?: string;
  notes?: string;
  variant?: ReleaseVariant;
  mandatory?: boolean;
  publishNow?: boolean;
  onProgress?: (percent: number, loaded: number, total: number) => void;
}

export function uploadSystemRelease(opts: UploadReleaseOptions): Promise<{
  release: SystemReleaseRecord;
  manifest: ReleasesManifest;
  activeWebVersion: string | null;
  activeWebReleaseId: string | null;
  notifiedClients: number;
}> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = buildApiUrl('/api/updates/upload');
    const form = new FormData();
    form.append('file', opts.file);
    if (opts.version?.trim()) form.append('version', opts.version.trim());
    if (opts.notes?.trim()) form.append('notes', opts.notes.trim());
    if (opts.variant) form.append('variant', opts.variant);
    form.append('mandatory', opts.mandatory ? 'true' : 'false');
    form.append('publishNow', opts.publishNow === false ? 'false' : 'true');

    xhr.open('POST', url, true);
    const token = getAuthToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    for (const [k, v] of Object.entries(getTunnelHeaders(url))) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onProgress) {
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        opts.onProgress(pct, ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed && typeof parsed === 'object') {
        resolve(
          parsed as {
            release: SystemReleaseRecord;
            manifest: ReleasesManifest;
            activeWebVersion: string | null;
            activeWebReleaseId: string | null;
            notifiedClients: number;
          }
        );
      } else {
        const errObj = (parsed && typeof parsed === 'object' ? parsed : {}) as {
          error?: string;
          scan?: ReleaseScanReport;
        };
        const err = new Error(errObj.error || `Error ${xhr.status} al subir el paquete.`) as Error & {
          scan?: ReleaseScanReport;
        };
        err.scan = errObj.scan;
        reject(err);
      }
    };

    xhr.onerror = () => {
      reject(new Error('Error de red al subir la actualización. Verifica tu conexión con el servidor.'));
    };
    xhr.onabort = () => {
      reject(new Error('Subida cancelada.'));
    };

    xhr.send(form);
  });
}

export function activateRelease(id: string) {
  return apiRequest<{
    ok: boolean;
    release: SystemReleaseRecord;
    manifest: ReleasesManifest;
    activeWebVersion: string | null;
    activeWebReleaseId: string | null;
    notifiedClients: number;
  }>(`/api/updates/${encodeURIComponent(id)}/activate`, { method: 'POST' });
}

export function rescanRelease(id: string) {
  return apiRequest<{
    ok: boolean;
    integrityOk: boolean;
    release: SystemReleaseRecord;
    manifest: ReleasesManifest;
  }>(`/api/updates/${encodeURIComponent(id)}/rescan`, { method: 'POST' });
}

export function updateReleaseMeta(
  id: string,
  patch: { notes?: string; mandatory?: boolean; version?: string }
) {
  return apiRequest<{ ok: boolean; release: SystemReleaseRecord; manifest: ReleasesManifest }>(
    `/api/updates/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(patch) }
  );
}

export function deleteRelease(id: string) {
  return apiRequest<{
    ok: boolean;
    manifest: ReleasesManifest;
    activeWebVersion: string | null;
    activeWebReleaseId: string | null;
  }>(`/api/updates/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function rollbackWebToBase() {
  return apiRequest<{
    ok: boolean;
    manifest: ReleasesManifest;
    activeWebVersion: null;
    activeWebReleaseId: null;
  }>('/api/updates/web/rollback-base', { method: 'POST' });
}

export function saveUpdateSettings(settings: Partial<UpdateSettings>) {
  return apiRequest<{ ok: boolean; settings: UpdateSettings; manifest: ReleasesManifest }>(
    '/api/updates/settings',
    { method: 'PATCH', body: JSON.stringify(settings) }
  );
}

export function resolveAbsoluteDownloadUrl(downloadPath: string): string {
  const rel = buildApiUrl(downloadPath);
  if (/^https?:\/\//i.test(rel)) return rel;
  if (typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)) {
    return `${window.location.origin}${rel.startsWith('/') ? rel : `/${rel}`}`;
  }
  return `http://127.0.0.1:3000${rel.startsWith('/') ? rel : `/${rel}`}`;
}

export function triggerDirectDownload(downloadPath: string, fileName?: string): void {
  const url = resolveAbsoluteDownloadUrl(downloadPath);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || '';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function applyClientUpdate(
  release: PublicReleaseInfo,
  runtime: ClientRuntimeInfo,
  onProgress: (ev: UpdateProgressEvent) => void,
  silentDesktop = true,
  options?: { isManual?: boolean; allowDowngrade?: boolean }
): Promise<{
  ok: boolean;
  installing?: boolean;
  needsPermission?: boolean;
  devMode?: boolean;
  alreadyInjected?: boolean;
  loopPrevented?: boolean;
  message?: string;
  error?: string;
}> {
  const absoluteUrl = resolveAbsoluteDownloadUrl(release.downloadUrl);
  const updateKey = getEffectiveUpdateKey(release);

  if (release.platform === 'web' || runtime.platform === 'web') {
    onProgress({ stage: 'installing', percent: 90, message: 'Aplicando nueva interfaz web...' });
    await markUpdateKeyInjected(release);
    try {
      window.sessionStorage.setItem(WEB_RELOAD_SESSION_KEY, release.id);
    } catch {
      // Ignore sessionStorage errors
    }
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
      }
    } catch {
      // Ignore cache clear issues
    }
    onProgress({ stage: 'done', percent: 100, message: 'Recargando CISTek ERP...' });
    window.setTimeout(() => window.location.reload(), 400);
    return { ok: true };
  }

  if (runtime.platform === 'windows') {
    const desktop = getDesktopBridge();
    if (desktop?.downloadAndInstallUpdate) {
      const unsubscribe = desktop.onUpdateProgress ? desktop.onUpdateProgress(onProgress) : () => {};
      try {
        const res = await desktop.downloadAndInstallUpdate({
          url: absoluteUrl,
          sha256: release.sha256,
          version: release.version,
          variant: release.variant,
          fileName: release.originalName,
          silent: silentDesktop,
          releaseId: release.id,
          updateKey,
          force: Boolean(options?.isManual),
        });
        return res;
      } finally {
        unsubscribe();
      }
    }
    await markUpdateKeyInjected(release);
    triggerDirectDownload(release.downloadUrl, release.originalName);
    return { ok: true, message: 'Descarga iniciada. Ejecuta el instalador cuando termine.' };
  }

  if (runtime.platform === 'android') {
    if (runtime.hasNativeAndroidUpdater && Capacitor.isPluginAvailable('CistekUpdater')) {
      const handle = await CistekUpdater.addListener('updateProgress', onProgress);
      try {
        const res = await CistekUpdater.downloadAndInstall({
          url: absoluteUrl,
          sha256: release.sha256,
          fileName: release.originalName,
          updateKey,
          force: Boolean(options?.isManual),
          allowDowngrade: Boolean(options?.allowDowngrade),
        });
        return res;
      } catch (err) {
        return { ok: false, error: (err as Error).message || 'No se pudo descargar el APK.' };
      } finally {
        void handle.remove().catch(() => {});
      }
    }
    triggerDirectDownload(release.downloadUrl, release.originalName);
    onProgress({
      stage: 'done',
      percent: 100,
      message: 'Descarga iniciada. Abre el archivo APK descargado para instalar.',
    });
    return { ok: true, message: 'Descarga iniciada en Android. Toca el APK para instalar.' };
  }

  return { ok: false, error: 'Plataforma no compatible.' };
}
