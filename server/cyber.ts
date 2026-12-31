import crypto from 'crypto';
import type {
  CyberConfig,
  CyberSessionRecord,
  CyberStatePayload,
  CyberStation,
} from './types';
import { getCompanyFile, loadJson, saveJson } from './storage';

export const CYBER_CONFIG_FILE = 'cyber/config.json';
export const CYBER_STATIONS_FILE = 'cyber/stations.json';
export const CYBER_SESSIONS_FILE = 'cyber/sessions.json';

export function defaultCyberConfig(fallbackServerUrl = ''): CyberConfig {
  return {
    servidorNombre: 'Servidor Principal Cyber',
    servidorUrl: fallbackServerUrl,
    tarifaHora: 15,
    tarifaMinuto: 0.25,
    cargoMinimo: 5,
    minutosMinimos: 15,
    redondeoMultiplo: 1,
    mensajeBloqueo:
      'Equipo bloqueado. Solicita tiempo en mostrador para continuar.',
    paquetes: [
      { id: 'pkg_15', nombre: '15 min', minutos: 15, precio: 5 },
      { id: 'pkg_30', nombre: '30 min', minutos: 30, precio: 8 },
      { id: 'pkg_60', nombre: '1 hora', minutos: 60, precio: 15 },
      { id: 'pkg_120', nombre: '2 horas', minutos: 120, precio: 28 },
      { id: 'pkg_180', nombre: '3 horas', minutos: 180, precio: 40 },
      { id: 'pkg_300', nombre: '5 horas', minutos: 300, precio: 65 },
    ],
  };
}

export function loadCyberConfig(companyId: string, fallbackServerUrl = ''): CyberConfig {
  const base = defaultCyberConfig(fallbackServerUrl);
  const raw = loadJson<Partial<CyberConfig>>(getCompanyFile(companyId, CYBER_CONFIG_FILE), {});
  return {
    ...base,
    ...raw,
    paquetes: Array.isArray(raw.paquetes) && raw.paquetes.length > 0 ? raw.paquetes : base.paquetes,
  };
}

export function saveCyberConfig(companyId: string, config: CyberConfig): void {
  saveJson(getCompanyFile(companyId, CYBER_CONFIG_FILE), config);
}

export function loadCyberStations(companyId: string): CyberStation[] {
  const list = loadJson<CyberStation[]>(getCompanyFile(companyId, CYBER_STATIONS_FILE), []);
  return Array.isArray(list) ? list : [];
}

export function saveCyberStations(companyId: string, stations: CyberStation[]): void {
  saveJson(getCompanyFile(companyId, CYBER_STATIONS_FILE), stations);
}

export function loadCyberSessions(companyId: string): CyberSessionRecord[] {
  const list = loadJson<CyberSessionRecord[]>(getCompanyFile(companyId, CYBER_SESSIONS_FILE), []);
  return Array.isArray(list) ? list : [];
}

export function saveCyberSessions(companyId: string, sessions: CyberSessionRecord[]): void {
  const capped = sessions.slice(-2000);
  saveJson(getCompanyFile(companyId, CYBER_SESSIONS_FILE), capped);
}

export function generateStationToken(): string {
  return `cyb_${crypto.randomBytes(16).toString('hex')}`;
}

export function hashOfflineAdminCredential(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(12).toString('hex');
  const hash = crypto
    .createHash('sha256')
    .update(`${salt}:${password.trim()}`)
    .digest('hex');
  return { salt, hash };
}

export function computeStationPrice(
  station: CyberStation,
  config: CyberConfig,
  minutes: number
): number {
  const safeMin = Math.max(0, minutes);
  const rateHour =
    typeof station.tarifaHoraCustom === 'number' && station.tarifaHoraCustom > 0
      ? station.tarifaHoraCustom
      : config.tarifaHora || 15;
  const rateMinute =
    typeof station.tarifaHoraCustom === 'number' && station.tarifaHoraCustom > 0
      ? station.tarifaHoraCustom / 60
      : config.tarifaMinuto > 0
        ? config.tarifaMinuto
        : rateHour / 60;

  let raw = safeMin * rateMinute;
  if (safeMin > 0 && raw < (config.cargoMinimo || 0)) {
    raw = config.cargoMinimo || 0;
  }
  const step = Math.max(0.5, Number(config.redondeoMultiplo || 1));
  if (step > 0 && raw > 0) {
    raw = Math.ceil(raw / step) * step;
  }
  return Number(raw.toFixed(2));
}

export function syncExpiredStations(stations: CyberStation[], nowTs = Date.now()): boolean {
  let changed = false;
  for (const s of stations) {
    if (s.estado === 'en_uso' && s.modo === 'fijo' && s.finTs && nowTs >= s.finTs) {
      s.estado = 'agotada';
      changed = true;
    }
  }
  return changed;
}

export function getStationRemainingSeconds(station: CyberStation, nowTs = Date.now()): number {
  if (station.estado === 'pausada') {
    return Math.max(0, Math.round(station.segundosRestantesAlPausar || 0));
  }
  if (station.modo === 'fijo' && station.finTs) {
    return Math.max(0, Math.round((station.finTs - nowTs) / 1000));
  }
  return 0;
}

export function getStationElapsedSeconds(station: CyberStation, nowTs = Date.now()): number {
  if (!station.inicioTs) return 0;
  const paused = Math.max(0, station.segundosPausados || 0);
  if (station.estado === 'pausada' && station.pausadoTs) {
    return Math.max(0, Math.round((station.pausadoTs - station.inicioTs) / 1000) - paused);
  }
  return Math.max(0, Math.round((nowTs - station.inicioTs) / 1000) - paused);
}

export function buildPublicCyberState(
  companyId: string,
  fallbackServerUrl = ''
): CyberStatePayload {
  const cfg = loadCyberConfig(companyId, fallbackServerUrl);
  const stations = loadCyberStations(companyId);
  if (syncExpiredStations(stations)) {
    saveCyberStations(companyId, stations);
  }
  const sessions = loadCyberSessions(companyId);
  const { offlineAdmin, ...rest } = cfg;
  return {
    config: {
      ...rest,
      offlineAdminConfigured: Boolean(offlineAdmin?.hash && offlineAdmin?.salt),
      offlineAdminUsuario: offlineAdmin?.usuario || '',
      offlineAdminUpdatedAt: offlineAdmin?.updatedAt || '',
    },
    stations,
    sessions,
    serverTimeTs: Date.now(),
  };
}

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapePsSingle(value: string): string {
  return String(value || '').replace(/'/g, "''");
}

export function generateWindowsBlockerBat(opts: {
  companyId: string;
  companyName: string;
  station: CyberStation;
  config: CyberConfig;
  serverUrl: string;
}): string {
  const safeUrl = (opts.serverUrl || opts.config.servidorUrl || 'http://127.0.0.1:3000').replace(
    /\/+$/,
    ''
  );
  const stationFile = opts.station.nombre.replace(/[^a-zA-Z0-9_-]/g, '_');
  const psScript = buildWindowsPowerShellScript({
    companyId: opts.companyId,
    companyName: opts.companyName,
    station: opts.station,
    config: opts.config,
    serverUrl: safeUrl,
  });
  const psBase64 = Buffer.from(psScript, 'utf8').toString('base64');

  return [
    '@echo off',
    `title CISTek Cyber Bloqueador - ${stationFile}`,
    'color 0B',
    'echo ======================================================',
    `echo   CISTek Cyber Bloqueador - ${opts.station.nombre}`,
    `echo   Empresa: ${opts.companyName}`,
    `echo   Servidor: ${safeUrl}`,
    'echo ======================================================',
    'set "DIR=%PROGRAMDATA%\\CISTekCyber"',
    'if not exist "%DIR%" mkdir "%DIR%"',
    `set "PSFILE=%DIR%\\bloqueador_${stationFile}.ps1"`,
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "[IO.File]::WriteAllBytes('%PSFILE%', [Convert]::FromBase64String('${psBase64}'))"`,
    'echo Iniciando pantalla bloqueadora...',
    'start "" powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%PSFILE%"',
    'exit /b 0',
    '',
  ].join('\r\n');
}

function buildWindowsPowerShellScript(opts: {
  companyId: string;
  companyName: string;
  station: CyberStation;
  config: CyberConfig;
  serverUrl: string;
}): string {
  const safeMsg = escapePsSingle(opts.config.mensajeBloqueo || 'Equipo bloqueado.');
  const safeName = escapePsSingle(opts.station.nombre);
  const safeCompany = escapePsSingle(opts.companyName);
  const safeUrl = escapePsSingle(opts.serverUrl);
  const safeToken = escapePsSingle(opts.station.token);
  const safeCompId = escapePsSingle(opts.companyId);
  const safeAdminUser = escapePsSingle(opts.config.offlineAdmin?.usuario || '');
  const safeAdminSalt = escapePsSingle(opts.config.offlineAdmin?.salt || '');
  const safeAdminHash = escapePsSingle(opts.config.offlineAdmin?.hash || '');

  return `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Security

$ServerUrl = '${safeUrl}'
$CompanyId = '${safeCompId}'
$StationToken = '${safeToken}'
$StationName = '${safeName}'
$CompanyName = '${safeCompany}'
$DefaultMsg = '${safeMsg}'
$CacheDir = Join-Path $env:PROGRAMDATA 'CISTekCyber'
New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null
$StatePath = Join-Path $CacheDir ("state_" + ($StationName -replace '[^a-zA-Z0-9_-]','_') + ".json")

$OfflineAdminUser = '${safeAdminUser}'
$OfflineAdminSalt = '${safeAdminSalt}'
$OfflineAdminHash = '${safeAdminHash}'

$script:State = @{
  estado = 'disponible'
  modo = 'ninguno'
  remainingSec = 0
  cliente = ''
  mensaje = $DefaultMsg
  online = $false
  lastSync = ''
  offlineUser = $OfflineAdminUser
  offlineSalt = $OfflineAdminSalt
  offlineHash = $OfflineAdminHash
  localUnlockUntil = 0
  localFreeMode = $false
}

if (Test-Path $StatePath) {
  try {
    $saved = Get-Content $StatePath -Raw | ConvertFrom-Json
    foreach ($p in $saved.PSObject.Properties) {
      $script:State[$p.Name] = $p.Value
    }
  } catch {}
}

function Save-Cache {
  try {
    $script:State | ConvertTo-Json -Depth 4 | Set-Content -Path $StatePath -Encoding UTF8
  } catch {}
}

function Test-Sha256($Salt, $Pass, $ExpectedHash) {
  if ([string]::IsNullOrWhiteSpace($ExpectedHash)) { return $false }
  $bytes = [Text.Encoding]::UTF8.GetBytes("\${Salt}:$($Pass.Trim())")
  $sha = [Security.Cryptography.SHA256]::Create()
  $hex = ($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') }) -join ''
  return ($hex -eq $ExpectedHash.ToLower())
}

function Sync-Server {
  try {
    $body = @{
      companyId = $CompanyId
      token = $StationToken
      agentVersion = 'win-ps-3.16.0'
    } | ConvertTo-Json
    $resp = Invoke-RestMethod -Uri "$ServerUrl/api/cyber/agent/heartbeat" -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 5
    $script:State.online = $true
    $script:State.lastSync = (Get-Date -Format 'HH:mm:ss')
    $script:State.estado = $resp.estado
    $script:State.modo = $resp.modo
    $script:State.remainingSec = [int]$resp.remainingSec
    $script:State.cliente = [string]$resp.cliente
    if ($resp.mensajeBloqueo) { $script:State.mensaje = [string]$resp.mensajeBloqueo }
    if ($resp.offlineAdminHash) {
      $script:State.offlineUser = [string]$resp.offlineAdminUsuario
      $script:State.offlineSalt = [string]$resp.offlineAdminSalt
      $script:State.offlineHash = [string]$resp.offlineAdminHash
    }
    if ($resp.estado -eq 'en_uso' -or $resp.estado -eq 'libre' -or $resp.estado -eq 'admin_libre') {
      $script:State.localFreeMode = $false
      $script:State.localUnlockUntil = 0
    }
    Save-Cache
  } catch {
    $script:State.online = $false
  }
}

$Form = New-Object System.Windows.Forms.Form
$Form.Text = "CISTek Cyber - $StationName"
$Form.FormBorderStyle = 'None'
$Form.WindowState = 'Maximized'
$Form.TopMost = $true
$Form.BackColor = [System.Drawing.Color]::FromArgb(10, 15, 28)
$Form.ForeColor = [System.Drawing.Color]::White
$Form.KeyPreview = $true
$Form.Add_FormClosing({
  param($s, $e)
  if ($script:AllowClose -ne $true) { $e.Cancel = $true }
})

$Title = New-Object System.Windows.Forms.Label
$Title.Text = "$CompanyName  —  $StationName"
$Title.Font = New-Object System.Drawing.Font('Segoe UI', 28, [System.Drawing.FontStyle]::Bold)
$Title.ForeColor = [System.Drawing.Color]::FromArgb(96, 165, 250)
$Title.AutoSize = $true
$Title.Location = New-Object System.Drawing.Point(80, 90)
$Form.Controls.Add($Title)

$MsgLabel = New-Object System.Windows.Forms.Label
$MsgLabel.Text = $DefaultMsg
$MsgLabel.Font = New-Object System.Drawing.Font('Segoe UI', 16)
$MsgLabel.Size = New-Object System.Drawing.Size(900, 70)
$MsgLabel.Location = New-Object System.Drawing.Point(80, 160)
$Form.Controls.Add($MsgLabel)

$NetLabel = New-Object System.Windows.Forms.Label
$NetLabel.Text = "Conectando con servidor: $ServerUrl"
$NetLabel.Font = New-Object System.Drawing.Font('Consolas', 11)
$NetLabel.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
$NetLabel.AutoSize = $true
$NetLabel.Location = New-Object System.Drawing.Point(80, 235)
$Form.Controls.Add($NetLabel)

$Panel = New-Object System.Windows.Forms.Panel
$Panel.Size = New-Object System.Drawing.Size(420, 270)
$Panel.Location = New-Object System.Drawing.Point(80, 290)
$Panel.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$Form.Controls.Add($Panel)

$LblAdmin = New-Object System.Windows.Forms.Label
$LblAdmin.Text = "Desbloqueo Administrador (Online / Offline)"
$LblAdmin.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
$LblAdmin.ForeColor = [System.Drawing.Color]::FromArgb(251, 191, 36)
$LblAdmin.AutoSize = $true
$LblAdmin.Location = New-Object System.Drawing.Point(20, 16)
$Panel.Controls.Add($LblAdmin)

$TxtUser = New-Object System.Windows.Forms.TextBox
$TxtUser.Location = New-Object System.Drawing.Point(20, 50)
$TxtUser.Size = New-Object System.Drawing.Size(380, 28)
$TxtUser.Text = $OfflineAdminUser
$Panel.Controls.Add($TxtUser)

$TxtPass = New-Object System.Windows.Forms.TextBox
$TxtPass.Location = New-Object System.Drawing.Point(20, 90)
$TxtPass.Size = New-Object System.Drawing.Size(380, 28)
$TxtPass.UseSystemPasswordChar = $true
$Panel.Controls.Add($TxtPass)

$NumMin = New-Object System.Windows.Forms.NumericUpDown
$NumMin.Location = New-Object System.Drawing.Point(20, 130)
$NumMin.Size = New-Object System.Drawing.Size(120, 28)
$NumMin.Minimum = 5
$NumMin.Maximum = 720
$NumMin.Value = 60
$Panel.Controls.Add($NumMin)

$LblMin = New-Object System.Windows.Forms.Label
$LblMin.Text = "minutos manuales (0 = uso libre con botón)"
$LblMin.ForeColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
$LblMin.AutoSize = $true
$LblMin.Location = New-Object System.Drawing.Point(150, 134)
$Panel.Controls.Add($LblMin)

$StatusAdmin = New-Object System.Windows.Forms.Label
$StatusAdmin.Text = ""
$StatusAdmin.ForeColor = [System.Drawing.Color]::FromArgb(248, 113, 113)
$StatusAdmin.Size = New-Object System.Drawing.Size(380, 32)
$StatusAdmin.Location = New-Object System.Drawing.Point(20, 225)
$Panel.Controls.Add($StatusAdmin)

function Invoke-Unlock($Mode, $Minutes) {
  $u = $TxtUser.Text.Trim()
  $p = $TxtPass.Text.Trim()
  if (-not $u -or -not $p) {
    $StatusAdmin.Text = "Ingresa usuario y contraseña de admin."
    return
  }
  $ok = $false
  try {
    $body = @{
      companyId = $CompanyId
      token = $StationToken
      adminIdentifier = $u
      adminPassword = $p
      mode = $Mode
      minutes = $Minutes
    } | ConvertTo-Json
    $res = Invoke-RestMethod -Uri "$ServerUrl/api/cyber/agent/unlock" -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 5
    if ($res.ok) { $ok = $true }
  } catch {
    # Fallback offline verification using last synced SHA-256 hash
    $userMatches = (-not $script:State.offlineUser) -or ($u.ToLower() -eq $script:State.offlineUser.ToLower())
    if ($userMatches -and (Test-Sha256 $script:State.offlineSalt $p $script:State.offlineHash)) {
      $ok = $true
    }
  }
  if (-not $ok) {
    $StatusAdmin.Text = "Credenciales de administrador inválidas."
    return
  }
  $TxtPass.Text = ""
  $StatusAdmin.Text = ""
  if ($Mode -eq 'libre') {
    $script:State.localFreeMode = $true
    $script:State.estado = 'admin_libre'
  } else {
    $script:State.localFreeMode = $false
    $script:State.remainingSec = ([int]$Minutes) * 60
    $script:State.localUnlockUntil = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + ([int]$Minutes * 60)
    $script:State.estado = 'en_uso'
    $script:State.modo = 'fijo'
  }
  Save-Cache
  $Form.Hide()
}

$BtnTime = New-Object System.Windows.Forms.Button
$BtnTime.Text = "Desbloquear con Tiempo"
$BtnTime.Location = New-Object System.Drawing.Point(20, 172)
$BtnTime.Size = New-Object System.Drawing.Size(185, 40)
$BtnTime.BackColor = [System.Drawing.Color]::FromArgb(37, 99, 235)
$BtnTime.ForeColor = [System.Drawing.Color]::White
$BtnTime.FlatStyle = 'Flat'
$BtnTime.Add_Click({ Invoke-Unlock 'fijo' ([int]$NumMin.Value) })
$Panel.Controls.Add($BtnTime)

$BtnFree = New-Object System.Windows.Forms.Button
$BtnFree.Text = "Abrir Sin Tiempo (Libre)"
$BtnFree.Location = New-Object System.Drawing.Point(215, 172)
$BtnFree.Size = New-Object System.Drawing.Size(185, 40)
$BtnFree.BackColor = [System.Drawing.Color]::FromArgb(16, 185, 129)
$BtnFree.ForeColor = [System.Drawing.Color]::White
$BtnFree.FlatStyle = 'Flat'
$BtnFree.Add_Click({ Invoke-Unlock 'libre' 0 })
$Panel.Controls.Add($BtnFree)

# Floating small countdown widget when unlocked
$Hud = New-Object System.Windows.Forms.Form
$Hud.Size = New-Object System.Drawing.Size(210, 68)
$Hud.StartPosition = 'Manual'
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$Hud.Location = New-Object System.Drawing.Point(($screen.Right - 225), 18)
$Hud.FormBorderStyle = 'None'
$Hud.TopMost = $true
$Hud.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$Hud.ForeColor = [System.Drawing.Color]::White
$Hud.Opacity = 0.92
$HudTime = New-Object System.Windows.Forms.Label
$HudTime.Text = "00:00:00"
$HudTime.Font = New-Object System.Drawing.Font('Consolas', 20, [System.Drawing.FontStyle]::Bold)
$HudTime.ForeColor = [System.Drawing.Color]::FromArgb(52, 211, 153)
$HudTime.AutoSize = $true
$HudTime.Location = New-Object System.Drawing.Point(14, 12)
$Hud.Controls.Add($HudTime)
$HudSub = New-Object System.Windows.Forms.Label
$HudSub.Text = "$StationName"
$HudSub.Font = New-Object System.Drawing.Font('Segoe UI', 8)
$HudSub.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
$HudSub.AutoSize = $true
$HudSub.Location = New-Object System.Drawing.Point(16, 46)
$Hud.Controls.Add($HudSub)

$TickCount = 0
$Timer = New-Object System.Windows.Forms.Timer
$Timer.Interval = 1000
$Timer.Add_Tick({
  $TickCount++
  if ($TickCount % 8 -eq 0) { Sync-Server }
  $nowSec = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $isUnlocked = $false
  if ($script:State.localFreeMode -or $script:State.estado -eq 'libre' -or $script:State.estado -eq 'admin_libre') {
    $isUnlocked = $true
    $HudTime.Text = "LIBRE"
    $HudTime.ForeColor = [System.Drawing.Color]::FromArgb(96, 165, 250)
  } elseif ($script:State.localUnlockUntil -gt $nowSec) {
    $isUnlocked = $true
    $rem = [int]($script:State.localUnlockUntil - $nowSec)
    $HudTime.Text = [TimeSpan]::FromSeconds($rem).ToString('hh\\:mm\\:ss')
    $HudTime.ForeColor = if ($rem -lt 300) { [System.Drawing.Color]::FromArgb(248, 113, 113) } else { [System.Drawing.Color]::FromArgb(52, 211, 153) }
  } elseif ($script:State.estado -eq 'en_uso' -and $script:State.remainingSec -gt 0) {
    $script:State.remainingSec = [int]$script:State.remainingSec - 1
    $isUnlocked = $true
    $rem = [int]$script:State.remainingSec
    $HudTime.Text = [TimeSpan]::FromSeconds($rem).ToString('hh\\:mm\\:ss')
    $HudTime.ForeColor = if ($rem -lt 300) { [System.Drawing.Color]::FromArgb(248, 113, 113) } else { [System.Drawing.Color]::FromArgb(52, 211, 153) }
    if ($script:State.remainingSec -le 0) { $script:State.estado = 'agotada'; Save-Cache }
  }

  $MsgLabel.Text = [string]$script:State.mensaje
  $connText = if ($script:State.online) { "EN LÍNEA · Última sync: $($script:State.lastSync)" } else { "SIN INTERNET · Usando última carga guardada" }
  $NetLabel.Text = "$connText · Servidor: $ServerUrl"

  if ($isUnlocked) {
    if ($Form.Visible) { $Form.Hide() }
    if (-not $Hud.Visible) { $Hud.Show() }
  } else {
    if ($Hud.Visible) { $Hud.Hide() }
    if (-not $Form.Visible) { $Form.Show(); $Form.BringToFront() }
  }
})

Sync-Server
$Timer.Start()
[System.Windows.Forms.Application]::Run($Form)
`.trimStart();
}

export function generateStandaloneHtmlBlocker(opts: {
  companyId: string;
  companyName: string;
  station: CyberStation;
  config: CyberConfig;
  serverUrl: string;
}): string {
  const safeUrl = (opts.serverUrl || opts.config.servidorUrl || 'http://127.0.0.1:3000').replace(
    /\/+$/,
    ''
  );
  const bootstrapJson = JSON.stringify({
    companyId: opts.companyId,
    companyName: opts.companyName,
    stationId: opts.station.id,
    stationName: opts.station.nombre,
    stationToken: opts.station.token,
    serverUrl: safeUrl,
    mensajeBloqueo: opts.config.mensajeBloqueo,
    offlineAdminUsuario: opts.config.offlineAdmin?.usuario || '',
    offlineAdminSalt: opts.config.offlineAdmin?.salt || '',
    offlineAdminHash: opts.config.offlineAdmin?.hash || '',
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CISTek Cyber Bloqueador — ${escapeHtmlAttr(opts.station.nombre)}</title>
  <style>
    *{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
    body{margin:0;min-height:100vh;background:#0a0f1c;color:#f8fafc;display:flex;align-items:center;justify-content:center;padding:24px}
    .card{width:100%;max-width:520px;background:#111827;border:1px solid #1f2937;border-radius:20px;padding:28px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
    .badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;font-size:12px;font-weight:700;margin-bottom:12px}
    .online{background:rgba(16,185,129,.15);color:#34d399;border:1px solid rgba(16,185,129,.35)}
    .offline{background:rgba(245,158,11,.15);color:#fbbf24;border:1px solid rgba(245,158,11,.35)}
    h1{margin:0 0 6px;font-size:26px;color:#60a5fa}
    .sub{margin:0 0 18px;font-size:14px;color:#94a3b8}
    .timer{font-family:ui-monospace,Consolas,monospace;font-size:52px;font-weight:800;letter-spacing:2px;text-align:center;padding:20px;border-radius:16px;background:#0b1220;border:1px solid #1e293b;margin-bottom:16px}
    .locked{color:#f87171}.active{color:#34d399}.free{color:#60a5fa}.warn{color:#fbbf24}
    .panel{background:#0f172a;border:1px solid #1e293b;border-radius:14px;padding:16px;margin-top:16px}
    .panel h3{margin:0 0 10px;font-size:13px;color:#fbbf24;text-transform:uppercase;letter-spacing:.5px}
    input,button{width:100%;min-height:42px;border-radius:10px;font-size:14px;padding:0 12px}
    input{background:#020617;border:1px solid #334155;color:#f8fafc;margin-bottom:8px}
    .row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    button{border:none;font-weight:700;cursor:pointer;color:#fff}
    .btn-blue{background:#2563eb}.btn-green{background:#059669}.btn-slate{background:#334155;margin-top:8px}
    .err{color:#f87171;font-size:12px;margin-top:8px;min-height:16px}
    .meta{font-size:11px;color:#64748b;margin-top:14px;text-align:center}
  </style>
</head>
<body>
  <div class="card">
    <div id="netBadge" class="badge offline">Sincronizando...</div>
    <h1 id="stationTitle">${escapeHtmlAttr(opts.station.nombre)}</h1>
    <p id="msgText" class="sub">${escapeHtmlAttr(opts.config.mensajeBloqueo)}</p>
    <div id="timerBox" class="timer locked">BLOQUEADA</div>
    <button id="fsBtn" class="btn-slate" type="button">Pantalla Completa (Kiosco)</button>
    <div class="panel">
      <h3>Desbloqueo Admin (Online / Offline)</h3>
      <input id="admUser" type="text" placeholder="Usuario o correo admin" />
      <input id="admPass" type="password" placeholder="Contraseña admin" />
      <input id="admMin" type="number" min="5" max="720" value="60" placeholder="Minutos manuales" />
      <div class="row">
        <button id="btnUnlockTime" class="btn-blue" type="button">Dar Tiempo Manual</button>
        <button id="btnUnlockFree" class="btn-green" type="button">Abrir Sin Tiempo</button>
      </div>
      <div id="errBox" class="err"></div>
    </div>
    <div id="metaBox" class="meta"></div>
  </div>
  <script>
    const BOOT = ${bootstrapJson};
    const KEY = 'cistek_cyber_cache_' + BOOT.stationToken;
    let state = Object.assign({
      estado: 'disponible',
      modo: 'ninguno',
      remainingSec: 0,
      cliente: '',
      mensaje: BOOT.mensajeBloqueo,
      online: false,
      lastSync: '',
      offlineAdminUsuario: BOOT.offlineAdminUsuario,
      offlineAdminSalt: BOOT.offlineAdminSalt,
      offlineAdminHash: BOOT.offlineAdminHash,
      localFreeMode: false,
      localUnlockUntil: 0
    }, JSON.parse(localStorage.getItem(KEY) || '{}'));
    document.getElementById('admUser').value = state.offlineAdminUsuario || '';
    function save(){ localStorage.setItem(KEY, JSON.stringify(state)); }
    function fmt(sec){
      const s = Math.max(0, Math.floor(sec));
      const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), r = s%60;
      return [h,m,r].map(v => String(v).padStart(2,'0')).join(':');
    }
    function sha256Fallback(str){
      const utf8 = unescape(encodeURIComponent(str));
      const words = [];
      for (let i = 0; i < utf8.length; i++) {
        words[i >> 2] |= utf8.charCodeAt(i) << (24 - (i % 4) * 8);
      }
      const bitLen = utf8.length * 8;
      words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
      words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;
      const K = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
      ];
      let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
      const rrot = (n, x) => (x >>> n) | (x << (32 - n));
      const w = new Array(64);
      for (let i = 0; i < words.length; i += 16) {
        for (let t = 0; t < 16; t++) w[t] = words[i + t] | 0;
        for (let t = 16; t < 64; t++) {
          const s0 = rrot(7, w[t-15]) ^ rrot(18, w[t-15]) ^ (w[t-15] >>> 3);
          const s1 = rrot(17, w[t-2]) ^ rrot(19, w[t-2]) ^ (w[t-2] >>> 10);
          w[t] = (w[t-16] + s0 + w[t-7] + s1) | 0;
        }
        let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
        for (let t = 0; t < 64; t++) {
          const S1 = rrot(6, e) ^ rrot(11, e) ^ rrot(25, e);
          const ch = (e & f) ^ (~e & g);
          const t1 = (h + S1 + ch + K[t] + w[t]) | 0;
          const S0 = rrot(2, a) ^ rrot(13, a) ^ rrot(22, a);
          const maj = (a & b) ^ (a & c) ^ (b & c);
          const t2 = (S0 + maj) | 0;
          h=g; g=f; f=e; e=(d + t1) | 0; d=c; c=b; b=a; a=(t1 + t2) | 0;
        }
        h0=(h0+a)|0; h1=(h1+b)|0; h2=(h2+c)|0; h3=(h3+d)|0;
        h4=(h4+e)|0; h5=(h5+f)|0; h6=(h6+g)|0; h7=(h7+h)|0;
      }
      return [h0,h1,h2,h3,h4,h5,h6,h7].map(x => (x >>> 0).toString(16).padStart(8,'0')).join('');
    }
    async function sha256Hex(str){
      if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function') {
        const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
      }
      return sha256Fallback(str);
    }
    async function heartbeat(){
      try {
        const res = await fetch(BOOT.serverUrl + '/api/cyber/agent/heartbeat', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ companyId: BOOT.companyId, token: BOOT.stationToken, agentVersion: 'html-offline-3.16.0' })
        });
        if (!res.ok) throw new Error('HTTP');
        const data = await res.json();
        state.online = true;
        state.lastSync = new Date().toLocaleTimeString('es-MX');
        state.estado = data.estado;
        state.modo = data.modo;
        state.remainingSec = Number(data.remainingSec || 0);
        state.cliente = data.cliente || '';
        if (data.mensajeBloqueo) state.mensaje = data.mensajeBloqueo;
        if (data.offlineAdminHash) {
          state.offlineAdminUsuario = data.offlineAdminUsuario || '';
          state.offlineAdminSalt = data.offlineAdminSalt || '';
          state.offlineAdminHash = data.offlineAdminHash || '';
        }
        if (['en_uso','libre','admin_libre'].includes(data.estado)) {
          state.localFreeMode = false; state.localUnlockUntil = 0;
        }
        save();
      } catch {
        state.online = false;
      }
      render();
    }
    function render(){
      const badge = document.getElementById('netBadge');
      badge.className = 'badge ' + (state.online ? 'online' : 'offline');
      badge.textContent = state.online ? 'EN LÍNEA · Sync ' + state.lastSync : 'SIN INTERNET · Última carga guardada';
      document.getElementById('msgText').textContent = state.mensaje || BOOT.mensajeBloqueo;
      const box = document.getElementById('timerBox');
      const nowSec = Math.floor(Date.now()/1000);
      if (state.localFreeMode || state.estado === 'libre' || state.estado === 'admin_libre') {
        box.className = 'timer free'; box.textContent = 'USO LIBRE';
      } else if (state.localUnlockUntil > nowSec) {
        const rem = state.localUnlockUntil - nowSec;
        box.className = 'timer ' + (rem < 300 ? 'warn' : 'active'); box.textContent = fmt(rem);
      } else if (state.estado === 'en_uso' && state.remainingSec > 0) {
        box.className = 'timer ' + (state.remainingSec < 300 ? 'warn' : 'active'); box.textContent = fmt(state.remainingSec);
      } else {
        box.className = 'timer locked'; box.textContent = 'BLOQUEADA';
      }
      document.getElementById('metaBox').textContent = BOOT.companyName + ' · Servidor: ' + BOOT.serverUrl;
    }
    async function unlock(mode){
      const u = document.getElementById('admUser').value.trim();
      const p = document.getElementById('admPass').value.trim();
      const mins = Math.max(5, Number(document.getElementById('admMin').value || 60));
      const err = document.getElementById('errBox');
      err.textContent = '';
      if (!u || !p) { err.textContent = 'Ingresa usuario y contraseña de admin.'; return; }
      let ok = false;
      let serverResponded = false;
      try {
        const res = await fetch(BOOT.serverUrl + '/api/cyber/agent/unlock', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ companyId: BOOT.companyId, token: BOOT.stationToken, adminIdentifier: u, adminPassword: p, mode, minutes: mode === 'libre' ? 0 : mins })
        });
        serverResponded = true;
        if (res.ok) ok = true;
      } catch {
        serverResponded = false;
      }
      if (!ok && !serverResponded) {
        const userOk = !state.offlineAdminUsuario || u.toLowerCase() === state.offlineAdminUsuario.toLowerCase();
        if (userOk && state.offlineAdminHash && state.offlineAdminSalt) {
          const hex = await sha256Hex(state.offlineAdminSalt + ':' + p);
          if (hex === state.offlineAdminHash.toLowerCase()) ok = true;
        }
      }
      if (!ok) { err.textContent = 'Credenciales inválidas (o sin respaldo admin offline configurado).'; return; }
      document.getElementById('admPass').value = '';
      if (mode === 'libre') { state.localFreeMode = true; state.estado = 'admin_libre'; }
      else { state.localFreeMode = false; state.localUnlockUntil = Math.floor(Date.now()/1000) + mins*60; state.remainingSec = mins*60; state.estado = 'en_uso'; state.modo = 'fijo'; }
      save(); render();
    }
    document.getElementById('btnUnlockTime').addEventListener('click', () => unlock('fijo'));
    document.getElementById('btnUnlockFree').addEventListener('click', () => unlock('libre'));
    document.getElementById('fsBtn').addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(()=>{});
      else document.exitFullscreen?.().catch(()=>{});
    });
    setInterval(() => {
      if (state.estado === 'en_uso' && state.remainingSec > 0) {
        state.remainingSec--;
        if (state.remainingSec <= 0) state.estado = 'agotada';
        save();
      }
      render();
    }, 1000);
    setInterval(heartbeat, 8000);
    heartbeat();
  </script>
</body>
</html>`;
}
