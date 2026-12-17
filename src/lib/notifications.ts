export type AlertPriority = 'Alta' | 'Media' | 'Baja' | 'chat';

interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

let audioCtx: AudioContext | null = null;
let wakeLockSentinel: WakeLockSentinelLike | null = null;
let desiredWakeLock = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function getVibrationPattern(priority: AlertPriority): number[] {
  if (priority === 'Alta') return [320, 110, 320, 110, 520];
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

export function playAlertTone(priority: AlertPriority = 'Media'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playBeep = (freq: number, startOffset: number, duration: number, gainPeak = 0.2) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = priority === 'Alta' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (priority === 'Alta') {
      playBeep(880, 0, 0.16, 0.26);
      playBeep(1174.66, 0.18, 0.18, 0.28);
      playBeep(880, 0.4, 0.16, 0.26);
      playBeep(1174.66, 0.58, 0.26, 0.28);
    } else if (priority === 'chat') {
      playBeep(659.25, 0, 0.11, 0.16);
      playBeep(880, 0.12, 0.15, 0.18);
    } else {
      playBeep(587.33, 0, 0.14, 0.18);
      playBeep(783.99, 0.16, 0.22, 0.2);
    }
  } catch {
    // Ignore audio context autoplay restrictions
  }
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
  getAudioContext();
  vibrateDevice('Baja');

  let permission: NotificationPermission | 'unsupported' = getNotificationPermissionState();
  if (permission !== 'unsupported' && permission !== 'granted') {
    permission = await Notification.requestPermission();
  }

  const wakeLockActive = keepScreenAwake ? await setScreenWakeLock(true) : false;

  if (permission === 'granted') {
    await dispatchSystemNotification({
      title: 'Alertas Móviles Activadas',
      body: 'Recibirás avisos con vibración en la pantalla de bloqueo.',
      priority: 'Baja',
      tag: 'cistek-auth-ok',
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
  silentSound?: boolean;
}): Promise<void> {
  const priority = opts.priority || 'Media';
  vibrateDevice(priority);
  if (!opts.silentSound) {
    playAlertTone(priority);
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const notifOptions: ExtendedNotificationOptions = {
    body: opts.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: opts.tag || `cistek-${Date.now()}`,
    renotify: true,
    requireInteraction: priority === 'Alta',
    vibrate: getVibrationPattern(priority),
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(opts.title, notifOptions);
        return;
      }
    }
  } catch {
    // Fallback to window.Notification
  }

  try {
    new Notification(opts.title, notifOptions);
  } catch {
    // Ignore restricted Notification constructor on some Android browsers (handled by SW above)
  }
}
