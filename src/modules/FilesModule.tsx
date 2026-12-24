import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderLock,
  FolderPlus,
  FolderUp,
  HardDrive,
  Home,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, buildUploadUrl, getAuthToken, uploadFile } from '../lib/api';
import type { StorageFileItem, StorageFolder, StorageQuotaInfo, UserRole } from '../types/erp';

interface FilesModuleProps {
  companyId: string;
  username: string;
  role: UserRole;
  folders: StorageFolder[];
  notify: (title: string, msg: string) => void;
}

interface ScannedEntry {
  file: File;
  relativeFolderPath: string;
  relativeFullPath: string;
}

type RootViewMode = 'all' | 'shared' | 'private';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(idx === 0 ? 0 : 1) : val.toFixed(2)} ${units[idx]}`;
}

function getFileIcon(filename: string) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return <FileImage className="h-5 w-5 text-sky-500" />;
  }
  if (['csv', 'xls', 'xlsx'].includes(ext)) {
    return <FileSpreadsheet className="h-5 w-5 text-emerald-500" />;
  }
  if (['mp3', 'wav', 'ogg', 'webm', 'm4a', 'aac'].includes(ext)) {
    return <FileAudio className="h-5 w-5 text-violet-500" />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return <FileArchive className="h-5 w-5 text-amber-500" />;
  }
  if (['json', 'xml', 'js', 'ts', 'html', 'css', 'txt'].includes(ext)) {
    return <FileCode className="h-5 w-5 text-indigo-500" />;
  }
  return <FileText className="h-5 w-5 text-blue-500" />;
}

function isFolderOrAncestorPrivate(folder: StorageFolder, allFolders: StorageFolder[]): boolean {
  const map = new Map(allFolders.map((f) => [f.id, f]));
  let cur: StorageFolder | undefined = folder;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.privada) return true;
    cur = cur.parentId ? map.get(cur.parentId) : undefined;
  }
  return false;
}

function buildSecureFileUrl(companyId: string, filename: string, isPrivate: boolean): string {
  const base = buildUploadUrl(companyId, filename);
  if (!isPrivate) return base;
  const token = getAuthToken();
  if (!token) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}t=${encodeURIComponent(token)}`;
}

async function readDirectoryEntriesRecursive(
  entry: FileSystemEntry,
  currentFolderPath: string,
  out: ScannedEntry[]
): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const relFull = currentFolderPath ? `${currentFolderPath}/${file.name}` : file.name;
    out.push({
      file,
      relativeFolderPath: currentFolderPath,
      relativeFullPath: relFull,
    });
  } else if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const nextPath = currentFolderPath ? `${currentFolderPath}/${entry.name}` : entry.name;
    const reader = dirEntry.createReader();
    const readBatch = (): Promise<FileSystemEntry[]> =>
      new Promise((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
    let batch: FileSystemEntry[] = [];
    do {
      batch = await readBatch();
      for (const child of batch) {
        await readDirectoryEntriesRecursive(child, nextPath, out);
      }
    } while (batch.length > 0);
  }
}

async function scanDroppedDataTransfer(dt: DataTransfer): Promise<ScannedEntry[]> {
  const out: ScannedEntry[] = [];
  const items = Array.from(dt.items || []);
  const entries = items
    .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
    .filter((e): e is FileSystemEntry => e !== null);

  if (entries.length > 0) {
    for (const entry of entries) {
      await readDirectoryEntriesRecursive(entry, '', out);
    }
    return out;
  }

  for (const file of Array.from(dt.files || [])) {
    out.push({ file, relativeFolderPath: '', relativeFullPath: file.name });
  }
  return out;
}

function scanInputFileList(fileList: FileList | null): ScannedEntry[] {
  if (!fileList) return [];
  const out: ScannedEntry[] = [];
  for (const file of Array.from(fileList)) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    if (rel && rel.includes('/')) {
      const parts = rel.split('/');
      parts.pop();
      const folderPath = parts.join('/');
      out.push({ file, relativeFolderPath: folderPath, relativeFullPath: rel });
    } else {
      out.push({ file, relativeFolderPath: '', relativeFullPath: file.name });
    }
  }
  return out;
}

export const FilesModule: React.FC<FilesModuleProps> = ({
  companyId,
  username,
  role,
  folders: initialFolders,
  notify,
}) => {
  const isAdmin = role === 'admin' || role === 'creador';
  const [folders, setFolders] = useState<StorageFolder[]>(initialFolders);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [rootView, setRootView] = useState<RootViewMode>('all');
  const [history, setHistory] = useState<Array<string | null>>([]);
  const [viewMode, setViewMode] = useState<'grid' | 'details'>('grid');
  const [search, setSearch] = useState('');
  const [selectedFileKey, setSelectedFileKey] = useState<string | null>(null);

  // Drag & drop state
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Pending upload preview (for folders or multiple files)
  const [pendingEntries, setPendingEntries] = useState<ScannedEntry[] | null>(null);
  const [pendingPrivate, setPendingPrivate] = useState(false);
  const [pendingDesc, setPendingDesc] = useState('');
  const [pendingExpiration, setPendingExpiration] = useState('perm');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0, currentName: '' });

  // Quota & upsell modal
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [quotaNeededBytes, setQuotaNeededBytes] = useState(0);
  const [requestGb, setRequestGb] = useState(10);
  const [requestNote, setRequestNote] = useState('');
  const [submittingQuotaReq, setSubmittingQuotaReq] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [cfgPrice, setCfgPrice] = useState('49');
  const [cfgAdvisorName, setCfgAdvisorName] = useState('');
  const [cfgAdvisorPhone, setCfgAdvisorPhone] = useState('');
  const [cfgAdvisorEmail, setCfgAdvisorEmail] = useState('');

  // Folder create/edit modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editFolderId, setEditFolderId] = useState('');
  const [folderName, setFolderName] = useState('');
  const [folderDesc, setFolderDesc] = useState('');
  const [folderPrivate, setFolderPrivate] = useState(false);

  // Sync folders from websocket/bootstrap prop
  useEffect(() => {
    setFolders(initialFolders);
  }, [initialFolders]);

  const loadQuota = useCallback(async () => {
    try {
      const info = await apiRequest<StorageQuotaInfo>('/api/files/quota');
      setQuota(info);
      setCfgPrice(String(info.pricing.pricePerGbMxn));
      setCfgAdvisorName(info.pricing.advisorName);
      setCfgAdvisorPhone(info.pricing.advisorPhone);
      setCfgAdvisorEmail(info.pricing.advisorEmail);
    } catch {
      // Ignore silent quota refresh errors
    }
  }, []);

  const refreshFolders = useCallback(async () => {
    try {
      const list = await apiRequest<StorageFolder[]>('/api/files/folders');
      setFolders(list);
      void loadQuota();
    } catch (err) {
      notify('Almacén', (err as Error).message);
    }
  }, [loadQuota, notify]);

  useEffect(() => {
    void loadQuota();
  }, [loadQuota]);

  const folderById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const currentFolder = currentFolderId ? folderById.get(currentFolderId) || null : null;
  const currentFolderIsPrivate = currentFolder
    ? isFolderOrAncestorPrivate(currentFolder, folders)
    : rootView === 'private';

  const navigateToFolder = (nextId: string | null, nextRootMode?: RootViewMode) => {
    setHistory((prev) => [...prev.slice(-20), currentFolderId]);
    setCurrentFolderId(nextId);
    setSelectedFileKey(null);
    if (nextRootMode) setRootView(nextRootMode);
  };

  const goBack = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      const target = copy.pop() ?? null;
      setCurrentFolderId(target);
      setSelectedFileKey(null);
      return copy;
    });
  };

  const goUp = () => {
    if (!currentFolder) return;
    navigateToFolder(currentFolder.parentId || null);
  };

  // Breadcrumbs for Windows 11 address bar
  const breadcrumbs = useMemo(() => {
    const chain: StorageFolder[] = [];
    let cur = currentFolder;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentId ? folderById.get(cur.parentId) || null : null;
    }
    return chain;
  }, [currentFolder, folderById]);

  const sharedRootFolders = useMemo(
    () => folders.filter((f) => !f.parentId && !isFolderOrAncestorPrivate(f, folders)),
    [folders]
  );
  const privateRootFolders = useMemo(
    () => folders.filter((f) => !f.parentId && isFolderOrAncestorPrivate(f, folders)),
    [folders]
  );

  // Compute total size of a folder recursively (for explorer details view)
  const getFolderTotalBytes = useCallback(
    (folderId: string): { bytes: number; filesCount: number } => {
      let bytes = 0;
      let filesCount = 0;
      const stack = [folderId];
      const visited = new Set<string>();
      while (stack.length > 0) {
        const id = stack.pop()!;
        if (visited.has(id)) continue;
        visited.add(id);
        const f = folderById.get(id);
        if (!f) continue;
        for (const a of f.archivos || []) {
          bytes += Number(a.sizeBytes || 0);
          filesCount++;
        }
        for (const child of folders) {
          if (child.parentId === id) stack.push(child.id);
        }
      }
      return { bytes, filesCount };
    },
    [folderById, folders]
  );

  // Visible child folders & files in current location
  const visibleFolders = useMemo(() => {
    let list: StorageFolder[];
    if (currentFolderId) {
      list = folders.filter((f) => (f.parentId || null) === currentFolderId);
    } else if (rootView === 'shared') {
      list = sharedRootFolders;
    } else if (rootView === 'private') {
      list = privateRootFolders;
    } else {
      list = folders.filter((f) => !f.parentId);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = folders.filter((f) => {
        const matchName = f.nombre.toLowerCase().includes(q) || (f.descripcion || '').toLowerCase().includes(q);
        return matchName;
      });
    }
    return list.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [currentFolderId, folders, privateRootFolders, rootView, search, sharedRootFolders]);

  const visibleFiles = useMemo(() => {
    let files: Array<StorageFileItem & { folderId: string; folderPrivate: boolean }> = [];
    if (search.trim()) {
      const q = search.toLowerCase();
      for (const f of folders) {
        const priv = isFolderOrAncestorPrivate(f, folders);
        for (const a of f.archivos || []) {
          const hay = `${a.originalName} ${a.descripcion || ''} ${a.fecha} ${a.subido_por} ${a.relativePath || ''}`.toLowerCase();
          if (hay.includes(q)) {
            files.push({ ...a, folderId: f.id, folderPrivate: priv });
          }
        }
      }
    } else if (currentFolder) {
      const priv = isFolderOrAncestorPrivate(currentFolder, folders);
      files = (currentFolder.archivos || [])
        .slice()
        .reverse()
        .map((a) => ({ ...a, folderId: currentFolder.id, folderPrivate: priv }));
    }
    return files;
  }, [currentFolder, folders, search]);

  const canManageFolder = (f: StorageFolder): boolean => {
    if (isFolderOrAncestorPrivate(f, folders)) {
      return (f.creado_por || '').toLowerCase() === username.toLowerCase() || Boolean(f.privada);
    }
    return isAdmin;
  };

  // Folder create/edit
  const openCreateFolder = (priv: boolean) => {
    setEditFolderId('');
    setFolderName('');
    setFolderDesc('');
    setFolderPrivate(priv || currentFolderIsPrivate || !isAdmin);
    setFolderModalOpen(true);
  };

  const openEditFolder = (f: StorageFolder) => {
    setEditFolderId(f.id);
    setFolderName(f.nombre);
    setFolderDesc(f.descripcion || '');
    setFolderPrivate(Boolean(f.privada));
    setFolderModalOpen(true);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) return;
    try {
      const updated = await apiRequest<StorageFolder[]>('/api/files/folders', {
        method: 'POST',
        body: JSON.stringify({
          id: editFolderId || undefined,
          nombre: folderName.trim(),
          descripcion: folderDesc.trim(),
          parentId: editFolderId ? undefined : currentFolderId,
          privada: folderPrivate,
        }),
      });
      setFolders(updated);
      setFolderModalOpen(false);
      notify(
        'Almacén',
        folderPrivate
          ? 'Carpeta privada guardada. Solo tú podrás verla.'
          : 'Carpeta compartida guardada.'
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleDeleteFolder = async (folder: StorageFolder) => {
    try {
      const updated = await apiRequest<StorageFolder[]>(`/api/files/folders/${folder.id}`, {
        method: 'DELETE',
      });
      setFolders(updated);
      if (currentFolderId === folder.id) {
        setCurrentFolderId(folder.parentId || null);
      }
      void loadQuota();
      notify('Almacén', `Carpeta "${folder.nombre}" eliminada.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const handleDeleteFile = async (folderId: string, filename: string) => {
    try {
      const updated = await apiRequest<StorageFolder[]>(
        `/api/files/folders/${folderId}/files/${encodeURIComponent(filename)}`,
        { method: 'DELETE' }
      );
      setFolders(updated);
      setSelectedFileKey(null);
      void loadQuota();
      notify('Almacén', 'Archivo eliminado.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  // Evaluate scanned entries (total weight upfront & quota check)
  const queueScannedEntries = useCallback(
    (entries: ScannedEntry[]) => {
      if (entries.length === 0) return;
      const totalBytes = entries.reduce((sum, e) => sum + e.file.size, 0);
      setPendingEntries(entries);
      setPendingPrivate(currentFolderIsPrivate || !isAdmin);
      setPendingDesc('');
      setPendingExpiration('perm');

      if (quota && !quota.unlimited && totalBytes > quota.remainingBytes) {
        const deficitBytes = totalBytes - quota.remainingBytes;
        const suggestedGb = Math.max(1, Math.ceil(deficitBytes / (1024 * 1024 * 1024)));
        setQuotaNeededBytes(totalBytes);
        setRequestGb(suggestedGb < 5 ? 5 : suggestedGb);
        setQuotaModalOpen(true);
      }
    },
    [currentFolderIsPrivate, isAdmin, quota]
  );

  const pendingStats = useMemo(() => {
    if (!pendingEntries) return { totalBytes: 0, folderCount: 0, fileCount: 0, folderPaths: [] as string[] };
    const totalBytes = pendingEntries.reduce((sum, e) => sum + e.file.size, 0);
    const folderSet = new Set<string>();
    for (const e of pendingEntries) {
      if (!e.relativeFolderPath) continue;
      const parts = e.relativeFolderPath.split('/').filter(Boolean);
      let acc = '';
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        folderSet.add(acc);
      }
    }
    return {
      totalBytes,
      folderCount: folderSet.size,
      fileCount: pendingEntries.length,
      folderPaths: Array.from(folderSet).sort((a, b) => a.length - b.length),
    };
  }, [pendingEntries]);

  const exceedsQuota =
    Boolean(quota && !quota.unlimited && pendingStats.totalBytes > quota.remainingBytes);

  const executePendingUpload = async () => {
    if (!pendingEntries || pendingEntries.length === 0) return;
    if (exceedsQuota) {
      setQuotaNeededBytes(pendingStats.totalBytes);
      setQuotaModalOpen(true);
      return;
    }

    setUploading(true);
    setUploadProgress({ done: 0, total: pendingEntries.length, currentName: 'Preparando carpetas...' });

    try {
      let folderMap: Record<string, string> = {};
      if (pendingStats.folderPaths.length > 0) {
        const ensured = await apiRequest<{ mapping: Record<string, string>; folders: StorageFolder[] }>(
          '/api/files/folders/ensure-tree',
          {
            method: 'POST',
            body: JSON.stringify({
              rootParentId: currentFolderId,
              paths: pendingStats.folderPaths,
              privada: pendingPrivate,
            }),
          }
        );
        folderMap = ensured.mapping;
        setFolders(ensured.folders);
      }

      // If uploading loose files at root (no folder selected and no nested folder), create/pick a target folder
      let fallbackRootFolderId = currentFolderId;
      const hasRootLooseFiles = pendingEntries.some((e) => !e.relativeFolderPath);
      if (hasRootLooseFiles && !fallbackRootFolderId) {
        const defaultName = pendingPrivate ? `Mis Archivos (${username})` : 'Documentos Generales';
        const existing = folders.find(
          (f) =>
            !f.parentId &&
            f.nombre.toLowerCase() === defaultName.toLowerCase() &&
            Boolean(f.privada) === pendingPrivate
        );
        if (existing) {
          fallbackRootFolderId = existing.id;
        } else {
          const updated = await apiRequest<StorageFolder[]>('/api/files/folders', {
            method: 'POST',
            body: JSON.stringify({
              nombre: defaultName,
              descripcion: pendingPrivate ? 'Carpeta privada personal' : 'Archivos subidos a la raíz',
              privada: pendingPrivate,
            }),
          });
          setFolders(updated);
          const created = updated.find(
            (f) => !f.parentId && f.nombre.toLowerCase() === defaultName.toLowerCase()
          );
          fallbackRootFolderId = created?.id || updated[updated.length - 1]?.id || null;
        }
      }

      let uploadedCount = 0;
      for (const entry of pendingEntries) {
        const targetId = entry.relativeFolderPath
          ? folderMap[entry.relativeFolderPath] || fallbackRootFolderId
          : fallbackRootFolderId;
        if (!targetId) continue;

        setUploadProgress({
          done: uploadedCount,
          total: pendingEntries.length,
          currentName: entry.relativeFullPath,
        });

        const up = await uploadFile(entry.file);
        const updatedFolders = await apiRequest<StorageFolder[]>(
          `/api/files/folders/${targetId}/link`,
          {
            method: 'POST',
            body: JSON.stringify({
              filename: up.filename,
              originalName: up.originalName,
              descripcion: pendingDesc.trim(),
              expiracion: pendingExpiration,
              sizeBytes: up.sizeBytes,
              relativePath: entry.relativeFullPath,
              mimeType: entry.file.type || '',
            }),
          }
        );
        setFolders(updatedFolders);
        uploadedCount++;
      }

      setPendingEntries(null);
      setPendingDesc('');
      void loadQuota();
      notify(
        'Subida Completa',
        `${uploadedCount} archivo(s) subido(s) (${formatBytes(pendingStats.totalBytes)}).`
      );
    } catch (err) {
      const msg = (err as Error).message || 'No se pudo completar la subida.';
      const status = (err as Error & { status?: number }).status;
      if (status === 413 || /límite de almacenamiento/i.test(msg)) {
        setQuotaNeededBytes(pendingStats.totalBytes);
        setQuotaModalOpen(true);
      } else {
        notify('Error al subir', msg);
      }
    } finally {
      setUploading(false);
    }
  };

  // Drag handlers
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current++;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);
    try {
      const scanned = await scanDroppedDataTransfer(e.dataTransfer);
      queueScannedEntries(scanned);
    } catch (err) {
      notify('Error al leer carpeta', (err as Error).message);
    }
  };

  // Quota requests & advisor contact
  const estimatedCost = Number((requestGb * (quota?.pricing.pricePerGbMxn ?? 49)).toFixed(2));
  const advisorPhoneClean = (quota?.pricing.advisorPhone || '').replace(/\D/g, '');
  const quoteSummaryText = `Hola ${quota?.pricing.advisorName || 'Asesor'}, requiero ampliar el almacenamiento de mi empresa (${companyId}) en CISTek ERP por +${requestGb} GB. Cotización estimada: $${estimatedCost.toFixed(2)} MXN ($${(quota?.pricing.pricePerGbMxn ?? 49).toFixed(2)} MXN/GB). Espacio actual usado: ${formatBytes(quota?.usedBytes || 0)}.`;

  const submitQuotaRequest = async () => {
    setSubmittingQuotaReq(true);
    try {
      await apiRequest('/api/files/quota-request', {
        method: 'POST',
        body: JSON.stringify({
          gbSolicitados: requestGb,
          nota: requestNote.trim() || `Subida pendiente de ${formatBytes(quotaNeededBytes)}`,
        }),
      });
      await loadQuota();
      setRequestNote('');
      notify(
        'Solicitud Enviada',
        `Se registró tu cotización de +${requestGb} GB ($${estimatedCost.toFixed(2)} MXN) para atención del asesor.`
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    } finally {
      setSubmittingQuotaReq(false);
    }
  };

  const handleAssignGbAdmin = async (gbToAdd: number, requestId?: string) => {
    try {
      await apiRequest('/api/files/quota-assign', {
        method: 'POST',
        body: JSON.stringify({ addGb: gbToAdd, requestId }),
      });
      await loadQuota();
      notify('Espacio Asignado', `Se agregaron +${gbToAdd} GB a la cuenta de la empresa.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const saveQuotaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/files/quota-config', {
        method: 'POST',
        body: JSON.stringify({
          pricePerGbMxn: Number(cfgPrice || 0),
          advisorName: cfgAdvisorName,
          advisorPhone: cfgAdvisorPhone,
          advisorEmail: cfgAdvisorEmail,
        }),
      });
      await loadQuota();
      setConfigOpen(false);
      notify('Tarifas Guardadas', 'Se actualizó el costo por GB y los datos del asesor.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const usagePercent =
    quota && !quota.unlimited && quota.limitBytes > 0
      ? Math.min(100, Math.round((quota.usedBytes / quota.limitBytes) * 100))
      : 0;

  return (
    <div
      className="relative flex min-h-[680px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#191919]"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Hidden File & Directory Pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          queueScannedEntries(scanInputFileList(e.target.files));
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          queueScannedEntries(scanInputFileList(e.target.files));
          e.target.value = '';
        }}
      />

      {/* Full Explorer Drag Overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center bg-blue-600/15 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-blue-500 bg-white/95 px-8 py-6 shadow-2xl dark:bg-slate-900/95">
            <FolderUp className="h-12 w-12 text-blue-600 dark:text-blue-400" />
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Suelta archivos o carpetas completas aquí
            </div>
            <p className="text-xs text-slate-500">
              Se calculará el peso total antes de subirlo y se respetará la estructura de subcarpetas.
            </p>
          </div>
        </div>
      )}

      {/* WINDOWS 11 COMMAND BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-2.5 dark:border-slate-800 dark:bg-[#202020]">
        <div className="flex flex-wrap items-center gap-1.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => openCreateFolder(false)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <FolderPlus className="h-4 w-4" />
              <span>Nueva carpeta</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateFolder(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
          >
            <FolderLock className="h-4 w-4" />
            <span>Carpeta privada</span>
          </button>
          <div className="mx-1 hidden h-5 w-px bg-slate-300 dark:bg-slate-700 sm:block" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#2b2b2b] dark:text-slate-200 dark:hover:bg-[#333333]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Subir archivos</span>
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#2b2b2b] dark:text-slate-200 dark:hover:bg-[#333333]"
          >
            <FolderUp className="h-3.5 w-3.5" />
            <span>Subir carpeta</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuotaNeededBytes(0);
              setQuotaModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>Más espacio (GB)</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Vista en cuadrícula"
            onClick={() => setViewMode('grid')}
            className={`flex h-9 w-9 items-center justify-center rounded-lg ${
              viewMode === 'grid'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Vista de detalles"
            onClick={() => setViewMode('details')}
            className={`flex h-9 w-9 items-center justify-center rounded-lg ${
              viewMode === 'details'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Actualizar"
            onClick={() => void refreshFolders()}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* WINDOWS 11 ADDRESS & SEARCH BAR */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#1f1f1f]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={goBack}
            disabled={history.length === 0}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Atrás"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goUp}
            disabled={!currentFolder}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Subir un nivel"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>

        {/* Breadcrumb Path */}
        <div className="flex min-h-[34px] flex-1 min-w-[200px] items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-[#2a2a2a]">
          <button
            type="button"
            onClick={() => navigateToFolder(null, 'all')}
            className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Home className="h-3.5 w-3.5 text-blue-500" />
            <span>Almacén</span>
          </button>
          {!currentFolder && rootView !== 'all' && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="font-semibold text-slate-800 dark:text-white">
                {rootView === 'private' ? 'Mis carpetas privadas' : 'Carpetas compartidas'}
              </span>
            </>
          )}
          {breadcrumbs.map((crumb) => (
            <React.Fragment key={crumb.id}>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <button
                type="button"
                onClick={() => navigateToFolder(crumb.id)}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {crumb.privada && <Lock className="h-3 w-3 text-amber-500" />}
                <span>{crumb.nombre}</span>
              </button>
            </React.Fragment>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar en el almacén..."
            className="h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#2a2a2a]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Pending Upload Preview Banner (shows total weight upfront!) */}
      {pendingEntries && pendingEntries.length > 0 && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 text-xs ${
            exceedsQuota
              ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
              : 'border-blue-200 bg-blue-50 text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-100'
          }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <FolderUp className="h-4 w-4 shrink-0" />
              <span>
                Preparado: {pendingStats.fileCount} archivo(s)
                {pendingStats.folderCount > 0 ? ` en ${pendingStats.folderCount} carpeta(s)` : ''} · Peso total:{' '}
                <strong className="font-mono">{formatBytes(pendingStats.totalBytes)}</strong>
              </span>
              {quota && !quota.unlimited && (
                <span className="font-mono opacity-80">
                  (Disponible: {formatBytes(quota.remainingBytes)})
                </span>
              )}
            </div>
            {exceedsQuota ? (
              <p className="text-[11px] font-medium text-red-700 dark:text-red-300">
                Este contenido sobrepasa el espacio asignado. Cotiza o asigna más GB para continuar.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={pendingDesc}
                  onChange={(e) => setPendingDesc(e.target.value)}
                  placeholder="Descripción opcional..."
                  className="h-8 rounded-lg border border-blue-200 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <select
                  value={pendingExpiration}
                  onChange={(e) => setPendingExpiration(e.target.value)}
                  className="h-8 rounded-lg border border-blue-200 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="perm">Permanente</option>
                  <option value="12h">Expira en 12h</option>
                  <option value="1d">Expira en 1 día</option>
                  <option value="1w">Expira en 1 semana</option>
                  <option value="1m">Expira en 1 mes</option>
                </select>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={pendingPrivate || currentFolderIsPrivate || !isAdmin}
                    disabled={currentFolderIsPrivate || !isAdmin}
                    onChange={(e) => setPendingPrivate(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <Lock className="h-3 w-3 text-amber-500" />
                  <span>Carpeta privada (solo yo)</span>
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {uploading ? (
              <div className="min-w-[180px] text-right">
                <div className="font-mono text-[11px] font-semibold">
                  {uploadProgress.done}/{uploadProgress.total} · {uploadProgress.currentName}
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{
                      width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <>
                {exceedsQuota ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuotaNeededBytes(pendingStats.totalBytes);
                      setQuotaModalOpen(true);
                    }}
                    className="h-9 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Ampliar espacio
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void executePendingUpload()}
                    className="h-9 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Iniciar subida
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingEntries(null)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Cancelar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* MAIN EXPLORER BODY */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-12">
        {/* LEFT NAVIGATION PANE (Windows 11 Tree) */}
        <aside className="space-y-3 border-b border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#1c1c1c] lg:col-span-3 lg:border-b-0 lg:border-r">
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigateToFolder(null, 'all')}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentFolderId === null && rootView === 'all'
                  ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300'
                  : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Home className="h-4 w-4 text-blue-500" />
              <span>Inicio (Todo)</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToFolder(null, 'shared')}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentFolderId === null && rootView === 'shared'
                  ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300'
                  : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Folder className="h-4 w-4 text-amber-500" />
              <span>Carpetas compartidas</span>
              <span className="ml-auto font-mono text-[10px] text-slate-400">
                {sharedRootFolders.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateToFolder(null, 'private')}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                currentFolderId === null && rootView === 'private'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <FolderLock className="h-4 w-4 text-amber-600" />
              <span>Mis privadas</span>
              <span className="ml-auto font-mono text-[10px] text-slate-400">
                {privateRootFolders.length}
              </span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
            <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Privadas · Solo tú
            </div>
            {privateRootFolders.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-slate-400">Sin carpetas privadas</p>
            ) : (
              <div className="space-y-0.5">
                {privateRootFolders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => navigateToFolder(f.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      currentFolderId === f.id
                        ? 'bg-amber-500/15 font-semibold text-amber-700 dark:text-amber-300'
                        : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <FolderLock className="h-4 w-4 shrink-0 text-amber-500" />
                    <span className="truncate">{f.nombre}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
            <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Compartidas
            </div>
            {sharedRootFolders.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-slate-400">Sin carpetas compartidas</p>
            ) : (
              <div className="space-y-0.5">
                {sharedRootFolders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => navigateToFolder(f.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      currentFolderId === f.id
                        ? 'bg-blue-600/15 font-semibold text-blue-700 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Folder className="h-4 w-4 shrink-0 text-amber-400" />
                    <span className="truncate">{f.nombre}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Storage Card in Sidebar */}
          {quota && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#252525]">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white">
                <HardDrive className="h-4 w-4 text-blue-500" />
                <span>Espacio de almacén</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className={`h-full transition-all ${
                    usagePercent >= 90
                      ? 'bg-red-500'
                      : usagePercent >= 70
                        ? 'bg-amber-500'
                        : 'bg-blue-600'
                  }`}
                  style={{ width: quota.unlimited ? '15%' : `${usagePercent}%` }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {quota.unlimited
                  ? `${formatBytes(quota.usedBytes)} usados · Ilimitado`
                  : `${formatBytes(quota.usedBytes)} de ${formatBytes(quota.limitBytes)} (${usagePercent}%)`}
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuotaNeededBytes(0);
                  setQuotaModalOpen(true);
                }}
                className="mt-2 w-full rounded-lg bg-slate-100 py-1.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700"
              >
                Cotizar / asignar más GB
              </button>
            </div>
          )}
        </aside>

        {/* RIGHT EXPLORER CONTENT AREA */}
        <section className="flex flex-col p-4 lg:col-span-9">
          {currentFolder && isFolderOrAncestorPrivate(currentFolder, folders) && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                <strong>Carpeta privada:</strong> únicamente tú (<strong>{username}</strong>) puedes ver y administrar su contenido.
              </span>
            </div>
          )}

          {visibleFolders.length === 0 && visibleFiles.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 py-16 text-center dark:border-slate-800">
              <FolderUp className="mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Esta carpeta está vacía
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Arrastra y suelta aquí cualquier carpeta o archivo desde tu equipo, o usa los botones de la barra superior.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <FolderUp className="h-4 w-4" />
                  <span>Subir carpeta</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateFolder(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 text-xs font-semibold text-amber-700 dark:text-amber-300"
                >
                  <FolderLock className="h-4 w-4" />
                  <span>Nueva carpeta privada</span>
                </button>
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {visibleFolders.map((f) => {
                const priv = isFolderOrAncestorPrivate(f, folders);
                const stats = getFolderTotalBytes(f.id);
                const manageable = canManageFolder(f);
                return (
                  <div
                    key={f.id}
                    onDoubleClick={() => navigateToFolder(f.id)}
                    onClick={() => navigateToFolder(f.id)}
                    className="group relative flex cursor-pointer flex-col items-center rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/60 dark:border-slate-800 dark:bg-[#232323] dark:hover:border-blue-500/60 dark:hover:bg-[#2b2b2b]"
                  >
                    <div className="relative mb-2">
                      {priv ? (
                        <FolderLock className="h-12 w-12 text-amber-500 drop-shadow-sm" />
                      ) : (
                        <Folder className="h-12 w-12 fill-amber-400/90 text-amber-500 drop-shadow-sm" />
                      )}
                    </div>
                    <div className="w-full truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {f.nombre}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                      {stats.filesCount} arch. · {formatBytes(stats.bytes)}
                    </div>
                    {priv && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        <Lock className="h-2.5 w-2.5" /> Privada
                      </span>
                    )}
                    {manageable && (
                      <div
                        className="absolute right-1.5 top-1.5 hidden gap-0.5 rounded-md bg-white/90 p-0.5 shadow group-hover:flex dark:bg-slate-900/90"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditFolder(f)}
                          className="rounded p-1 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
                          title="Editar"
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFolder(f)}
                          className="rounded p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-950/50"
                          title="Eliminar"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {visibleFiles.map((file) => {
                const fileUrl = buildSecureFileUrl(companyId, file.filename, file.folderPrivate);
                const selected = selectedFileKey === `${file.folderId}:${file.filename}`;
                const parentFolder = folderById.get(file.folderId);
                const canDelete = parentFolder ? canManageFolder(parentFolder) : isAdmin;
                return (
                  <div
                    key={`${file.folderId}:${file.filename}`}
                    onClick={() => setSelectedFileKey(`${file.folderId}:${file.filename}`)}
                    className={`group relative flex flex-col items-center rounded-xl border p-3 text-center transition-colors ${
                      selected
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200/80 bg-white hover:border-blue-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#232323] dark:hover:bg-[#2b2b2b]'
                    }`}
                  >
                    <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
                      {getFileIcon(file.originalName || file.filename)}
                    </div>
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full truncate text-xs font-medium text-slate-900 hover:text-blue-600 hover:underline dark:text-white dark:hover:text-blue-400"
                      title={file.originalName || file.filename}
                    >
                      {file.originalName || file.filename}
                    </a>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                      {formatBytes(file.sizeBytes || 0)}
                    </div>
                    <div className="mt-2 flex items-center gap-1">
                      <a
                        href={fileUrl}
                        download={file.originalName || file.filename}
                        className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
                        title="Descargar"
                      >
                        <Download className="h-3 w-3" />
                      </a>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteFile(file.folderId, file.filename);
                          }}
                          className="rounded-md border border-slate-200 px-2 py-1 text-red-500 hover:bg-red-50 dark:border-slate-700 dark:hover:bg-red-950/40"
                          title="Eliminar"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-[#232323]">
                  <tr>
                    <th className="px-3 py-2.5">Nombre</th>
                    <th className="px-3 py-2.5">Tipo / Privacidad</th>
                    <th className="px-3 py-2.5">Subido por</th>
                    <th className="px-3 py-2.5">Fecha</th>
                    <th className="px-3 py-2.5 text-right">Tamaño</th>
                    <th className="px-3 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {visibleFolders.map((f) => {
                    const priv = isFolderOrAncestorPrivate(f, folders);
                    const stats = getFolderTotalBytes(f.id);
                    const manageable = canManageFolder(f);
                    return (
                      <tr
                        key={f.id}
                        onClick={() => navigateToFolder(f.id)}
                        className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-[#2a2a2a]"
                      >
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                          <div className="flex items-center gap-2">
                            {priv ? (
                              <FolderLock className="h-4 w-4 text-amber-500" />
                            ) : (
                              <Folder className="h-4 w-4 fill-amber-400/90 text-amber-500" />
                            )}
                            <span>{f.nombre}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">
                          {priv ? 'Carpeta privada (Solo tú)' : 'Carpeta compartida'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">{f.creado_por || 'Sistema'}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-500">{f.creado_en || '—'}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {formatBytes(stats.bytes)}
                        </td>
                        <td
                          className="px-3 py-2.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {manageable && (
                            <div className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={() => openEditFolder(f)}
                                className="rounded p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteFolder(f)}
                                className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {visibleFiles.map((file) => {
                    const fileUrl = buildSecureFileUrl(companyId, file.filename, file.folderPrivate);
                    const parentFolder = folderById.get(file.folderId);
                    const canDelete = parentFolder ? canManageFolder(parentFolder) : isAdmin;
                    return (
                      <tr
                        key={`${file.folderId}:${file.filename}`}
                        className="hover:bg-slate-50 dark:hover:bg-[#2a2a2a]"
                      >
                        <td className="px-3 py-2.5">
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {getFileIcon(file.originalName || file.filename)}
                            <span className="max-w-[260px] truncate">{file.originalName || file.filename}</span>
                          </a>
                          {file.descripcion && (
                            <div className="text-[11px] text-slate-500">{file.descripcion}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">
                          {file.folderPrivate ? 'Privado' : 'Compartido'}
                          {file.fecha_expiracion ? ` · Exp. ${file.fecha_expiracion}` : ''}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">{file.subido_por}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-500">{file.fecha}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {formatBytes(file.sizeBytes || 0)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex gap-1">
                            <a
                              href={fileUrl}
                              download={file.originalName || file.filename}
                              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteFile(file.folderId, file.filename)}
                                className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* WINDOWS 11 STATUS BAR */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#202020] dark:text-slate-400">
        <span>
          {visibleFolders.length + visibleFiles.length} elemento(s) ({visibleFolders.length} carpetas,{' '}
          {visibleFiles.length} archivos)
        </span>
        {quota && (
          <span>
            {quota.unlimited
              ? `Usado: ${formatBytes(quota.usedBytes)} · Sin límite`
              : `Usado: ${formatBytes(quota.usedBytes)} · Disponible: ${formatBytes(quota.remainingBytes)} de ${formatBytes(quota.limitBytes)}`}
          </span>
        )}
      </footer>

      {/* MODAL: CREATE / EDIT FOLDER */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleSaveFolder(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                {folderPrivate ? (
                  <FolderLock className="h-5 w-5 text-amber-500" />
                ) : (
                  <FolderPlus className="h-5 w-5 text-blue-500" />
                )}
                <span>{editFolderId ? 'Editar carpeta' : folderPrivate ? 'Nueva carpeta privada' : 'Nueva carpeta compartida'}</span>
              </h3>
              <button type="button" onClick={() => setFolderModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Nombre de la carpeta
              </label>
              <input
                type="text"
                required
                autoFocus
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Ej. Contratos 2026"
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Descripción (opcional)
              </label>
              <textarea
                rows={2}
                value={folderDesc}
                onChange={(e) => setFolderDesc(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
              <input
                type="checkbox"
                checked={folderPrivate || currentFolderIsPrivate || !isAdmin}
                disabled={currentFolderIsPrivate || !isAdmin}
                onChange={(e) => setFolderPrivate(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <div>
                <div className="font-semibold text-amber-800 dark:text-amber-300">
                  Carpeta privada (solo visible para mí)
                </div>
                <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
                  Ningún otro usuario podrá ver, abrir ni descargar el contenido de esta carpeta ni sus subcarpetas.
                </p>
              </div>
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: STORAGE QUOTA EXCEEDED / UPSELL QUOTE */}
      {quotaModalOpen && quota && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                  <HardDrive className="h-5 w-5 text-emerald-500" />
                  <span>
                    {quotaNeededBytes > quota.remainingBytes && !quota.unlimited
                      ? 'Espacio insuficiente en tu plan'
                      : 'Ampliar espacio de almacenamiento'}
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Asigna o cotiza gigabytes adicionales con un asesor comercial.
                </p>
              </div>
              <button type="button" onClick={() => setQuotaModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            {quotaNeededBytes > 0 && !quota.unlimited && quotaNeededBytes > quota.remainingBytes && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                El contenido seleccionado pesa <strong>{formatBytes(quotaNeededBytes)}</strong> y solo te quedan{' '}
                <strong>{formatBytes(quota.remainingBytes)}</strong> disponibles.
              </div>
            )}

            <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-1 flex justify-between text-xs font-medium">
                <span>Uso actual</span>
                <span className="font-mono">
                  {quota.unlimited
                    ? `${formatBytes(quota.usedBytes)} / Ilimitado`
                    : `${formatBytes(quota.usedBytes)} / ${formatBytes(quota.limitBytes)}`}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full ${
                    usagePercent >= 90 ? 'bg-red-500' : usagePercent >= 70 ? 'bg-amber-500' : 'bg-blue-600'
                  }`}
                  style={{ width: quota.unlimited ? '10%' : `${usagePercent}%` }}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Gigabytes adicionales a cotizar
                </label>
                <span className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                  ${quota.pricing.pricePerGbMxn.toFixed(2)} MXN / GB
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={200}
                  value={requestGb}
                  onChange={(e) => setRequestGb(Number(e.target.value))}
                  className="flex-1 accent-emerald-600"
                />
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={requestGb}
                  onChange={(e) => setRequestGb(Math.max(1, Number(e.target.value || 1)))}
                  className="h-10 w-20 rounded-lg border border-slate-300 bg-white px-2 text-center font-mono text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
                />
                <span className="text-xs font-bold">GB</span>
              </div>

              <div className="flex items-center justify-between border-t border-emerald-500/20 pt-3">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Costo estimado total
                </span>
                <span className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400">
                  ${estimatedCost.toFixed(2)} MXN
                </span>
              </div>

              <textarea
                rows={2}
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
                placeholder="Nota opcional para el asesor (ej. necesito activar hoy mismo)..."
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submittingQuotaReq}
                  onClick={() => void submitQuotaRequest()}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Mail className="h-4 w-4" />
                  <span>{submittingQuotaReq ? 'Enviando...' : 'Solicitar cotización'}</span>
                </button>
                {advisorPhoneClean && (
                  <a
                    href={`https://wa.me/${advisorPhoneClean}?text=${encodeURIComponent(quoteSummaryText)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-green-600 px-4 text-xs font-semibold text-white hover:bg-green-700"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(quoteSummaryText);
                    notify('Copiado', 'Se copió el mensaje de cotización para tu asesor.');
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-semibold dark:border-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-500">
                Asesor: <strong>{quota.pricing.advisorName}</strong> · {quota.pricing.advisorPhone} ·{' '}
                {quota.pricing.advisorEmail}
              </div>
            </div>

            {isAdmin && (
              <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleAssignGbAdmin(requestGb)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>Asignar +{requestGb} GB ahora (Admin)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfigOpen((v) => !v)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-700"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    <span>Configurar precio / asesor</span>
                  </button>
                </div>

                {configOpen && (
                  <form
                    onSubmit={(e) => void saveQuotaConfig(e)}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <input
                      type="number"
                      step="0.01"
                      value={cfgPrice}
                      onChange={(e) => setCfgPrice(e.target.value)}
                      placeholder="Precio por GB (MXN)"
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      value={cfgAdvisorName}
                      onChange={(e) => setCfgAdvisorName(e.target.value)}
                      placeholder="Nombre del asesor"
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      value={cfgAdvisorPhone}
                      onChange={(e) => setCfgAdvisorPhone(e.target.value)}
                      placeholder="WhatsApp / Teléfono"
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="email"
                      value={cfgAdvisorEmail}
                      onChange={(e) => setCfgAdvisorEmail(e.target.value)}
                      placeholder="Correo del asesor"
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      className="h-9 rounded-lg bg-slate-800 text-xs font-semibold text-white sm:col-span-2 dark:bg-blue-600"
                    >
                      Guardar tarifas y asesor
                    </button>
                  </form>
                )}

                {quota.requests && quota.requests.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase text-slate-400">
                      Solicitudes recientes
                    </div>
                    {quota.requests.slice(0, 5).map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <div>
                          <span className="font-semibold">{r.usuario}</span> · +{r.gbSolicitados} GB (
                          ${r.costoEstimadoMxn.toFixed(2)} MXN)
                          <div className="text-[10px] text-slate-500">
                            {r.fecha_hora} · {r.estado}
                          </div>
                        </div>
                        {r.estado === 'Pendiente' && (
                          <button
                            type="button"
                            onClick={() => void handleAssignGbAdmin(r.gbSolicitados, r.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            Aprobar +{r.gbSolicitados} GB
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
