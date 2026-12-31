export type PeriodFilterMode = 'todos' | 'dia' | 'semana' | 'mes';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function getCurrentMonthIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

/** ISO week string YYYY-Www for a given local Date */
export function getIsoWeekString(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNum = d.getDay() || 7;
  d.setDate(d.getDate() + 4 - dayNum);
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getFullYear()}-W${pad2(weekNo)}`;
}

export function getCurrentWeekIso(): string {
  return getIsoWeekString(new Date());
}

/** Returns Monday–Sunday YYYY-MM-DD bounds for an ISO week string YYYY-Www */
export function getWeekBounds(weekIso: string): { start: string; end: string } | null {
  const m = /^(\d{4})-W(\d{2})$/.exec((weekIso || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (!Number.isFinite(year) || !Number.isFinite(week) || week < 1 || week > 53) return null;
  const jan4 = new Date(year, 0, 4);
  const jan4Day = jan4.getDay() || 7;
  const monday = new Date(year, 0, 4 - jan4Day + 1 + (week - 1) * 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const fmt = (dt: Date) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  return { start: fmt(monday), end: fmt(sunday) };
}

/** Extracts YYYY-MM-DD from an explicit `fecha` field or a `fecha_hora` string */
export function extractEntryDate(fecha?: string, fechaHora?: string): string {
  if (fecha && /^\d{4}-\d{2}-\d{2}/.test(fecha)) {
    return fecha.slice(0, 10);
  }
  const raw = String(fechaHora || '').trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(raw);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  return '';
}

export function matchesPeriodFilter(
  entryDate: string,
  mode: PeriodFilterMode,
  selectedDay: string,
  selectedWeek: string,
  selectedMonth: string
): boolean {
  if (mode === 'todos') return true;
  if (!entryDate) return false;
  if (mode === 'dia') {
    return !selectedDay || entryDate === selectedDay;
  }
  if (mode === 'mes') {
    return !selectedMonth || entryDate.startsWith(selectedMonth);
  }
  if (mode === 'semana') {
    const bounds = getWeekBounds(selectedWeek);
    if (!bounds) return true;
    return entryDate >= bounds.start && entryDate <= bounds.end;
  }
  return true;
}

const WEEKDAY_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

const MONTH_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function formatDayHeadingEs(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!m) return isoDate || 'Sin fecha';
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = getTodayIso();
  const label = `${WEEKDAY_ES[dt.getDay()]} ${dt.getDate()} de ${MONTH_ES[dt.getMonth()]} de ${dt.getFullYear()}`;
  return isoDate === today ? `Hoy · ${label}` : label;
}

export function shiftMonthIso(monthIso: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthIso || '');
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : new Date();
  base.setMonth(base.getMonth() + delta);
  return `${base.getFullYear()}-${pad2(base.getMonth() + 1)}`;
}

export function shiftWeekIso(weekIso: string, deltaWeeks: number): string {
  const bounds = getWeekBounds(weekIso);
  if (!bounds) return getCurrentWeekIso();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bounds.start)!;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaWeeks * 7);
  return getIsoWeekString(d);
}

export function shiftDayIso(dayIso: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayIso || '');
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + deltaDays);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
