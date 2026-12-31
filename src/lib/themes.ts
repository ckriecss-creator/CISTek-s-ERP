import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ColorThemeId, DashboardLayoutId, GlobalUiConfig, SeasonalThemeId } from '../types/erp';

const THEME_CACHE_KEY = 'cistek_last_applied_theme';

interface CistekThemePluginBridge {
  setSystemBars(options: { bgColor: string; barColor: string; isLight: boolean }): Promise<void>;
}

const CistekTheme = registerPlugin<CistekThemePluginBridge>('CistekTheme');

function syncAndroidAndMetaTheme(bg: string, bar: string, isLight: boolean): void {
  try {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = bar;
  } catch {
    // Ignore DOM restrictions
  }
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      void CistekTheme.setSystemBars({ bgColor: bg, barColor: bar, isLight }).catch(() => {});
    }
  } catch {
    // Plugin unavailable on older APKs — meta theme-color and CSS variables still apply
  }
}

export interface ColorThemeDef {
  id: ColorThemeId;
  nombre: string;
  descripcion: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  bgDark: string;
  panelDark: string;
  bgLight: string;
  panelLight: string;
  swatch: [string, string, string];
}

export interface SeasonalThemeDef {
  id: Exclude<SeasonalThemeId, 'auto' | 'none'>;
  nombre: string;
  fechas: string;
  emoji: string;
  saludo: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  bannerGradient: string;
  stripeColors: string[];
  bgDark: string;
  panelDark: string;
  bgLight: string;
  panelLight: string;
  backdropDark: string;
  backdropLight: string;
}

export interface DashboardPresetDef {
  id: DashboardLayoutId;
  nombre: string;
  etiqueta: string;
  descripcion: string;
  idealPara: string;
}

export const COLOR_THEMES: ColorThemeDef[] = [
  {
    id: 'corporativo',
    nombre: 'Azul Corporativo',
    descripcion: 'Clásico profesional y equilibrado',
    accent: '#2563eb',
    accentHover: '#1d4ed8',
    accentSoft: 'rgba(37, 99, 235, 0.14)',
    bgDark: '#020617',
    panelDark: '#0f172a',
    bgLight: '#f8fafc',
    panelLight: '#ffffff',
    swatch: ['#2563eb', '#0f172a', '#e2e8f0'],
  },
  {
    id: 'esmeralda',
    nombre: 'Verde Esmeralda',
    descripcion: 'Fresco, claro y enfocado en resultados',
    accent: '#059669',
    accentHover: '#047857',
    accentSoft: 'rgba(5, 150, 105, 0.15)',
    bgDark: '#02120e',
    panelDark: '#06201a',
    bgLight: '#f3fbf8',
    panelLight: '#ffffff',
    swatch: ['#059669', '#06201a', '#d1fae5'],
  },
  {
    id: 'oceano',
    nombre: 'Cian Océano',
    descripcion: 'Moderno, limpio y descansado para turnos largos',
    accent: '#0891b2',
    accentHover: '#0e7490',
    accentSoft: 'rgba(8, 145, 178, 0.15)',
    bgDark: '#041219',
    panelDark: '#09222d',
    bgLight: '#f2fbfd',
    panelLight: '#ffffff',
    swatch: ['#0891b2', '#09222d', '#cffafe'],
  },
  {
    id: 'amatista',
    nombre: 'Morado Amatista',
    descripcion: 'Estilo ejecutivo vanguardista',
    accent: '#7c3aed',
    accentHover: '#6d28d9',
    accentSoft: 'rgba(124, 58, 237, 0.15)',
    bgDark: '#0b0718',
    panelDark: '#17102c',
    bgLight: '#f8f5ff',
    panelLight: '#ffffff',
    swatch: ['#7c3aed', '#17102c', '#ede9fe'],
  },
  {
    id: 'ambar',
    nombre: 'Ámbar Dorado',
    descripcion: 'Cálido, elegante y con alto contraste',
    accent: '#d97706',
    accentHover: '#b45309',
    accentSoft: 'rgba(217, 119, 6, 0.16)',
    bgDark: '#120d05',
    panelDark: '#20170a',
    bgLight: '#fffaf0',
    panelLight: '#ffffff',
    swatch: ['#d97706', '#20170a', '#fef3c7'],
  },
  {
    id: 'rubi',
    nombre: 'Rojo Rubí',
    descripcion: 'Enérgico e ideal para cocina y ventas',
    accent: '#dc2626',
    accentHover: '#b91c1c',
    accentSoft: 'rgba(220, 38, 38, 0.15)',
    bgDark: '#140607',
    panelDark: '#240d10',
    bgLight: '#fff5f5',
    panelLight: '#ffffff',
    swatch: ['#dc2626', '#240d10', '#fee2e2'],
  },
  {
    id: 'grafito',
    nombre: 'Grafito Elegante',
    descripcion: 'Minimalista monocromático de alto nivel',
    accent: '#475569',
    accentHover: '#334155',
    accentSoft: 'rgba(71, 85, 105, 0.18)',
    bgDark: '#09090b',
    panelDark: '#18181b',
    bgLight: '#f4f4f5',
    panelLight: '#ffffff',
    swatch: ['#475569', '#18181b', '#e4e4e7'],
  },
  {
    id: 'coral',
    nombre: 'Coral Atardecer',
    descripcion: 'Cálido, amigable y moderno',
    accent: '#e11d48',
    accentHover: '#be123c',
    accentSoft: 'rgba(225, 29, 72, 0.15)',
    bgDark: '#16070d',
    panelDark: '#260e18',
    bgLight: '#fff5f7',
    panelLight: '#ffffff',
    swatch: ['#e11d48', '#260e18', '#ffe4e6'],
  },
  {
    id: 'indigo',
    nombre: 'Índigo Nocturno',
    descripcion: 'Sofisticado y de gran nitidez',
    accent: '#4f46e5',
    accentHover: '#4338ca',
    accentSoft: 'rgba(79, 70, 229, 0.16)',
    bgDark: '#06091b',
    panelDark: '#101633',
    bgLight: '#f5f6ff',
    panelLight: '#ffffff',
    swatch: ['#4f46e5', '#101633', '#e0e7ff'],
  },
  {
    id: 'menta',
    nombre: 'Menta Fresca',
    descripcion: 'Suave, luminoso y revitalizante',
    accent: '#0d9488',
    accentHover: '#0f766e',
    accentSoft: 'rgba(13, 148, 136, 0.15)',
    bgDark: '#031312',
    panelDark: '#082422',
    bgLight: '#f0fdfa',
    panelLight: '#ffffff',
    swatch: ['#0d9488', '#082422', '#ccfbf1'],
  },
];

export const SEASONAL_THEMES: SeasonalThemeDef[] = [
  {
    id: 'patrias',
    nombre: 'Fiestas Patrias',
    fechas: 'Septiembre (Mes Patrio)',
    emoji: '🇲🇽',
    saludo: '¡Viva México! Edición especial Mes Patrio',
    accent: '#006847',
    accentHover: '#005137',
    accentSoft: 'rgba(0, 104, 71, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #006847 0%, #ffffff 50%, #ce1126 100%)',
    stripeColors: ['#006847', '#ffffff', '#ce1126'],
    bgDark: '#04120c',
    panelDark: '#092217',
    bgLight: '#f0fbf5',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 12% 14%, rgba(0, 168, 107, 0.42) 0%, transparent 45%), radial-gradient(circle at 88% 18%, rgba(206, 17, 38, 0.36) 0%, transparent 44%), radial-gradient(circle at 52% 92%, rgba(255, 255, 255, 0.14) 0%, transparent 45%), linear-gradient(135deg, #03150d 0%, #091b14 50%, #24070c 100%)',
    backdropLight:
      'radial-gradient(circle at 10% 10%, rgba(0, 138, 92, 0.28) 0%, transparent 46%), radial-gradient(circle at 90% 16%, rgba(206, 17, 38, 0.22) 0%, transparent 46%), radial-gradient(circle at 50% 85%, rgba(255, 255, 255, 0.85) 0%, transparent 55%), linear-gradient(135deg, #dcfce7 0%, #ffffff 50%, #fee2e2 100%)',
  },
  {
    id: 'muertos',
    nombre: 'Día de Muertos',
    fechas: '28 Oct – 3 Nov',
    emoji: '🌼',
    saludo: 'Tradición de Día de Muertos · Cempasúchil y Luz',
    accent: '#ea580c',
    accentHover: '#c2410c',
    accentSoft: 'rgba(234, 88, 12, 0.22)',
    bannerGradient: 'linear-gradient(90deg, #581c87 0%, #ea580c 50%, #db2777 100%)',
    stripeColors: ['#581c87', '#ea580c', '#db2777'],
    bgDark: '#12061c',
    panelDark: '#200c32',
    bgLight: '#fff7ed',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 15% 18%, rgba(249, 115, 22, 0.45) 0%, transparent 45%), radial-gradient(circle at 86% 22%, rgba(219, 39, 119, 0.42) 0%, transparent 45%), radial-gradient(circle at 50% 88%, rgba(126, 34, 206, 0.44) 0%, transparent 52%), linear-gradient(135deg, #1b0629 0%, #2a0a36 52%, #3a1407 100%)',
    backdropLight:
      'radial-gradient(circle at 12% 14%, rgba(251, 146, 60, 0.34) 0%, transparent 46%), radial-gradient(circle at 88% 18%, rgba(244, 114, 182, 0.28) 0%, transparent 46%), radial-gradient(circle at 50% 88%, rgba(192, 132, 252, 0.26) 0%, transparent 50%), linear-gradient(135deg, #fff1e6 0%, #fae8ff 52%, #ffedd5 100%)',
  },
  {
    id: 'revolucion',
    nombre: 'Revolución Mexicana',
    fechas: '16 – 22 Noviembre',
    emoji: '🎺',
    saludo: 'Conmemoración de la Revolución Mexicana',
    accent: '#991b1b',
    accentHover: '#7f1d1d',
    accentSoft: 'rgba(153, 27, 27, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #7f1d1d 0%, #ca8a04 55%, #3f6212 100%)',
    stripeColors: ['#7f1d1d', '#ca8a04', '#3f6212'],
    bgDark: '#140808',
    panelDark: '#26110e',
    bgLight: '#fefce8',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 15% 15%, rgba(202, 138, 4, 0.4) 0%, transparent 46%), radial-gradient(circle at 85% 20%, rgba(153, 27, 27, 0.46) 0%, transparent 46%), radial-gradient(circle at 48% 92%, rgba(77, 124, 15, 0.34) 0%, transparent 50%), linear-gradient(135deg, #1e0908 0%, #261a09 55%, #162109 100%)',
    backdropLight:
      'radial-gradient(circle at 14% 12%, rgba(234, 179, 8, 0.28) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(220, 38, 38, 0.22) 0%, transparent 46%), radial-gradient(circle at 50% 90%, rgba(132, 204, 22, 0.2) 0%, transparent 48%), linear-gradient(135deg, #fef3c7 0%, #fee2e2 55%, #ecfccb 100%)',
  },
  {
    id: 'navidad',
    nombre: 'Navidad',
    fechas: '1 – 26 Diciembre',
    emoji: '🎄',
    saludo: '¡Felices Fiestas! Edición Especial de Navidad',
    accent: '#b91c1c',
    accentHover: '#991b1b',
    accentSoft: 'rgba(185, 28, 28, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #14532d 0%, #b91c1c 50%, #d97706 100%)',
    stripeColors: ['#14532d', '#b91c1c', '#d97706'],
    bgDark: '#06140c',
    panelDark: '#0e2418',
    bgLight: '#fef2f2',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 10% 15%, rgba(22, 163, 74, 0.42) 0%, transparent 46%), radial-gradient(circle at 88% 14%, rgba(220, 38, 38, 0.42) 0%, transparent 44%), radial-gradient(circle at 50% 90%, rgba(234, 179, 8, 0.28) 0%, transparent 48%), linear-gradient(135deg, #052010 0%, #1a0b0d 55%, #241706 100%)',
    backdropLight:
      'radial-gradient(circle at 10% 12%, rgba(34, 197, 94, 0.24) 0%, transparent 46%), radial-gradient(circle at 88% 14%, rgba(239, 68, 68, 0.24) 0%, transparent 46%), radial-gradient(circle at 50% 90%, rgba(250, 204, 21, 0.26) 0%, transparent 48%), linear-gradient(135deg, #dcfce7 0%, #fef2f2 52%, #fef9c3 100%)',
  },
  {
    id: 'anio_nuevo',
    nombre: 'Fin de Año y Año Nuevo',
    fechas: '27 Dic – 5 Ene',
    emoji: '🎆',
    saludo: '¡Feliz Año Nuevo! Que sea un gran año de éxito',
    accent: '#ca8a04',
    accentHover: '#a16207',
    accentSoft: 'rgba(202, 138, 4, 0.22)',
    bannerGradient: 'linear-gradient(90deg, #0f172a 0%, #ca8a04 50%, #64748b 100%)',
    stripeColors: ['#0f172a', '#ca8a04', '#cbd5e1'],
    bgDark: '#07090f',
    panelDark: '#121826',
    bgLight: '#fefce8',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 20% 18%, rgba(250, 204, 21, 0.38) 0%, transparent 40%), radial-gradient(circle at 82% 24%, rgba(56, 189, 248, 0.28) 0%, transparent 42%), radial-gradient(circle at 52% 85%, rgba(234, 179, 8, 0.26) 0%, transparent 45%), linear-gradient(135deg, #050812 0%, #111827 52%, #1f1705 100%)',
    backdropLight:
      'radial-gradient(circle at 18% 16%, rgba(250, 204, 21, 0.34) 0%, transparent 44%), radial-gradient(circle at 84% 20%, rgba(148, 163, 184, 0.32) 0%, transparent 44%), linear-gradient(135deg, #fef9c3 0%, #f1f5f9 55%, #fde68a 100%)',
  },
  {
    id: 'reyes',
    nombre: 'Día de Reyes',
    fechas: '6 Enero',
    emoji: '👑',
    saludo: '¡Feliz Día de Reyes!',
    accent: '#6d28d9',
    accentHover: '#5b21b6',
    accentSoft: 'rgba(109, 40, 217, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #1e3a8a 0%, #6d28d9 50%, #eab308 100%)',
    stripeColors: ['#1e3a8a', '#6d28d9', '#eab308'],
    bgDark: '#0c081d',
    panelDark: '#191138',
    bgLight: '#f5f3ff',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 16% 16%, rgba(59, 130, 246, 0.38) 0%, transparent 45%), radial-gradient(circle at 85% 20%, rgba(234, 179, 8, 0.36) 0%, transparent 42%), radial-gradient(circle at 50% 88%, rgba(124, 58, 237, 0.42) 0%, transparent 50%), linear-gradient(135deg, #0b1033 0%, #1d1042 52%, #2b1f08 100%)',
    backdropLight:
      'radial-gradient(circle at 15% 15%, rgba(96, 165, 250, 0.26) 0%, transparent 46%), radial-gradient(circle at 85% 18%, rgba(250, 204, 21, 0.32) 0%, transparent 44%), linear-gradient(135deg, #dbeafe 0%, #ede9fe 52%, #fef9c3 100%)',
  },
  {
    id: 'amor',
    nombre: 'Día del Amor y la Amistad',
    fechas: '10 – 15 Febrero',
    emoji: '💝',
    saludo: '¡Feliz Día del Amor y la Amistad!',
    accent: '#db2777',
    accentHover: '#be185d',
    accentSoft: 'rgba(219, 39, 119, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #9d174d 0%, #ec4899 50%, #f59e0b 100%)',
    stripeColors: ['#9d174d', '#ec4899', '#f59e0b'],
    bgDark: '#180610',
    panelDark: '#2b0d1e',
    bgLight: '#fdf2f8',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 18% 18%, rgba(236, 72, 153, 0.44) 0%, transparent 46%), radial-gradient(circle at 84% 20%, rgba(244, 63, 94, 0.4) 0%, transparent 46%), radial-gradient(circle at 50% 88%, rgba(245, 158, 11, 0.26) 0%, transparent 48%), linear-gradient(135deg, #270717 0%, #310a24 55%, #2b1309 100%)',
    backdropLight:
      'radial-gradient(circle at 16% 16%, rgba(244, 114, 182, 0.34) 0%, transparent 46%), radial-gradient(circle at 84% 20%, rgba(251, 113, 133, 0.3) 0%, transparent 46%), linear-gradient(135deg, #fce7f3 0%, #ffe4e6 55%, #fef3c7 100%)',
  },
  {
    id: 'bandera',
    nombre: 'Día de la Bandera',
    fechas: '20 – 26 Febrero',
    emoji: '🇲🇽',
    saludo: 'Conmemoración del Día de la Bandera de México',
    accent: '#047857',
    accentHover: '#065f46',
    accentSoft: 'rgba(4, 120, 87, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #047857 0%, #f8fafc 50%, #dc2626 100%)',
    stripeColors: ['#047857', '#f8fafc', '#dc2626'],
    bgDark: '#05140e',
    panelDark: '#0b241a',
    bgLight: '#f0fdf4',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 10% 50%, rgba(5, 150, 105, 0.4) 0%, transparent 45%), radial-gradient(circle at 90% 50%, rgba(220, 38, 38, 0.36) 0%, transparent 45%), radial-gradient(circle at 50% 25%, rgba(248, 250, 252, 0.14) 0%, transparent 42%), linear-gradient(90deg, #031a12 0%, #101720 50%, #24080a 100%)',
    backdropLight:
      'radial-gradient(circle at 8% 50%, rgba(16, 185, 129, 0.26) 0%, transparent 46%), radial-gradient(circle at 92% 50%, rgba(239, 68, 68, 0.24) 0%, transparent 46%), linear-gradient(90deg, #d1fae5 0%, #ffffff 50%, #fee2e2 100%)',
  },
  {
    id: 'primavera',
    nombre: 'Primavera / Benito Juárez',
    fechas: 'Marzo – Junio',
    emoji: '🌸',
    saludo: 'Temporada de Primavera · Luz y Renovación',
    accent: '#9333ea',
    accentHover: '#7e22ce',
    accentSoft: 'rgba(147, 51, 234, 0.18)',
    bannerGradient: 'linear-gradient(90deg, #16a34a 0%, #ec4899 50%, #facc15 100%)',
    stripeColors: ['#16a34a', '#ec4899', '#facc15'],
    bgDark: '#0d0b18',
    panelDark: '#1b1630',
    bgLight: '#faf5ff',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 14% 18%, rgba(236, 72, 153, 0.36) 0%, transparent 44%), radial-gradient(circle at 86% 18%, rgba(34, 197, 94, 0.34) 0%, transparent 46%), radial-gradient(circle at 52% 90%, rgba(168, 85, 247, 0.36) 0%, transparent 50%), linear-gradient(135deg, #102016 0%, #1d1130 52%, #291a09 100%)',
    backdropLight:
      'radial-gradient(circle at 14% 16%, rgba(244, 114, 182, 0.32) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(74, 222, 128, 0.3) 0%, transparent 46%), radial-gradient(circle at 50% 88%, rgba(250, 204, 21, 0.28) 0%, transparent 48%), linear-gradient(135deg, #fce7f3 0%, #dcfce7 52%, #fef9c3 100%)',
  },
  {
    id: 'nino',
    nombre: 'Día del Niño',
    fechas: '28 – 30 Abril',
    emoji: '🎈',
    saludo: '¡Feliz Día del Niño! Color y Alegría',
    accent: '#0284c7',
    accentHover: '#0369a1',
    accentSoft: 'rgba(2, 132, 199, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #0284c7 0%, #eab308 50%, #f43f5e 100%)',
    stripeColors: ['#0284c7', '#eab308', '#f43f5e'],
    bgDark: '#04131f',
    panelDark: '#0b253b',
    bgLight: '#f0f9ff',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 14% 14%, rgba(14, 165, 233, 0.45) 0%, transparent 44%), radial-gradient(circle at 86% 16%, rgba(244, 63, 94, 0.4) 0%, transparent 44%), radial-gradient(circle at 50% 90%, rgba(250, 204, 21, 0.32) 0%, transparent 46%), linear-gradient(135deg, #041e33 0%, #1c1030 55%, #2b1d04 100%)',
    backdropLight:
      'radial-gradient(circle at 12% 14%, rgba(56, 189, 248, 0.36) 0%, transparent 46%), radial-gradient(circle at 88% 16%, rgba(251, 113, 133, 0.3) 0%, transparent 46%), radial-gradient(circle at 50% 90%, rgba(253, 224, 71, 0.34) 0%, transparent 46%), linear-gradient(135deg, #e0f2fe 0%, #fef9c3 52%, #ffe4e6 100%)',
  },
  {
    id: 'madres',
    nombre: 'Día de las Madres',
    fechas: '8 – 11 Mayo',
    emoji: '🌹',
    saludo: '¡Feliz Día de las Madres!',
    accent: '#e11d48',
    accentHover: '#be123c',
    accentSoft: 'rgba(225, 29, 72, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #be123c 0%, #fb7185 50%, #fbbf24 100%)',
    stripeColors: ['#be123c', '#fb7185', '#fbbf24'],
    bgDark: '#17070b',
    panelDark: '#2b0e17',
    bgLight: '#fff1f2',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 16% 18%, rgba(244, 63, 94, 0.44) 0%, transparent 46%), radial-gradient(circle at 84% 20%, rgba(251, 191, 36, 0.32) 0%, transparent 46%), radial-gradient(circle at 50% 88%, rgba(190, 24, 93, 0.38) 0%, transparent 48%), linear-gradient(135deg, #2b0711 0%, #2b0e20 55%, #2b1a07 100%)',
    backdropLight:
      'radial-gradient(circle at 14% 16%, rgba(251, 113, 133, 0.36) 0%, transparent 46%), radial-gradient(circle at 86% 20%, rgba(252, 211, 77, 0.32) 0%, transparent 46%), linear-gradient(135deg, #ffe4e6 0%, #fce7f3 52%, #fef3c7 100%)',
  },
  {
    id: 'padre',
    nombre: 'Día del Padre',
    fechas: '3er Domingo de Junio',
    emoji: '👔',
    saludo: '¡Feliz Día del Padre! Orgullo y Dedicación',
    accent: '#1d4ed8',
    accentHover: '#1e40af',
    accentSoft: 'rgba(29, 78, 216, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #0f172a 0%, #1d4ed8 52%, #d97706 100%)',
    stripeColors: ['#0f172a', '#1d4ed8', '#d97706'],
    bgDark: '#060c18',
    panelDark: '#0f1c33',
    bgLight: '#eff6ff',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 16% 16%, rgba(37, 99, 235, 0.44) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(217, 119, 6, 0.34) 0%, transparent 44%), radial-gradient(circle at 50% 90%, rgba(14, 165, 233, 0.26) 0%, transparent 48%), linear-gradient(135deg, #040d1e 0%, #0f1e3a 55%, #241808 100%)',
    backdropLight:
      'radial-gradient(circle at 16% 16%, rgba(59, 130, 246, 0.3) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(245, 158, 11, 0.26) 0%, transparent 44%), linear-gradient(135deg, #dbeafe 0%, #f1f5f9 55%, #fef3c7 100%)',
  },
  {
    id: 'verano',
    nombre: 'Verano',
    fechas: 'Junio – Septiembre',
    emoji: '☀️',
    saludo: 'Temporada de Verano · Energía y Sol',
    accent: '#0891b2',
    accentHover: '#0e7490',
    accentSoft: 'rgba(8, 145, 178, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #06b6d4 0%, #10b981 50%, #f59e0b 100%)',
    stripeColors: ['#06b6d4', '#10b981', '#f59e0b'],
    bgDark: '#03151d',
    panelDark: '#082733',
    bgLight: '#ecfeff',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 12% 14%, rgba(6, 182, 212, 0.44) 0%, transparent 46%), radial-gradient(circle at 88% 16%, rgba(245, 158, 11, 0.4) 0%, transparent 46%), radial-gradient(circle at 50% 90%, rgba(16, 185, 129, 0.36) 0%, transparent 48%), linear-gradient(135deg, #04222c 0%, #052620 55%, #2a1b05 100%)',
    backdropLight:
      'radial-gradient(circle at 12% 14%, rgba(34, 211, 238, 0.34) 0%, transparent 46%), radial-gradient(circle at 88% 16%, rgba(251, 191, 36, 0.34) 0%, transparent 46%), radial-gradient(circle at 50% 90%, rgba(52, 211, 153, 0.28) 0%, transparent 48%), linear-gradient(135deg, #cffafe 0%, #fef9c3 55%, #d1fae5 100%)',
  },
  {
    id: 'abuelo',
    nombre: 'Día del Abuelo',
    fechas: '25 – 30 Agosto',
    emoji: '🤍',
    saludo: '¡Feliz Día del Abuelo! Sabiduría y Familia',
    accent: '#0d9488',
    accentHover: '#0f766e',
    accentSoft: 'rgba(13, 148, 136, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #0f766e 0%, #f59e0b 52%, #e2e8f0 100%)',
    stripeColors: ['#0f766e', '#f59e0b', '#e2e8f0'],
    bgDark: '#061514',
    panelDark: '#0f2826',
    bgLight: '#f0fdfa',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 14% 16%, rgba(20, 184, 166, 0.42) 0%, transparent 46%), radial-gradient(circle at 86% 20%, rgba(245, 158, 11, 0.32) 0%, transparent 44%), radial-gradient(circle at 50% 90%, rgba(203, 213, 225, 0.2) 0%, transparent 48%), linear-gradient(135deg, #052120 0%, #162426 55%, #261b0b 100%)',
    backdropLight:
      'radial-gradient(circle at 14% 16%, rgba(45, 212, 191, 0.3) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(251, 191, 36, 0.28) 0%, transparent 46%), linear-gradient(135deg, #ccfbf1 0%, #f8fafc 55%, #fef3c7 100%)',
  },
  {
    id: 'otono',
    nombre: 'Otoño',
    fechas: 'Septiembre – Diciembre',
    emoji: '🍁',
    saludo: 'Temporada de Otoño · Calidez y Enfoque',
    accent: '#c2410c',
    accentHover: '#9a3412',
    accentSoft: 'rgba(194, 65, 12, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #7c2d12 0%, #ea580c 50%, #eab308 100%)',
    stripeColors: ['#7c2d12', '#ea580c', '#eab308'],
    bgDark: '#160b05',
    panelDark: '#26140a',
    bgLight: '#fff7ed',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 14% 16%, rgba(234, 88, 12, 0.44) 0%, transparent 46%), radial-gradient(circle at 86% 20%, rgba(217, 119, 6, 0.4) 0%, transparent 46%), radial-gradient(circle at 50% 88%, rgba(153, 27, 27, 0.36) 0%, transparent 48%), linear-gradient(135deg, #240f05 0%, #2b1808 55%, #240c08 100%)',
    backdropLight:
      'radial-gradient(circle at 14% 16%, rgba(251, 146, 60, 0.36) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(250, 204, 21, 0.32) 0%, transparent 46%), linear-gradient(135deg, #ffedd5 0%, #fef3c7 55%, #fee2e2 100%)',
  },
  {
    id: 'invierno',
    nombre: 'Invierno',
    fechas: 'Diciembre – Marzo',
    emoji: '❄️',
    saludo: 'Temporada de Invierno · Claridad y Frescura',
    accent: '#0369a1',
    accentHover: '#075985',
    accentSoft: 'rgba(3, 105, 161, 0.2)',
    bannerGradient: 'linear-gradient(90deg, #1e3a8a 0%, #0284c7 50%, #bae6fd 100%)',
    stripeColors: ['#1e3a8a', '#0284c7', '#bae6fd'],
    bgDark: '#040d1a',
    panelDark: '#0a1c33',
    bgLight: '#f0f9ff',
    panelLight: '#ffffff',
    backdropDark:
      'radial-gradient(circle at 15% 15%, rgba(56, 189, 248, 0.42) 0%, transparent 46%), radial-gradient(circle at 85% 20%, rgba(99, 102, 241, 0.34) 0%, transparent 46%), radial-gradient(circle at 50% 88%, rgba(224, 242, 254, 0.22) 0%, transparent 48%), linear-gradient(135deg, #031126 0%, #081e3b 52%, #131230 100%)',
    backdropLight:
      'radial-gradient(circle at 14% 16%, rgba(125, 211, 252, 0.4) 0%, transparent 46%), radial-gradient(circle at 86% 18%, rgba(165, 180, 252, 0.32) 0%, transparent 46%), linear-gradient(135deg, #e0f2fe 0%, #f8fafc 52%, #e0e7ff 100%)',
  },
];

export const DASHBOARD_PRESETS: DashboardPresetDef[] = [
  {
    id: 'clasico',
    nombre: '1. Clásico Corporativo',
    etiqueta: 'Original',
    descripcion: 'Acordeones operativos a la izquierda, reloj protagonista centrado, historial y post-its divididos.',
    idealPara: 'Uso general PC equilibrado',
  },
  {
    id: 'ejecutivo',
    nombre: '2. Ejecutivo Simplificado',
    etiqueta: 'Directivo',
    descripcion: 'Métricas clave grandes arriba, accesos directos 1-clic a módulos y alertas prioritarias sin ruido.',
    idealPara: 'Dueños y directores',
  },
  {
    id: 'comando',
    nombre: '3. Centro de Comando',
    etiqueta: 'Tiempo Real',
    descripcion: 'Barra superior de estado en vivo, cola urgente al centro y panel rápido de envío + equipo conectado.',
    idealPara: 'Supervisión y gerencia',
  },
  {
    id: 'operativo',
    nombre: '4. Operación Rápida',
    etiqueta: 'Caja / Piso',
    descripcion: 'Botones táctiles XL de alertas, reloj compacto y lista directa de atención inmediata.',
    idealPara: 'Mostrador, cocina y Android',
  },
  {
    id: 'analitico',
    nombre: '5. Analítico & Control',
    etiqueta: 'Indicadores',
    descripcion: 'Barras de avance, desglose de prioridades (Alta/Media/Baja), rendimiento del equipo y bitácora.',
    idealPara: 'Control de calidad y metas',
  },
  {
    id: 'compacto',
    nombre: '6. Minimalista Compacto',
    etiqueta: 'Una Pantalla',
    descripcion: 'Máxima claridad con densidad limpia: alta rápida en línea, lista compacta y notas al costado.',
    idealPara: 'Pantallas pequeñas y rapidez',
  },
  {
    id: 'tarjetas',
    nombre: '7. Modular Bento',
    etiqueta: 'Moderno',
    descripcion: 'Cuadrícula estética tipo bento con reloj, KPIs, botones rápidos, tareas, notas y equipo en bloques.',
    idealPara: 'Experiencia moderna PC y móvil',
  },
];

export const DEFAULT_GLOBAL_UI: GlobalUiConfig = {
  dashboardLayout: 'clasico',
  globalColorTheme: '',
  forceGlobalColorTheme: false,
  seasonalMode: 'auto',
};

export function detectMexicoHolidayTheme(date: Date = new Date()): Exclude<SeasonalThemeId, 'auto' | 'none'> {
  const m = date.getMonth() + 1; // 1-12
  const d = date.getDate(); // 1-31
  const dow = date.getDay(); // 0=Sun
  if (m === 9) return 'patrias';
  if ((m === 10 && d >= 28) || (m === 11 && d <= 3)) return 'muertos';
  if (m === 11 && d >= 16 && d <= 22) return 'revolucion';
  if (m === 12 && d >= 1 && d <= 26) return 'navidad';
  if ((m === 12 && d >= 27) || (m === 1 && d <= 5)) return 'anio_nuevo';
  if (m === 1 && d === 6) return 'reyes';
  if (m === 2 && d >= 10 && d <= 15) return 'amor';
  if (m === 2 && d >= 20 && d <= 26) return 'bandera';
  if (m === 4 && d >= 28 && d <= 30) return 'nino';
  if (m === 5 && d >= 8 && d <= 11) return 'madres';
  // 3rd Sunday of June (Día del Padre in Mexico) ± 1 day window
  if (m === 6 && d >= 14 && d <= 22 && (dow === 0 || dow === 6)) return 'padre';
  if (m === 8 && d >= 25 && d <= 30) return 'abuelo';
  // Astronomical season fallback so dashboard always carries a tasteful seasonal backdrop
  if ((m === 3 && d >= 20) || m === 4 || m === 5 || (m === 6 && d < 21)) return 'primavera';
  if ((m === 6 && d >= 21) || m === 7 || m === 8 || (m === 9 && d < 22)) return 'verano';
  if ((m === 9 && d >= 22) || m === 10 || m === 11 || (m === 12 && d < 21)) return 'otono';
  return 'invierno';
}

export function resolveEffectiveSeasonalTheme(
  globalUi?: GlobalUiConfig | null,
  date: Date = new Date(),
  userSeasonalPref?: SeasonalThemeId
): SeasonalThemeDef | null {
  const mode: SeasonalThemeId =
    userSeasonalPref && userSeasonalPref !== 'auto'
      ? userSeasonalPref
      : globalUi?.seasonalMode || 'auto';
  if (mode === 'none') return null;
  const id = mode === 'auto' ? detectMexicoHolidayTheme(date) : mode;
  if (!id) return null;
  return SEASONAL_THEMES.find((s) => s.id === id) || null;
}

export function resolveEffectiveColorTheme(
  userTheme?: ColorThemeId,
  globalUi?: GlobalUiConfig | null
): ColorThemeDef {
  let chosen: ColorThemeId = 'corporativo';
  if (globalUi?.forceGlobalColorTheme && globalUi.globalColorTheme) {
    chosen = globalUi.globalColorTheme;
  } else if (userTheme) {
    chosen = userTheme;
  } else if (globalUi?.globalColorTheme) {
    chosen = globalUi.globalColorTheme;
  }
  return COLOR_THEMES.find((t) => t.id === chosen) || COLOR_THEMES[0];
}

function normalizeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = normalizeHex(hex, '#2563eb');
  return [
    parseInt(n.slice(1, 3), 16),
    parseInt(n.slice(3, 5), 16),
    parseInt(n.slice(5, 7), 16),
  ];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function shiftHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = clamp(r + amount);
  const ng = clamp(g + amount);
  const nb = clamp(b + amount);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb
    .toString(16)
    .padStart(2, '0')}`;
}

export interface CustomThemeInput {
  enabled: boolean;
  accent: string;
  bg: string;
  panel: string;
  card?: string;
  radius?: 'sharp' | 'rounded' | 'pill';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function resolveEffectiveThemeMode(
  pref?: 'dark' | 'light' | 'auto',
  systemDark?: boolean
): 'dark' | 'light' {
  if (pref === 'light') return 'light';
  if (pref === 'dark') return 'dark';
  const prefersDark = typeof systemDark === 'boolean' ? systemDark : getSystemPrefersDark();
  return prefersDark ? 'dark' : 'light';
}

export function applyThemeToDocument(
  mode: 'dark' | 'light',
  colorTheme: ColorThemeDef,
  seasonal: SeasonalThemeDef | null,
  options?: {
    customTheme?: CustomThemeInput;
    forceGlobalColor?: boolean;
    useSeasonalColors?: boolean;
    seasonalMode?: SeasonalThemeId;
    seasonalIntensity?: 'suave' | 'vivido';
    modePref?: 'dark' | 'light' | 'auto';
  }
): void {
  const root = document.documentElement;
  const isLight = mode === 'light';
  const custom = options?.customTheme;
  const useCustom = Boolean(custom?.enabled && !options?.forceGlobalColor);

  // Only let seasonal colors override the user's palette if:
  // 1) The Creator explicitly forced a specific holiday (not 'auto' and not 'none'), OR
  // 2) The user opted in to use holiday colors (`useSeasonalColors === true`).
  const creatorForcedSpecificHoliday =
    Boolean(seasonal) &&
    Boolean(options?.seasonalMode) &&
    options?.seasonalMode !== 'auto' &&
    options?.seasonalMode !== 'none';
  const applySeasonalPalette = Boolean(
    seasonal && !useCustom && !options?.forceGlobalColor && (options?.useSeasonalColors || creatorForcedSpecificHoliday)
  );

  let accent = colorTheme.accent;
  let accentHover = colorTheme.accentHover;
  let accentSoft = colorTheme.accentSoft;
  let bg = isLight ? colorTheme.bgLight : colorTheme.bgDark;
  let panel = isLight ? colorTheme.panelLight : colorTheme.panelDark;
  let card = isLight ? '#ffffff' : shiftHex(colorTheme.panelDark, 6);
  let well = isLight ? shiftHex(colorTheme.bgLight, -6) : shiftHex(colorTheme.bgDark, 10);
  let border = isLight ? hexToRgba(colorTheme.accent, 0.2) : hexToRgba(colorTheme.accent, 0.24);
  let activeKey = colorTheme.id as string;

  if (applySeasonalPalette && seasonal) {
    accent = seasonal.accent;
    accentHover = seasonal.accentHover;
    accentSoft = seasonal.accentSoft;
    bg = isLight ? seasonal.bgLight : seasonal.bgDark;
    panel = isLight ? seasonal.panelLight : seasonal.panelDark;
    card = isLight ? '#ffffff' : shiftHex(seasonal.panelDark, 8);
    well = isLight ? shiftHex(seasonal.bgLight, -7) : shiftHex(seasonal.bgDark, 10);
    border = hexToRgba(seasonal.accent, isLight ? 0.24 : 0.3);
    activeKey = `seasonal-${seasonal.id}`;
  } else if (useCustom && custom) {
    accent = normalizeHex(custom.accent, colorTheme.accent);
    accentHover = shiftHex(accent, -24);
    accentSoft = hexToRgba(accent, 0.16);
    bg = normalizeHex(custom.bg, isLight ? colorTheme.bgLight : colorTheme.bgDark);
    panel = normalizeHex(custom.panel, isLight ? colorTheme.panelLight : colorTheme.panelDark);
    card = normalizeHex(custom.card || panel, panel);
    well = isLight ? shiftHex(bg, -8) : shiftHex(bg, 12);
    border = hexToRgba(accent, isLight ? 0.25 : 0.32);
    activeKey = 'custom';
  } else if (colorTheme.id !== 'corporativo') {
    // Rich unmistakable tinted card/well/border for all 9 non-default color themes
    card = isLight ? '#ffffff' : shiftHex(colorTheme.panelDark, 6);
    well = isLight ? shiftHex(colorTheme.bgLight, -5) : shiftHex(colorTheme.bgDark, 9);
    border = hexToRgba(colorTheme.accent, isLight ? 0.2 : 0.26);
  } else {
    border = isLight ? '#e2e8f0' : '#1e293b';
  }

  const radiusVal =
    custom?.radius === 'sharp' ? '0.5rem' : custom?.radius === 'pill' ? '1.5rem' : '1rem';

  const intensity: 'suave' | 'vivido' = options?.seasonalIntensity === 'suave' ? 'suave' : 'vivido';
  const canvasBg = seasonal ? (isLight ? seasonal.backdropLight : seasonal.backdropDark) : 'none';
  const hasSeasonalBg = Boolean(seasonal && !useCustom);

  root.classList.toggle('dark', !isLight);
  root.style.colorScheme = isLight ? 'light' : 'dark';
  root.dataset.colorTheme = activeKey;
  root.dataset.seasonalTheme = seasonal?.id || 'none';
  root.dataset.seasonalColors = applySeasonalPalette ? 'on' : 'off';
  root.dataset.seasonalBg = hasSeasonalBg ? 'on' : 'off';
  root.dataset.seasonalIntensity = intensity;

  root.style.setProperty('--erp-accent', accent);
  root.style.setProperty('--cistek-accent', accent);
  root.style.setProperty('--cistek-accent-hover', accentHover);
  root.style.setProperty('--cistek-accent-soft', accentSoft);
  root.style.setProperty('--cistek-bg', bg);
  root.style.setProperty('--cistek-panel', panel);
  root.style.setProperty('--cistek-card', card);
  root.style.setProperty('--cistek-well', well);
  root.style.setProperty('--cistek-border', border);
  root.style.setProperty('--cistek-radius', radiusVal);
  root.style.setProperty('--cistek-canvas-bg', canvasBg);

  // Sync Android Chrome/PWA theme-color & native Capacitor Android system bars
  syncAndroidAndMetaTheme(bg, panel, isLight);

  // Persist last resolved theme so Android/PC opens directly in the user's theme with zero flash
  try {
    localStorage.setItem(
      THEME_CACHE_KEY,
      JSON.stringify({
        isLight,
        modePref: options?.modePref || mode,
        activeKey,
        seasonalId: seasonal?.id || 'none',
        seasonalColors: applySeasonalPalette ? 'on' : 'off',
        seasonalBg: hasSeasonalBg ? 'on' : 'off',
        seasonalIntensity: intensity,
        canvasBg,
        accent,
        accentHover,
        accentSoft,
        bg,
        panel,
        card,
        well,
        border,
        radiusVal,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export type FontFamilyId = 'jakarta' | 'inter' | 'poppins' | 'atkinson' | 'serif' | 'mono';
export type FontScaleId = 'normal' | 'grande' | 'extra_grande';

const TYPOGRAPHY_CACHE_KEY = 'cistek_last_typography';

export const FONT_FAMILY_OPTIONS: Array<{
  id: FontFamilyId;
  nombre: string;
  descripcion: string;
  stack: string;
  sample: string;
}> = [
  {
    id: 'jakarta',
    nombre: 'Plus Jakarta Sans',
    descripcion: 'Original moderna y equilibrada',
    stack: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    sample: 'Aa Bb 123',
  },
  {
    id: 'inter',
    nombre: 'Inter',
    descripcion: 'Muy limpia para tablas y cifras',
    stack: "'Inter', system-ui, -apple-system, sans-serif",
    sample: 'Aa Bb 123',
  },
  {
    id: 'poppins',
    nombre: 'Poppins',
    descripcion: 'Geométrica amigable y clara',
    stack: "'Poppins', system-ui, -apple-system, sans-serif",
    sample: 'Aa Bb 123',
  },
  {
    id: 'atkinson',
    nombre: 'Atkinson (Alta Lectura)',
    descripcion: 'Diseñada para facilitar la lectura',
    stack: "'Atkinson Hyperlegible', system-ui, -apple-system, sans-serif",
    sample: 'Aa Bb 123',
  },
  {
    id: 'serif',
    nombre: 'Merriweather Clásica',
    descripcion: 'Serif elegante de alto contraste',
    stack: "'Merriweather', Georgia, serif",
    sample: 'Aa Bb 123',
  },
  {
    id: 'mono',
    nombre: 'JetBrains Mono',
    descripcion: 'Técnica espaciada para códigos',
    stack: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
    sample: 'Aa Bb 123',
  },
];

export const FONT_SCALE_OPTIONS: Array<{
  id: FontScaleId;
  nombre: string;
  detalle: string;
  px: string;
}> = [
  { id: 'normal', nombre: 'Normal', detalle: 'Tamaño original', px: '100%' },
  { id: 'grande', nombre: 'Grande', detalle: 'Más fácil de leer', px: '110%' },
  { id: 'extra_grande', nombre: 'Extra Grande', detalle: 'Alta legibilidad', px: '119%' },
];

export function applyTypographyToDocument(
  fontId?: string,
  fontScale?: FontScaleId | string
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const matchedFont =
    FONT_FAMILY_OPTIONS.find((f) => f.id === fontId) || FONT_FAMILY_OPTIONS[0];
  const resolvedScale: FontScaleId =
    fontScale === 'grande' || fontScale === 'extra_grande' ? fontScale : 'normal';
  root.style.setProperty('--font-sans', matchedFont.stack);
  root.dataset.fontFamily = matchedFont.id;
  root.dataset.fontScale = resolvedScale;
  try {
    localStorage.setItem(
      TYPOGRAPHY_CACHE_KEY,
      JSON.stringify({ font: matchedFont.id, scale: resolvedScale })
    );
  } catch {
    // Ignore storage errors
  }
}

export function applyCachedThemeEarly(): void {
  try {
    const typoRaw = localStorage.getItem(TYPOGRAPHY_CACHE_KEY);
    if (typoRaw) {
      const t = JSON.parse(typoRaw) as { font?: string; scale?: string };
      applyTypographyToDocument(t?.font, t?.scale);
    }
  } catch {
    // Ignore corrupted typography cache
  }
  try {
    const raw = localStorage.getItem(THEME_CACHE_KEY);
    if (!raw) return;
    const c = JSON.parse(raw) as Record<string, unknown>;
    if (!c || typeof c !== 'object') return;
    const root = document.documentElement;
    const modePref = c.modePref === 'auto' || c.modePref === 'light' || c.modePref === 'dark' ? c.modePref : undefined;
    const isLight = modePref === 'auto' ? !getSystemPrefersDark() : Boolean(c.isLight);
    root.classList.toggle('dark', !isLight);
    root.style.colorScheme = isLight ? 'light' : 'dark';
    if (typeof c.activeKey === 'string') root.dataset.colorTheme = c.activeKey;
    if (typeof c.seasonalId === 'string') root.dataset.seasonalTheme = c.seasonalId;
    if (typeof c.seasonalColors === 'string') root.dataset.seasonalColors = c.seasonalColors;
    if (typeof c.seasonalBg === 'string') root.dataset.seasonalBg = c.seasonalBg;
    if (typeof c.seasonalIntensity === 'string') root.dataset.seasonalIntensity = c.seasonalIntensity;
    const vars: Array<[string, string]> = [
      ['--erp-accent', 'accent'],
      ['--cistek-accent', 'accent'],
      ['--cistek-accent-hover', 'accentHover'],
      ['--cistek-accent-soft', 'accentSoft'],
      ['--cistek-bg', 'bg'],
      ['--cistek-panel', 'panel'],
      ['--cistek-card', 'card'],
      ['--cistek-well', 'well'],
      ['--cistek-border', 'border'],
      ['--cistek-radius', 'radiusVal'],
      ['--cistek-canvas-bg', 'canvasBg'],
    ];
    for (const [cssVar, key] of vars) {
      const val = c[key];
      if (typeof val === 'string' && val) {
        root.style.setProperty(cssVar, val);
      }
    }
    if (typeof c.bg === 'string' && typeof c.panel === 'string') {
      syncAndroidAndMetaTheme(c.bg, c.panel, isLight);
    }
  } catch {
    // Ignore corrupted cache
  }
}
