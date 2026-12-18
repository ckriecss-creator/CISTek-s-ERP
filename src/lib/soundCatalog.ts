export type SoundCategory = 'alert' | 'urgent' | 'calendar' | 'chat';

export interface SoundCatalogItem {
  id: string;
  label: string;
  description: string;
}

export const DEFAULT_SOUND_BY_CATEGORY: Record<SoundCategory, string> = {
  alert: 'campana_clasica',
  urgent: 'alarma_urgente',
  calendar: 'timbre_calendario',
  chat: 'chime_mensajes',
};

export const SOUND_CATALOG: SoundCatalogItem[] = [
  { id: 'campana_clasica', label: '1. Campana Clásica (Default Alertas)', description: 'Dos notas claras y ejecutivas' },
  { id: 'alarma_urgente', label: '2. Alarma Urgente Doble (Default Alta)', description: 'Secuencia rápida de atención inmediata' },
  { id: 'timbre_calendario', label: '3. Timbre de Calendario (Default Agenda)', description: 'Recordatorio ascendente de 3 notas' },
  { id: 'chime_mensajes', label: '4. Chime Suave (Default Mensajes)', description: 'Aviso breve para chat general o directo' },
  { id: 'ding_dong', label: '5. Ding-Dong Ejecutivo', description: 'Clásico timbre de recepción' },
  { id: 'radar_corto', label: '6. Pulso Radar', description: 'Tres pulsos agudos tipo radar' },
  { id: 'marimba_brillante', label: '7. Marimba Brillante', description: 'Tono cálido y rítmico' },
  { id: 'cristal_agudo', label: '8. Cristal Agudo', description: 'Campanilla fina y nítida' },
  { id: 'notificacion_triple', label: '9. Aviso Triple', description: 'Tres toques escalonados' },
  { id: 'sirena_suave', label: '10. Sirena Corporativa', description: 'Barrido ascendente suave de alerta' },
  { id: 'goteo_digital', label: '11. Goteo Digital', description: 'Notas rápidas estilo gota de agua' },
  { id: 'acorde_exitoso', label: '12. Acorde Exitoso', description: 'Arpegio mayor limpio' },
  { id: 'bocinazo_cocina', label: '13. Timbre de Cocina / Orden', description: 'Campana metálica de servicio' },
  { id: 'eco_sonar', label: '14. Eco Sonar', description: 'Ping profundo con eco' },
  { id: 'beep_caja', label: '15. Beep Caja Registradora', description: 'Doble pitido clásico de mostrador' },
  { id: 'pulso_grave', label: '16. Pulso Grave', description: 'Notificación discreta en tonos bajos' },
  { id: 'melodia_arpegio', label: '17. Arpegio Rápido', description: 'Cuatro notas alegres en escalera' },
  { id: 'toque_madera', label: '18. Toque de Madera', description: 'Percusión corta tipo bloque' },
  { id: 'alerta_militar', label: '19. Código Táctico', description: 'Ritmo corto-corto-largo firme' },
  { id: 'gong_suave', label: '20. Gong Zen', description: 'Resonancia suave y prolongada' },
];

const CUSTOM_SOUND_PREFIX = 'cistek_custom_sound_';

export function getCustomSoundKey(userId: string | undefined, category: SoundCategory): string {
  return `${CUSTOM_SOUND_PREFIX}${userId || 'default'}_${category}`;
}

export function saveCustomSoundDataUrl(
  userId: string | undefined,
  category: SoundCategory,
  name: string,
  dataUrl: string
): void {
  try {
    localStorage.setItem(
      getCustomSoundKey(userId, category),
      JSON.stringify({ name: name.slice(0, 80), dataUrl })
    );
  } catch {
    throw new Error('El archivo de audio excede la memoria local permitida (máx. 1 MB recomendado).');
  }
}

export function getCustomSound(
  userId: string | undefined,
  category: SoundCategory
): { name: string; dataUrl: string } | null {
  try {
    const raw = localStorage.getItem(getCustomSoundKey(userId, category));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { name?: string; dataUrl?: string };
    if (parsed?.dataUrl && typeof parsed.dataUrl === 'string') {
      return { name: parsed.name || 'Sonido personalizado', dataUrl: parsed.dataUrl };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearCustomSound(userId: string | undefined, category: SoundCategory): void {
  try {
    localStorage.removeItem(getCustomSoundKey(userId, category));
  } catch {
    // Ignore
  }
}

let sharedAudioCtx: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playNote(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.22,
  endFreq?: number
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + Math.min(0.025, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

export function playCatalogSoundById(soundId: string): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    switch (soundId) {
      case 'alarma_urgente':
        playNote(ctx, 880, 0, 0.14, 'triangle', 0.28);
        playNote(ctx, 1174.66, 0.15, 0.16, 'triangle', 0.3);
        playNote(ctx, 880, 0.36, 0.14, 'triangle', 0.28);
        playNote(ctx, 1174.66, 0.51, 0.24, 'triangle', 0.3);
        break;
      case 'timbre_calendario':
        playNote(ctx, 523.25, 0, 0.14, 'sine', 0.2);
        playNote(ctx, 659.25, 0.14, 0.14, 'sine', 0.22);
        playNote(ctx, 783.99, 0.28, 0.32, 'sine', 0.24);
        break;
      case 'chime_mensajes':
        playNote(ctx, 659.25, 0, 0.11, 'sine', 0.18);
        playNote(ctx, 880, 0.11, 0.16, 'sine', 0.2);
        break;
      case 'ding_dong':
        playNote(ctx, 784, 0, 0.36, 'sine', 0.24);
        playNote(ctx, 622.25, 0.32, 0.48, 'sine', 0.22);
        break;
      case 'radar_corto':
        playNote(ctx, 1046.5, 0, 0.09, 'sine', 0.22);
        playNote(ctx, 1046.5, 0.15, 0.09, 'sine', 0.22);
        playNote(ctx, 1318.5, 0.3, 0.16, 'sine', 0.24);
        break;
      case 'marimba_brillante':
        playNote(ctx, 587.33, 0, 0.12, 'triangle', 0.24);
        playNote(ctx, 783.99, 0.1, 0.12, 'triangle', 0.24);
        playNote(ctx, 987.77, 0.2, 0.22, 'triangle', 0.22);
        break;
      case 'cristal_agudo':
        playNote(ctx, 1567.98, 0, 0.25, 'sine', 0.18);
        playNote(ctx, 2093, 0.08, 0.42, 'sine', 0.14);
        break;
      case 'notificacion_triple':
        playNote(ctx, 493.88, 0, 0.1, 'sine', 0.2);
        playNote(ctx, 659.25, 0.13, 0.1, 'sine', 0.22);
        playNote(ctx, 987.77, 0.26, 0.24, 'sine', 0.24);
        break;
      case 'sirena_suave':
        playNote(ctx, 520, 0, 0.32, 'sine', 0.22, 960);
        playNote(ctx, 520, 0.36, 0.36, 'sine', 0.22, 1040);
        break;
      case 'goteo_digital':
        playNote(ctx, 900, 0, 0.09, 'sine', 0.2, 420);
        playNote(ctx, 1180, 0.16, 0.11, 'sine', 0.22, 620);
        break;
      case 'acorde_exitoso':
        playNote(ctx, 523.25, 0, 0.35, 'triangle', 0.18);
        playNote(ctx, 659.25, 0.04, 0.35, 'triangle', 0.16);
        playNote(ctx, 783.99, 0.08, 0.4, 'triangle', 0.16);
        playNote(ctx, 1046.5, 0.12, 0.48, 'sine', 0.18);
        break;
      case 'bocinazo_cocina':
        playNote(ctx, 1760, 0, 0.52, 'sine', 0.22);
        playNote(ctx, 3520, 0, 0.28, 'sine', 0.08);
        playNote(ctx, 1760, 0.26, 0.5, 'sine', 0.16);
        break;
      case 'eco_sonar':
        playNote(ctx, 740, 0, 0.38, 'sine', 0.24);
        playNote(ctx, 740, 0.3, 0.35, 'sine', 0.11);
        playNote(ctx, 740, 0.58, 0.28, 'sine', 0.05);
        break;
      case 'beep_caja':
        playNote(ctx, 1400, 0, 0.08, 'square', 0.09);
        playNote(ctx, 1800, 0.1, 0.14, 'square', 0.09);
        break;
      case 'pulso_grave':
        playNote(ctx, 261.63, 0, 0.18, 'triangle', 0.28);
        playNote(ctx, 329.63, 0.2, 0.28, 'triangle', 0.24);
        break;
      case 'melodia_arpegio':
        playNote(ctx, 523.25, 0, 0.1, 'triangle', 0.2);
        playNote(ctx, 659.25, 0.09, 0.1, 'triangle', 0.2);
        playNote(ctx, 783.99, 0.18, 0.1, 'triangle', 0.22);
        playNote(ctx, 1046.5, 0.27, 0.24, 'triangle', 0.22);
        break;
      case 'toque_madera':
        playNote(ctx, 680, 0, 0.07, 'triangle', 0.28, 220);
        playNote(ctx, 820, 0.13, 0.08, 'triangle', 0.28, 260);
        break;
      case 'alerta_militar':
        playNote(ctx, 800, 0, 0.08, 'sawtooth', 0.08);
        playNote(ctx, 800, 0.12, 0.08, 'sawtooth', 0.08);
        playNote(ctx, 980, 0.24, 0.28, 'sawtooth', 0.09);
        break;
      case 'gong_suave':
        playNote(ctx, 220, 0, 0.9, 'sine', 0.26, 210);
        playNote(ctx, 440, 0, 0.65, 'sine', 0.1);
        break;
      case 'campana_clasica':
      default:
        playNote(ctx, 587.33, 0, 0.16, 'sine', 0.22);
        playNote(ctx, 880, 0.16, 0.28, 'sine', 0.24);
        break;
    }
  } catch {
    // Ignore autoplay errors
  }
}

export function playSoundForCategory(opts: {
  category: SoundCategory;
  soundId?: string;
  userId?: string;
}): void {
  const custom = getCustomSound(opts.userId, opts.category);
  const chosenId = opts.soundId || DEFAULT_SOUND_BY_CATEGORY[opts.category];

  if (custom?.dataUrl && (!opts.soundId || opts.soundId === '__custom__')) {
    try {
      const audio = new Audio(custom.dataUrl);
      audio.volume = 0.9;
      audio.play().catch(() => {
        playCatalogSoundById(
          chosenId === '__custom__' ? DEFAULT_SOUND_BY_CATEGORY[opts.category] : chosenId
        );
      });
      return;
    } catch {
      // Fallback to catalog
    }
  }

  playCatalogSoundById(
    chosenId === '__custom__' ? DEFAULT_SOUND_BY_CATEGORY[opts.category] : chosenId
  );
}
