export type CalendarThemeId =
  | 'auto'
  | 'clasico'
  | 'feriados_mx'
  | 'primavera'
  | 'verano'
  | 'otono'
  | 'invierno'
  | 'nocturno_aurora'
  | 'minimal_papel'
  | 'festivo_dorado';

export interface MexicanHoliday {
  id: string;
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
  day: number;
  title: string;
  shortTitle: string;
  emoji: string;
  category: 'civica' | 'festiva' | 'familia' | 'estacion';
  description: string;
  badgeClass: string;
}

export interface CalendarAestheticPreset {
  id: Exclude<CalendarThemeId, 'auto'>;
  name: string;
  subtitle: string;
  emoji: string;
  isDarkSurface?: boolean;
  swatchClass: string;
  bannerClass: string;
  bannerTextClass: string;
  bannerSubTextClass: string;
  bannerControlClass: string;
  bannerChipClass: string;
  bannerButtonClass: string;
  gridWrapperClass: string;
  weekdayClass: string;
  dayCellClass: string;
  dayNumberClass: string;
  todayCellClass: string;
  todayNumberClass: string;
  decorativeOverlay: string; // CSS background-image radial pattern
  cornerMotif: string; // subtle watermark emoji/text
}

export interface CalendarThemeOption {
  id: CalendarThemeId;
  name: string;
  subtitle: string;
  emoji: string;
  swatchClass: string;
}

/**
 * Computes the 3rd Sunday of June (Día del Padre in Mexico) for any year.
 */
function getThirdSundayOfJune(year: number): number {
  const june1Day = new Date(year, 5, 1).getDay(); // 0 = Sunday
  const firstSunday = june1Day === 0 ? 1 : 8 - june1Day;
  return firstSunday + 14;
}

const BADGE_CLASSES: Record<MexicanHoliday['category'], string> = {
  civica:
    'bg-emerald-600/15 text-emerald-900 border-emerald-600/35 dark:bg-emerald-500/25 dark:text-emerald-100 dark:border-emerald-400/40',
  festiva:
    'bg-rose-600/15 text-rose-900 border-rose-600/35 dark:bg-rose-500/25 dark:text-rose-100 dark:border-rose-400/40',
  familia:
    'bg-amber-500/20 text-amber-950 border-amber-600/40 dark:bg-amber-500/25 dark:text-amber-100 dark:border-amber-400/40',
  estacion:
    'bg-sky-600/15 text-sky-900 border-sky-600/35 dark:bg-sky-500/25 dark:text-sky-100 dark:border-sky-400/40',
};

const DARK_SURFACE_BADGE_CLASSES: Record<MexicanHoliday['category'], string> = {
  civica: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/40',
  festiva: 'bg-rose-500/25 text-rose-100 border-rose-400/40',
  familia: 'bg-amber-500/25 text-amber-100 border-amber-400/40',
  estacion: 'bg-sky-500/25 text-sky-100 border-sky-400/40',
};

export function getHolidayBadgeClass(
  holiday: MexicanHoliday,
  isDarkSurface?: boolean
): string {
  return isDarkSurface
    ? DARK_SURFACE_BADGE_CLASSES[holiday.category]
    : holiday.badgeClass;
}

export function getMexicanHolidaysForYear(year: number): MexicanHoliday[] {
  const fathersDay = getThirdSundayOfJune(year);
  return [
    {
      id: 'anio-nuevo',
      month: 0,
      day: 1,
      title: 'Año Nuevo',
      shortTitle: 'Año Nuevo',
      emoji: '🎆',
      category: 'festiva',
      description: 'Inicio de un nuevo año y día de descanso obligatorio en México.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'reyes',
      month: 0,
      day: 6,
      title: 'Día de Reyes',
      shortTitle: 'Reyes',
      emoji: '👑',
      category: 'familia',
      description: 'Tradicional Rosca de Reyes y celebración familiar en México.',
      badgeClass: BADGE_CLASSES.familia,
    },
    {
      id: 'constitucion',
      month: 1,
      day: 5,
      title: 'Día de la Constitución Mexicana',
      shortTitle: 'Constitución',
      emoji: '📜',
      category: 'civica',
      description: 'Aniversario de la promulgación de la Constitución Política de 1917.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'san-valentin',
      month: 1,
      day: 14,
      title: 'Día del Amor y la Amistad',
      shortTitle: 'Amor y Amistad',
      emoji: '❤️',
      category: 'festiva',
      description: 'Celebración del cariño, la amistad y el compañerismo.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'bandera',
      month: 1,
      day: 24,
      title: 'Día de la Bandera de México',
      shortTitle: 'Día Bandera',
      emoji: '🇲🇽',
      category: 'civica',
      description: 'Conmemoración nacional al lábaro patrio mexicano.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'juarez-primavera',
      month: 2,
      day: 21,
      title: 'Natalicio de Benito Juárez e Inicio de Primavera',
      shortTitle: 'Primavera / Juárez',
      emoji: '🌸',
      category: 'estacion',
      description: 'Fecha cívica nacional y equinoccio de primavera en el hemisferio norte.',
      badgeClass: BADGE_CLASSES.estacion,
    },
    {
      id: 'nino',
      month: 3,
      day: 30,
      title: 'Día del Niño',
      shortTitle: 'Día del Niño',
      emoji: '🎈',
      category: 'familia',
      description: 'Celebración mexicana dedicada a las niñas y los niños.',
      badgeClass: BADGE_CLASSES.familia,
    },
    {
      id: 'trabajo',
      month: 4,
      day: 1,
      title: 'Día del Trabajo',
      shortTitle: 'Día Trabajo',
      emoji: '🛠️',
      category: 'civica',
      description: 'Día Internacional del Trabajo, descanso obligatorio en México.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'puebla',
      month: 4,
      day: 5,
      title: 'Batalla de Puebla',
      shortTitle: '5 de Mayo',
      emoji: '🇲🇽',
      category: 'civica',
      description: 'Conmemoración de la victoria del Ejército Mexicano en Puebla (1862).',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'madres',
      month: 4,
      day: 10,
      title: 'Día de las Madres',
      shortTitle: 'Día Madres',
      emoji: '💐',
      category: 'familia',
      description: 'Celebración especial en honor a todas las mamás de México.',
      badgeClass: BADGE_CLASSES.familia,
    },
    {
      id: 'maestro',
      month: 4,
      day: 15,
      title: 'Día del Maestro',
      shortTitle: 'Día Maestro',
      emoji: '📚',
      category: 'familia',
      description: 'Reconocimiento a la labor de las maestras y maestros.',
      badgeClass: BADGE_CLASSES.familia,
    },
    {
      id: 'padre',
      month: 5,
      day: fathersDay,
      title: 'Día del Padre',
      shortTitle: 'Día del Padre',
      emoji: '👔',
      category: 'familia',
      description: 'Tercer domingo de junio dedicado a celebrar a todos los papás.',
      badgeClass: BADGE_CLASSES.familia,
    },
    {
      id: 'verano',
      month: 5,
      day: 21,
      title: 'Inicio del Verano',
      shortTitle: 'Verano',
      emoji: '☀️',
      category: 'estacion',
      description: 'Solsticio de verano: el día más largo del año.',
      badgeClass: BADGE_CLASSES.estacion,
    },
    {
      id: 'abuelo',
      month: 7,
      day: 28,
      title: 'Día del Abuelo',
      shortTitle: 'Día Abuelo',
      emoji: '🤍',
      category: 'familia',
      description: 'Celebración mexicana en honor a las abuelas y abuelos.',
      badgeClass: BADGE_CLASSES.familia,
    },
    {
      id: 'grito',
      month: 8,
      day: 15,
      title: 'Grito de Independencia',
      shortTitle: 'El Grito',
      emoji: '🎉',
      category: 'civica',
      description: 'Noche mexicana que conmemora el Grito de Dolores de 1810.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'independencia',
      month: 8,
      day: 16,
      title: 'Día de la Independencia de México',
      shortTitle: 'Independencia',
      emoji: '🇲🇽',
      category: 'civica',
      description: 'Aniversario del inicio de la Independencia de México. Descanso obligatorio.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'otono',
      month: 8,
      day: 22,
      title: 'Inicio del Otoño',
      shortTitle: 'Otoño',
      emoji: '🍂',
      category: 'estacion',
      description: 'Equinoccio de otoño: llegan tonos cálidos y días más frescos.',
      badgeClass: BADGE_CLASSES.estacion,
    },
    {
      id: 'raza',
      month: 9,
      day: 12,
      title: 'Día de la Raza',
      shortTitle: '12 de Oct',
      emoji: '🌎',
      category: 'civica',
      description: 'Conmemoración del encuentro cultural entre América y Europa.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'muertos-1',
      month: 10,
      day: 1,
      title: 'Día de Muertos (Todos los Santos)',
      shortTitle: 'Todos Santos',
      emoji: '🌼',
      category: 'festiva',
      description: 'Tradición mexicana dedicada a los niños difuntos y ofrendas de cempasúchil.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'muertos-2',
      month: 10,
      day: 2,
      title: 'Día de Muertos (Fieles Difuntos)',
      shortTitle: 'Día Muertos',
      emoji: '💀',
      category: 'festiva',
      description: 'Patrimonio cultural mexicano con altares, velas y flor de cempasúchil.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'revolucion',
      month: 10,
      day: 20,
      title: 'Día de la Revolución Mexicana',
      shortTitle: 'Revolución',
      emoji: '🇲🇽',
      category: 'civica',
      description: 'Aniversario del inicio de la Revolución Mexicana de 1910.',
      badgeClass: BADGE_CLASSES.civica,
    },
    {
      id: 'guadalupe',
      month: 11,
      day: 12,
      title: 'Día de la Virgen de Guadalupe',
      shortTitle: '12 de Dic',
      emoji: '🕯️',
      category: 'festiva',
      description: 'Celebración tradicional de gran arraigo en todo México.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'invierno',
      month: 11,
      day: 21,
      title: 'Inicio del Invierno',
      shortTitle: 'Invierno',
      emoji: '❄️',
      category: 'estacion',
      description: 'Solsticio de invierno: la noche más larga del año.',
      badgeClass: BADGE_CLASSES.estacion,
    },
    {
      id: 'nochebuena',
      month: 11,
      day: 24,
      title: 'Nochebuena',
      shortTitle: 'Nochebuena',
      emoji: '🎄',
      category: 'festiva',
      description: 'Víspera de Navidad y reunión familiar.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'navidad',
      month: 11,
      day: 25,
      title: 'Navidad',
      shortTitle: 'Navidad',
      emoji: '🎁',
      category: 'festiva',
      description: 'Celebración navideña y día de descanso obligatorio en México.',
      badgeClass: BADGE_CLASSES.festiva,
    },
    {
      id: 'fin-anio',
      month: 11,
      day: 31,
      title: 'Fin de Año',
      shortTitle: 'Fin de Año',
      emoji: '🥂',
      category: 'festiva',
      description: 'Último día del año. ¡Felices fiestas!',
      badgeClass: BADGE_CLASSES.festiva,
    },
  ];
}

export function getMexicanHolidaysForMonth(year: number, month: number): MexicanHoliday[] {
  return getMexicanHolidaysForYear(year).filter((h) => h.month === month);
}

export const CALENDAR_AESTHETIC_PRESETS: Record<
  Exclude<CalendarThemeId, 'auto'>,
  CalendarAestheticPreset
> = {
  clasico: {
    id: 'clasico',
    name: 'Clásico Corporativo',
    subtitle: 'Limpio, profesional y enfocado en productividad.',
    emoji: '📅',
    swatchClass: 'bg-gradient-to-br from-slate-700 via-blue-700 to-indigo-800',
    bannerClass:
      'border-slate-300 bg-gradient-to-r from-white via-slate-50 to-blue-50 dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/70',
    bannerTextClass: 'text-slate-900 dark:text-white',
    bannerSubTextClass: 'text-slate-600 dark:text-slate-300',
    bannerControlClass:
      'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
    bannerChipClass:
      'border-slate-300/90 bg-white/90 text-slate-800 hover:bg-white dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700',
    bannerButtonClass: 'bg-blue-600 text-white hover:bg-blue-700',
    gridWrapperClass:
      'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100',
    weekdayClass: 'text-slate-600 dark:text-slate-300',
    dayCellClass:
      'border-slate-200 bg-slate-50/80 hover:border-blue-500 dark:border-slate-800 dark:bg-slate-950/60',
    dayNumberClass: 'text-slate-800 dark:text-slate-100',
    todayCellClass:
      'border-blue-600 bg-blue-50 ring-1 ring-blue-500/35 dark:border-blue-400 dark:bg-blue-950/45',
    todayNumberClass: 'text-blue-700 dark:text-blue-300',
    decorativeOverlay: 'none',
    cornerMotif: '',
  },
  feriados_mx: {
    id: 'feriados_mx',
    name: 'Feriados de México',
    subtitle: 'Acentos patrios verde, blanco y rojo con brillo festivo.',
    emoji: '🇲🇽',
    swatchClass: 'bg-gradient-to-r from-emerald-700 via-white to-red-700',
    bannerClass:
      'border-emerald-700/50 bg-gradient-to-r from-emerald-900 via-emerald-800 to-red-800 shadow-sm',
    bannerTextClass: 'text-white',
    bannerSubTextClass: 'text-emerald-100',
    bannerControlClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerChipClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerButtonClass: 'bg-white text-emerald-950 hover:bg-emerald-50',
    gridWrapperClass:
      'border-emerald-500/35 bg-gradient-to-br from-emerald-50/80 via-white to-red-50/70 text-slate-900 dark:border-emerald-700/50 dark:from-emerald-950/45 dark:via-slate-900 dark:to-red-950/35 dark:text-slate-100',
    weekdayClass: 'text-emerald-900 dark:text-emerald-200',
    dayCellClass:
      'border-emerald-200 bg-white/95 hover:border-red-500 dark:border-emerald-900/60 dark:bg-slate-950/75',
    dayNumberClass: 'text-slate-900 dark:text-emerald-50',
    todayCellClass:
      'border-red-600 bg-emerald-50 ring-2 ring-emerald-500/35 dark:border-red-400 dark:bg-emerald-950/55',
    todayNumberClass: 'text-red-700 dark:text-red-300',
    decorativeOverlay:
      'radial-gradient(circle at 85% 18%, rgba(255,255,255,0.16) 0, transparent 36%), radial-gradient(circle at 12% 85%, rgba(250,204,21,0.14) 0, transparent 35%)',
    cornerMotif: '🇲🇽',
  },
  primavera: {
    id: 'primavera',
    name: 'Primavera Floral',
    subtitle: 'Verde fresco, rosa cerezo y luz de jardín.',
    emoji: '🌸',
    swatchClass: 'bg-gradient-to-br from-emerald-500 via-teal-500 to-rose-400',
    bannerClass:
      'border-emerald-700/40 bg-gradient-to-r from-emerald-800 via-teal-700 to-rose-700 shadow-sm',
    bannerTextClass: 'text-white',
    bannerSubTextClass: 'text-emerald-50',
    bannerControlClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerChipClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerButtonClass: 'bg-white text-emerald-950 hover:bg-emerald-50',
    gridWrapperClass:
      'border-pink-300/80 bg-gradient-to-br from-emerald-50/80 via-white to-pink-50/80 text-slate-900 dark:border-pink-800/50 dark:from-emerald-950/35 dark:via-slate-900 dark:to-pink-950/35 dark:text-slate-100',
    weekdayClass: 'text-emerald-900 dark:text-pink-200',
    dayCellClass:
      'border-pink-200 bg-white/95 hover:border-pink-500 dark:border-emerald-900/55 dark:bg-slate-950/75',
    dayNumberClass: 'text-slate-900 dark:text-pink-50',
    todayCellClass:
      'border-pink-600 bg-pink-50 ring-2 ring-emerald-500/35 dark:border-pink-400 dark:bg-pink-950/50',
    todayNumberClass: 'text-pink-700 dark:text-pink-200',
    decorativeOverlay:
      'radial-gradient(circle at 15% 20%, rgba(255,255,255,0.18) 0, transparent 28%), radial-gradient(circle at 82% 75%, rgba(253,186,116,0.18) 0, transparent 35%)',
    cornerMotif: '🌸',
  },
  verano: {
    id: 'verano',
    name: 'Verano Tropical',
    subtitle: 'Turquesa costero, coral vibrante y sol cálido.',
    emoji: '☀️',
    swatchClass: 'bg-gradient-to-br from-cyan-500 via-sky-600 to-amber-500',
    bannerClass:
      'border-cyan-700/40 bg-gradient-to-r from-cyan-900 via-sky-800 to-amber-700 shadow-sm',
    bannerTextClass: 'text-white',
    bannerSubTextClass: 'text-cyan-50',
    bannerControlClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerChipClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerButtonClass: 'bg-white text-cyan-950 hover:bg-amber-50',
    gridWrapperClass:
      'border-cyan-300/80 bg-gradient-to-br from-cyan-50/80 via-white to-amber-50/70 text-slate-900 dark:border-cyan-800/50 dark:from-cyan-950/35 dark:via-slate-900 dark:to-amber-950/30 dark:text-slate-100',
    weekdayClass: 'text-cyan-900 dark:text-cyan-200',
    dayCellClass:
      'border-cyan-200 bg-white/95 hover:border-amber-500 dark:border-cyan-900/55 dark:bg-slate-950/75',
    dayNumberClass: 'text-slate-900 dark:text-cyan-50',
    todayCellClass:
      'border-amber-600 bg-amber-50 ring-2 ring-cyan-500/40 dark:border-amber-400 dark:bg-amber-950/45',
    todayNumberClass: 'text-amber-800 dark:text-amber-200',
    decorativeOverlay:
      'radial-gradient(circle at 90% 15%, rgba(254,240,138,0.22) 0, transparent 32%), radial-gradient(circle at 10% 80%, rgba(103,232,249,0.18) 0, transparent 36%)',
    cornerMotif: '☀️',
  },
  otono: {
    id: 'otono',
    name: 'Otoño Cálido',
    subtitle: 'Ámbar, cempasúchil, terracota y atardecer dorado.',
    emoji: '🍂',
    swatchClass: 'bg-gradient-to-br from-amber-500 via-orange-600 to-rose-800',
    bannerClass:
      'border-orange-700/45 bg-gradient-to-r from-amber-800 via-orange-800 to-rose-900 shadow-sm',
    bannerTextClass: 'text-white',
    bannerSubTextClass: 'text-amber-100',
    bannerControlClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerChipClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerButtonClass: 'bg-amber-50 text-orange-950 hover:bg-white',
    gridWrapperClass:
      'border-amber-300/80 bg-gradient-to-br from-amber-50/85 via-orange-50/50 to-rose-50/60 text-slate-900 dark:border-orange-800/50 dark:from-amber-950/35 dark:via-slate-900 dark:to-rose-950/35 dark:text-slate-100',
    weekdayClass: 'text-orange-900 dark:text-amber-200',
    dayCellClass:
      'border-amber-200 bg-white/95 hover:border-orange-500 dark:border-orange-900/55 dark:bg-slate-950/75',
    dayNumberClass: 'text-slate-900 dark:text-amber-50',
    todayCellClass:
      'border-orange-600 bg-amber-100/90 ring-2 ring-orange-500/35 dark:border-amber-400 dark:bg-orange-950/55',
    todayNumberClass: 'text-orange-900 dark:text-amber-200',
    decorativeOverlay:
      'radial-gradient(circle at 80% 25%, rgba(253,224,71,0.18) 0, transparent 30%), radial-gradient(circle at 18% 82%, rgba(251,146,60,0.16) 0, transparent 34%)',
    cornerMotif: '🍂',
  },
  invierno: {
    id: 'invierno',
    name: 'Invierno Polar',
    subtitle: 'Azul glaciar, plata suave y calma invernal.',
    emoji: '❄️',
    swatchClass: 'bg-gradient-to-br from-slate-800 via-sky-700 to-indigo-400',
    bannerClass:
      'border-sky-600/40 bg-gradient-to-r from-slate-900 via-sky-900 to-indigo-900 shadow-sm',
    bannerTextClass: 'text-white',
    bannerSubTextClass: 'text-sky-100',
    bannerControlClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerChipClass:
      'border-white/30 bg-black/25 text-white hover:bg-black/40',
    bannerButtonClass: 'bg-white text-slate-900 hover:bg-sky-50',
    gridWrapperClass:
      'border-sky-300/80 bg-gradient-to-br from-sky-50/85 via-slate-50 to-indigo-50/70 text-slate-900 dark:border-sky-800/50 dark:from-slate-900 dark:via-sky-950/45 dark:to-indigo-950/45 dark:text-slate-100',
    weekdayClass: 'text-sky-900 dark:text-sky-200',
    dayCellClass:
      'border-sky-200 bg-white/95 hover:border-sky-500 dark:border-sky-900/55 dark:bg-slate-950/75',
    dayNumberClass: 'text-slate-900 dark:text-sky-50',
    todayCellClass:
      'border-sky-600 bg-sky-100/90 ring-2 ring-indigo-500/35 dark:border-sky-400 dark:bg-sky-950/60',
    todayNumberClass: 'text-sky-900 dark:text-sky-200',
    decorativeOverlay:
      'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.2) 0, transparent 22%), radial-gradient(circle at 86% 70%, rgba(186,230,253,0.18) 0, transparent 34%)',
    cornerMotif: '❄️',
  },
  nocturno_aurora: {
    id: 'nocturno_aurora',
    name: 'Aurora Nocturna',
    subtitle: 'Índigo profundo con destellos esmeralda y cian.',
    emoji: '🌌',
    isDarkSurface: true,
    swatchClass: 'bg-gradient-to-br from-slate-950 via-indigo-900 to-emerald-500',
    bannerClass:
      'border-indigo-500/50 bg-gradient-to-r from-slate-950 via-indigo-950 to-teal-950 shadow-sm',
    bannerTextClass: 'text-white',
    bannerSubTextClass: 'text-teal-200',
    bannerControlClass:
      'border-white/25 bg-white/10 text-white hover:bg-white/20',
    bannerChipClass:
      'border-teal-300/30 bg-black/35 text-teal-100 hover:bg-black/50',
    bannerButtonClass: 'bg-emerald-400 text-slate-950 hover:bg-emerald-300',
    gridWrapperClass:
      'border-indigo-500/40 bg-gradient-to-br from-slate-950 via-indigo-950/95 to-slate-900 text-slate-100',
    weekdayClass: 'text-teal-200',
    dayCellClass:
      'border-indigo-800/80 bg-slate-900/90 text-slate-100 hover:border-emerald-400',
    dayNumberClass: 'text-slate-100',
    todayCellClass:
      'border-emerald-400 bg-emerald-950/75 text-white ring-2 ring-emerald-400/40',
    todayNumberClass: 'text-emerald-300',
    decorativeOverlay:
      'radial-gradient(circle at 75% 15%, rgba(52,211,153,0.2) 0, transparent 35%), radial-gradient(circle at 20% 85%, rgba(99,102,241,0.26) 0, transparent 40%)',
    cornerMotif: '🌌',
  },
  minimal_papel: {
    id: 'minimal_papel',
    name: 'Papel Minimalista',
    subtitle: 'Estilo agenda impresa en tono crema cálido y tinta.',
    emoji: '📖',
    swatchClass: 'bg-gradient-to-br from-stone-100 via-amber-50 to-stone-300',
    bannerClass:
      'border-stone-300 bg-gradient-to-r from-stone-100 via-amber-50 to-stone-200 dark:border-stone-700 dark:from-stone-900 dark:via-stone-900 dark:to-stone-800',
    bannerTextClass: 'text-stone-950 dark:text-stone-100',
    bannerSubTextClass: 'text-stone-700 dark:text-stone-300',
    bannerControlClass:
      'border-stone-400/70 bg-white text-stone-900 hover:bg-stone-100 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700',
    bannerChipClass:
      'border-stone-400/60 bg-white/95 text-stone-900 hover:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100',
    bannerButtonClass:
      'bg-stone-900 text-stone-50 hover:bg-stone-800 dark:bg-amber-300 dark:text-stone-950 dark:hover:bg-amber-200',
    gridWrapperClass:
      'border-stone-300 bg-[#fdfaf3] text-stone-900 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100',
    weekdayClass: 'text-stone-700 dark:text-stone-300',
    dayCellClass:
      'border-stone-300/80 bg-white hover:border-stone-600 dark:border-stone-800 dark:bg-stone-950/75',
    dayNumberClass: 'text-stone-900 dark:text-stone-100',
    todayCellClass:
      'border-stone-900 bg-amber-100 ring-1 ring-stone-800/35 dark:border-amber-400 dark:bg-stone-800',
    todayNumberClass: 'text-stone-950 dark:text-amber-300',
    decorativeOverlay: 'none',
    cornerMotif: '',
  },
  festivo_dorado: {
    id: 'festivo_dorado',
    name: 'Gala Dorada',
    subtitle: 'Grafito elegante con acentos oro para celebraciones.',
    emoji: '✨',
    swatchClass: 'bg-gradient-to-br from-zinc-900 via-amber-600 to-yellow-300',
    bannerClass:
      'border-amber-500/50 bg-gradient-to-r from-zinc-950 via-neutral-900 to-amber-900 shadow-sm',
    bannerTextClass: 'text-amber-50',
    bannerSubTextClass: 'text-amber-200',
    bannerControlClass:
      'border-amber-300/35 bg-black/30 text-amber-50 hover:bg-black/45',
    bannerChipClass:
      'border-amber-300/35 bg-black/30 text-amber-100 hover:bg-black/45',
    bannerButtonClass: 'bg-amber-400 text-zinc-950 hover:bg-amber-300',
    gridWrapperClass:
      'border-amber-400/50 bg-gradient-to-br from-amber-50/60 via-white to-zinc-100/80 text-zinc-900 dark:border-amber-500/35 dark:from-zinc-950 dark:via-zinc-900 dark:to-amber-950/35 dark:text-amber-50',
    weekdayClass: 'text-amber-900 dark:text-amber-300',
    dayCellClass:
      'border-amber-200 bg-white/95 hover:border-amber-600 dark:border-zinc-800 dark:bg-zinc-950/80',
    dayNumberClass: 'text-zinc-900 dark:text-amber-50',
    todayCellClass:
      'border-amber-600 bg-amber-100/80 ring-2 ring-amber-500/40 dark:border-amber-400 dark:bg-amber-950/55',
    todayNumberClass: 'text-amber-900 dark:text-amber-200',
    decorativeOverlay:
      'radial-gradient(circle at 82% 20%, rgba(251,191,36,0.22) 0, transparent 32%), radial-gradient(circle at 12% 85%, rgba(245,158,11,0.16) 0, transparent 32%)',
    cornerMotif: '✨',
  },
};

export const CALENDAR_THEME_OPTIONS: CalendarThemeOption[] = [
  {
    id: 'auto',
    name: 'Automático (México y Estaciones)',
    subtitle: 'Cambia según la estación y fechas especiales del mes.',
    emoji: '🪄',
    swatchClass: 'bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500',
  },
  ...Object.values(CALENDAR_AESTHETIC_PRESETS).map((p) => ({
    id: p.id,
    name: p.name,
    subtitle: p.subtitle,
    emoji: p.emoji,
    swatchClass: p.swatchClass,
  })),
];

export interface ResolvedCalendarAesthetic {
  preset: CalendarAestheticPreset;
  contextLabel: string;
  contextEmoji: string;
  isAuto: boolean;
}

/**
 * Resolves the aesthetic for a given viewed month & year.
 * In 'auto' mode it picks celebratory Mexican or seasonal themes per month!
 */
export function resolveCalendarAesthetic(
  themeId: string | undefined,
  month: number
): ResolvedCalendarAesthetic {
  const safeId = (themeId || 'auto') as CalendarThemeId;
  if (safeId !== 'auto' && safeId in CALENDAR_AESTHETIC_PRESETS) {
    const preset = CALENDAR_AESTHETIC_PRESETS[safeId as Exclude<CalendarThemeId, 'auto'>];
    return {
      preset,
      contextLabel: preset.name,
      contextEmoji: preset.emoji,
      isAuto: false,
    };
  }

  // Automatic seasonal + Mexican festive mapping per month
  if (month === 8) {
    return {
      preset: CALENDAR_AESTHETIC_PRESETS.feriados_mx,
      contextLabel: 'Mes Patrio · Independencia de México',
      contextEmoji: '🇲🇽',
      isAuto: true,
    };
  }
  if (month === 10) {
    return {
      preset: CALENDAR_AESTHETIC_PRESETS.otono,
      contextLabel: 'Otoño · Día de Muertos y Revolución Mexicana',
      contextEmoji: '🌼',
      isAuto: true,
    };
  }
  if (month === 11) {
    return {
      preset: CALENDAR_AESTHETIC_PRESETS.festivo_dorado,
      contextLabel: 'Invierno · Fiestas Decembrinas y Navidad',
      contextEmoji: '🎄',
      isAuto: true,
    };
  }
  if (month === 0 || month === 1) {
    return {
      preset: CALENDAR_AESTHETIC_PRESETS.invierno,
      contextLabel:
        month === 0
          ? 'Invierno · Año Nuevo y Día de Reyes'
          : 'Invierno · Constitución, Bandera y Amistad',
      contextEmoji: month === 0 ? '❄️' : '🇲🇽',
      isAuto: true,
    };
  }
  if (month >= 2 && month <= 4) {
    const label =
      month === 2
        ? 'Primavera · Natalicio de Benito Juárez'
        : month === 3
        ? 'Primavera · Día del Niño'
        : 'Primavera · Día de las Madres y Maestro';
    return {
      preset: CALENDAR_AESTHETIC_PRESETS.primavera,
      contextLabel: label,
      contextEmoji: '🌸',
      isAuto: true,
    };
  }
  if (month >= 5 && month <= 7) {
    const label =
      month === 5
        ? 'Verano · Día del Padre'
        : month === 7
        ? 'Verano · Día del Abuelo'
        : 'Estación de Verano';
    return {
      preset: CALENDAR_AESTHETIC_PRESETS.verano,
      contextLabel: label,
      contextEmoji: '☀️',
      isAuto: true,
    };
  }

  return {
    preset: CALENDAR_AESTHETIC_PRESETS.otono,
    contextLabel: 'Estación de Otoño · Día de la Raza',
    contextEmoji: '🍂',
    isAuto: true,
  };
}

export const CALENDAR_THEME_STORAGE_KEY = 'cistek_calendar_theme';
export const CALENDAR_HOLIDAYS_STORAGE_KEY = 'cistek_calendar_show_holidays';

export function readStoredCalendarTheme(): CalendarThemeId {
  try {
    const v = localStorage.getItem(CALENDAR_THEME_STORAGE_KEY);
    if (v === 'auto' || (v && v in CALENDAR_AESTHETIC_PRESETS)) {
      return v as CalendarThemeId;
    }
  } catch {
    // ignore
  }
  return 'auto';
}

export function readStoredShowHolidays(): boolean {
  try {
    const v = localStorage.getItem(CALENDAR_HOLIDAYS_STORAGE_KEY);
    if (v === 'false') return false;
  } catch {
    // ignore
  }
  return true;
}

export function saveLocalCalendarPrefs(theme: CalendarThemeId, showHolidays: boolean): void {
  try {
    localStorage.setItem(CALENDAR_THEME_STORAGE_KEY, theme);
    localStorage.setItem(CALENDAR_HOLIDAYS_STORAGE_KEY, showHolidays ? 'true' : 'false');
  } catch {
    // ignore
  }
}
