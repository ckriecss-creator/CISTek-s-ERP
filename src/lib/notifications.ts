import {
  DEFAULT_SOUND_BY_CATEGORY,
  getSharedAudioContext,
  playSoundForCategory,
  type SoundCategory,
} from './soundCatalog';

export type AlertPriority = 'Alta' | 'Media' | 'Baja' | 'chat' | 'calendar';

interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
  timestamp?: number;
  silent?: boolean;
  data?: Record<string, unknown>;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface DesktopBridge {
  isDesktop?: boolean;
  platform?: string;
  showNotification?: (payload: {
    title: string;
    body: string;
    durationSeconds: number;
    urgent?: boolean;
  }) => void;
}

let wakeLockSentinel: WakeLockSentinelLike | null = null;
let desiredWakeLock = false;

export const DEFAULT_NOTIFICATION_DURATION_SECONDS = 10;

export function getVibrationPattern(priority: AlertPriority): number[] {
  if (priority === 'Alta') return [350, 120, 350, 120, 550];
  if (priority === 'calendar') return [280, 100, 280, 100, 360];
  if (priority === 'Media') return [220, 100, 220];
  return [140, 70, 140];
}

export function vibrateDevice(priority: AlertPriority = 'Media'): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(getVibrationPattern(priority));
    }
  } catch {
    // Ignore unsupported vibration hardware
  }
}

export function resolveSoundCategory(priority: AlertPriority): SoundCategory {
  if (priority === 'Alta') return 'urgent';
  if (priority === 'calendar') return 'calendar';
  if (priority === 'chat') return 'chat';
  return 'alert';
}

export function playAlertTone(
  priority: AlertPriority = 'Media',
  opts?: { soundId?: string; userId?: string }
): void {
  const category = resolveSoundCategory(priority);
  playSoundForCategory({
    category,
    soundId: opts?.soundId || DEFAULT_SOUND_BY_CATEGORY[category],
    userId: opts?.userId,
  });
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function setScreenWakeLock(enabled: boolean): Promise<boolean> {
  desiredWakeLock = enabled;
  if (!enabled) {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release().catch(() => {});
      wakeLockSentinel = null;
    }
    return false;
  }

  try {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return false;
    wakeLockSentinel = await nav.wakeLock.request('screen');
    wakeLockSentinel.addEventListener?.('release', () => {
      wakeLockSentinel = null;
    });
    return true;
  } catch {
    return false;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && desiredWakeLock && !wakeLockSentinel) {
      void setScreenWakeLock(true);
    }
  });
}

export async function requestMobileNotificationAuthorization(keepScreenAwake = false): Promise<{
  permission: NotificationPermission | 'unsupported';
  wakeLockActive: boolean;
}> {
  getSharedAudioContext();
  vibrateDevice('Baja');

  let permission: NotificationPermission | 'unsupported' = getNotificationPermissionState();
  if (permission !== 'unsupported' && permission !== 'granted') {
    permission = await Notification.requestPermission();
  }

  const wakeLockActive = keepScreenAwake ? await setScreenWakeLock(true) : false;

  if (permission === 'granted') {
    await dispatchSystemNotification({
      title: 'Notificaciones y Sonido Activos',
      body: 'Verás alertas, mensajes y calendario con vibración y sonido incluso en pantalla bloqueada.',
      priority: 'Baja',
      tag: 'cistek-auth-ok',
      durationSeconds: DEFAULT_NOTIFICATION_DURATION_SECONDS,
      silentSound: false,
    });
  }

  return { permission, wakeLockActive };
}

export async function dispatchSystemNotification(opts: {
  title: string;
  body: string;
  priority?: AlertPriority;
  tag?: string;
  soundId?: string;
  userId?: string;
  durationSeconds?: number;
  silentSound?: boolean;
}): Promise<void> {
  const priority = opts.priority || 'Media';
  const durationSec = Math.max(
    3,
    Math.min(60, Number(opts.durationSeconds || DEFAULT_NOTIFICATION_DURATION_SECONDS))
  );
  const tag = opts.tag || `cistek-${Date.now()}`;

  vibrateDevice(priority);
  if (!opts.silentSound) {
    playAlertTone(priority, { soundId: opts.soundId, userId: opts.userId });
  }

  // Native Electron (Windows .exe) notification bridge keeps alert visible for exact duration
  const desktop = (
    typeof window !== 'undefined'
      ? (window as unknown as { cistekDesktop?: DesktopBridge }).cistekDesktop
      : undefined
  );
  if (desktop?.isDesktop && typeof desktop.showNotification === 'function') {
    try {
      desktop.showNotification({
        title: opts.title,
        body: opts.body,
        durationSeconds: durationSec,
        urgent: priority === 'Alta' || priority === 'calendar',
      });
      return;
    } catch {
      // Fallback to Web Notification API
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const notifOptions: ExtendedNotificationOptions = {
    body: opts.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: true,
    silent: false,
    requireInteraction: true, // Keeps visible on Windows & Android lock screen until closed or timer expires
    vibrate: getVibrationPattern(priority),
    timestamp: Date.now(),
    data: { tag, url: '/', durationSeconds: durationSec, priority },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(opts.title, notifOptions);
        if (priority !== 'Alta') {
          window.setTimeout(async () => {
            try {
              const active = await reg.getNotifications({ tag });
              active.forEach((n) => n.close());
            } catch {
              // Ignore
            }
          }, durationSec * 1000);
        }
        return;
      }
    }
  } catch {
    // Fallback to window.Notification
  }

  try {
    const n = new Notification(opts.title, notifOptions);
    if (priority !== 'Alta') {
      window.setTimeout(() => {
        try {
          n.close();
        } catch {
          // Ignore
        }
      }, durationSec * 1000);
    }
  } catch {
    // Ignore restricted Notification constructor on some Android browsers (handled by SW above)
  }
}
