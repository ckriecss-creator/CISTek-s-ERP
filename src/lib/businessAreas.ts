import type { CustomAreaDef } from '../types/erp';

export const PRESET_EXTRA_AREAS: CustomAreaDef[] = [
  {
    id: 'cyber',
    nombre: 'Cyber / PCs',
    descripcion: 'Control de estaciones de cómputo, tiempos por hora, copias e impresiones.',
    icon: 'monitor',
    monto: 299,
    pagado: true,
    activa: true,
  },
  {
    id: 'videojuegos',
    nombre: 'Videojuegos / Consolas',
    descripcion: 'Gestión de salas gamer, consolas por tiempo, torneos y snacks.',
    icon: 'gamepad',
    monto: 299,
    pagado: true,
    activa: true,
  },
  {
    id: 'servicios_taller',
    nombre: 'Taller / Reparaciones',
    descripcion: 'Recepción de equipos, órdenes de servicio, garantías y refacciones.',
    icon: 'wrench',
    monto: 299,
    pagado: true,
    activa: true,
  },
];

export function slugifyAreaId(raw: string): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return clean || `area_${Date.now().toString(36)}`;
}

export function getActiveAreasSummary(params: {
  tienda?: boolean;
  restaurante?: boolean;
  gimnasio?: boolean;
  extras?: CustomAreaDef[];
}): string {
  const parts: string[] = [];
  if (params.tienda) parts.push('Tienda');
  if (params.restaurante) parts.push('Rest.');
  if (params.gimnasio) parts.push('Gimnasio');
  for (const area of params.extras || []) {
    if (area.activa && area.nombre?.trim()) parts.push(area.nombre.trim());
  }
  return parts.length > 0 ? parts.join(' + ') : 'Tienda POS';
}
