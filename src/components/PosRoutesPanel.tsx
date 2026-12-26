import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ClientItem,
  DeliveryRouteLine,
  DeliveryRouteRecord,
  PosBranchDef,
  PosRegisterDef,
  ProductItem,
  SaleRecord,
  UserRole,
} from '../types/erp';

interface PosRoutesPanelProps {
  routes: DeliveryRouteRecord[];
  inventario: ProductItem[];
  clientes: ClientItem[];
  branches: PosBranchDef[];
  users: Array<{ nombre: string; correo: string; role: UserRole }>;
  username: string;
  role: UserRole;
  canManage: boolean;
  activeRegister: PosRegisterDef | null;
  onRoutesChanged: (next: DeliveryRouteRecord[]) => void;
  onSaleGenerated?: (sale: SaleRecord) => void;
  notify: (title: string, msg: string) => void;
}

export const PosRoutesPanel: React.FC<PosRoutesPanelProps> = ({
  routes,
  inventario,
  clientes,
  branches,
  users,
  username,
  role,
  canManage,
  activeRegister,
  onRoutesChanged,
  onSaleGenerated,
  notify,
}) => {
  const [filterEstado, setFilterEstado] = useState<'Todas' | 'En Ruta' | 'Liquidada' | 'Recibida en Bodega'>('Todas');
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [tipo, setTipo] = useState<'venta_ruta' | 'traslado_bodega'>('venta_ruta');
  const [repartidor, setRepartidor] = useState(username);
  const [vehiculo, setVehiculo] = useState('');
  const [origenBodega, setOrigenBodega] = useState(branches[0]?.nombre || 'Matriz / Bodega Principal');
  const [destinoBodega, setDestinoBodega] = useState(branches[1]?.nombre || '');
  const [clienteRef, setClienteRef] = useState('');
  const [comentario, setComentario] = useState('');
  const [searchProd, setSearchProd] = useState('');
  const [lines, setLines] = useState<DeliveryRouteLine[]>([]);
  const [creating, setCreating] = useState(false);

  // Settle / Confirm modals
  const [settleRoute, setSettleRoute] = useState<DeliveryRouteRecord | null>(null);
  const [soldQtyMap, setSoldQtyMap] = useState<Record<string, string>>({});
  const [settleClient, setSettleClient] = useState('Mostrador');
  const [settleMethod, setSettleMethod] = useState('Efectivo');
  const [settleNotes, setSettleNotes] = useState('');
  const [settling, setSettling] = useState(false);

  const [confirmTransferRoute, setConfirmTransferRoute] = useState<DeliveryRouteRecord | null>(null);
  const [recQtyMap, setRecQtyMap] = useState<Record<string, string>>({});
  const [recNotes, setRecNotes] = useState('');
  const [confirmingTransfer, setConfirmingTransfer] = useState(false);

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const driverOptions = useMemo(() => {
    const names = new Map<string, string>();
    users.forEach((u) => {
      names.set(u.nombre, u.role === 'repartidor' ? `${u.nombre} (Repartidor)` : u.nombre);
    });
    if (!names.has(username)) names.set(username, username);
    return Array.from(names.entries());
  }, [users, username]);

  const filteredRoutes = useMemo(() => {
    const visible =
      role === 'repartidor' && !canManage
        ? routes.filter((r) => r.repartidor.toLowerCase() === username.toLowerCase())
        : routes;
    if (filterEstado === 'Todas') return visible;
    return visible.filter((r) => r.estado === filterEstado);
  }, [routes, filterEstado, role, canManage, username]);

  const stats = useMemo(() => {
    const enRuta = routes.filter((r) => r.estado === 'En Ruta');
    const unidadesFuera = enRuta.reduce(
      (s, r) => s + r.productos.reduce((ps, l) => ps + l.cantidad_enviada, 0),
      0
    );
    const valorEnRuta = enRuta.reduce((s, r) => s + r.total_cargado, 0);
    const liquidadas = routes.filter((r) => r.estado === 'Liquidada').length;
    const traslados = routes.filter((r) => r.tipo === 'traslado_bodega').length;
    return { countEnRuta: enRuta.length, unidadesFuera, valorEnRuta, liquidadas, traslados };
  }, [routes]);

  const prodMatches = useMemo(() => {
    const q = searchProd.trim().toLowerCase();
    if (!q) return [];
    return inventario
      .filter(
        (p) =>
          p.descripcion.toLowerCase().includes(q) ||
          p.codigo.toLowerCase().includes(q) ||
          (p.codigos || []).some((c) => c.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [inventario, searchProd]);

  const addLineProduct = (prod: ProductItem) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.codigo === prod.codigo);
      if (idx >= 0) {
        return prev.map((l, i) =>
          i === idx ? { ...l, cantidad_enviada: l.cantidad_enviada + 1 } : l
        );
      }
      return [
        ...prev,
        {
          codigo: prod.codigo,
          descripcion: prod.descripcion,
          cantidad_enviada: 1,
          cantidad_vendida: 0,
          cantidad_recibida: 0,
          cantidad_devuelta: 0,
          precio_unitario: Number(prod.precios_con_impuesto?.[0] ?? prod.precio_1 ?? 0),
          precio_compra: Number(prod.costo_neto || 0),
          unidad: prod.unidad || 'PZA',
        },
      ];
    });
    setSearchProd('');
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      notify('Faltan productos', 'Agrega al menos un producto para dar salida.');
      return;
    }
    if (tipo === 'traslado_bodega' && !destinoBodega.trim()) {
      notify('Destino requerido', 'Indica la bodega o sucursal destino.');
      return;
    }
    setCreating(true);
    try {
      const created = await apiRequest<DeliveryRouteRecord>('/api/pos/routes', {
        method: 'POST',
        body: JSON.stringify({
          tipo,
          repartidor,
          vehiculo,
          origen_bodega: origenBodega,
          destino_bodega: tipo === 'traslado_bodega' ? destinoBodega : undefined,
          cliente_referencia: clienteRef,
          comentario,
          productos: lines,
        }),
      });
      onRoutesChanged([created, ...routes]);
      setCreateOpen(false);
      setLines([]);
      setComentario('');
      setClienteRef('');
      notify(
        tipo === 'traslado_bodega' ? 'Traslado Despachado' : 'Salida a Ruta Registrada',
        `Folio #${created.folio} asignado a ${created.repartidor}. Inventario trasladado a ruta.`
      );
    } catch (err) {
      notify('Error al crear ruta', (err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const openSettleModal = (r: DeliveryRouteRecord) => {
    const map: Record<string, string> = {};
    r.productos.forEach((l) => {
      map[l.codigo] = String(l.cantidad_enviada);
    });
    setSoldQtyMap(map);
    setSettleClient(r.cliente_referencia || 'Mostrador');
    setSettleMethod('Efectivo');
    setSettleNotes('');
    setSettleRoute(r);
  };

  const handleSettleSubmit = async () => {
    if (!settleRoute) return;
    setSettling(true);
    try {
      const soldByCode: Record<string, number> = {};
      settleRoute.productos.forEach((l) => {
        soldByCode[l.codigo] = Math.max(0, Math.min(l.cantidad_enviada, Number(soldQtyMap[l.codigo] || 0)));
      });
      const res = await apiRequest<{ route: DeliveryRouteRecord; sale: SaleRecord | null }>(
        `/api/pos/routes/${settleRoute.id}/settle-sales`,
        {
          method: 'POST',
          body: JSON.stringify({
            soldByCode,
            cliente: settleClient,
            metodo_pago: settleMethod,
            notas_cierre: settleNotes,
            caja_id: activeRegister?.id,
            caja_nombre: activeRegister ? `Caja #${activeRegister.numero} · ${activeRegister.nombre}` : undefined,
          }),
        }
      );
      onRoutesChanged(routes.map((x) => (x.id === res.route.id ? res.route : x)));
      setSettleRoute(null);
      if (res.sale && onSaleGenerated) {
        onSaleGenerated(res.sale);
      }
      notify(
        'Ruta Liquidada',
        res.sale
          ? `Se generó Ticket #${res.sale.id} por $${res.sale.total.toFixed(2)}. Lo no vendido regresó al inventario.`
          : 'Mercancía no vendida devuelta al inventario principal.'
      );
    } catch (err) {
      notify('Error al liquidar', (err as Error).message);
    } finally {
      setSettling(false);
    }
  };

  const openConfirmTransfer = (r: DeliveryRouteRecord) => {
    const map: Record<string, string> = {};
    r.productos.forEach((l) => {
      map[l.codigo] = String(l.cantidad_enviada);
    });
    setRecQtyMap(map);
    setRecNotes('');
    setConfirmTransferRoute(r);
  };

  const handleConfirmTransferSubmit = async () => {
    if (!confirmTransferRoute) return;
    setConfirmingTransfer(true);
    try {
      const receivedByCode: Record<string, number> = {};
      confirmTransferRoute.productos.forEach((l) => {
        receivedByCode[l.codigo] = Math.max(0, Math.min(l.cantidad_enviada, Number(recQtyMap[l.codigo] ?? l.cantidad_enviada)));
      });
      const updated = await apiRequest<DeliveryRouteRecord>(
        `/api/pos/routes/${confirmTransferRoute.id}/confirm-transfer`,
        {
          method: 'POST',
          body: JSON.stringify({ receivedByCode, notas_cierre: recNotes }),
        }
      );
      onRoutesChanged(routes.map((x) => (x.id === updated.id ? updated : x)));
      setConfirmTransferRoute(null);
      notify('Recepción Confirmada', `Traslado #${updated.folio} confirmado en ${updated.destino_bodega}.`);
    } catch (err) {
      notify('Error al confirmar', (err as Error).message);
    } finally {
      setConfirmingTransfer(false);
    }
  };

  const handleCancelRoute = async (routeId: string) => {
    try {
      const updated = await apiRequest<DeliveryRouteRecord>(`/api/pos/routes/${routeId}/cancel`, {
        method: 'POST',
      });
      onRoutesChanged(routes.map((x) => (x.id === updated.id ? updated : x)));
      setConfirmCancelId(null);
      notify('Ruta Cancelada', 'Todo el inventario regresó a almacén principal.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Salidas En Ruta</div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-600 tabular-nums dark:text-blue-400">
            {stats.countEnRuta}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Unidades en Inventario de Ruta</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {stats.unidadesFuera}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Valor Cargado en Ruta</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            ${stats.valorEnRuta.toFixed(2)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500">Liquidadas / Traslados</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {stats.liquidadas} / {stats.traslados}
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-2">
          {(['Todas', 'En Ruta', 'Liquidada', 'Recibida en Bodega'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterEstado(st)}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold ${
                filterEstado === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Nueva Salida a Ruta / Traslado
        </button>
      </div>

      {/* Route Cards */}
      <div className="space-y-3">
        {filteredRoutes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            No hay salidas a ruta ni traslados registrados en este filtro.
          </div>
        ) : (
          filteredRoutes.map((r) => {
            const isActive = r.estado === 'En Ruta';
            return (
              <div
                key={r.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        r.tipo === 'traslado_bodega'
                          ? 'bg-indigo-600/10 text-indigo-600 dark:text-indigo-400'
                          : 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {r.tipo === 'traslado_bodega' ? (
                        <Building2 className="h-5 w-5" />
                      ) : (
                        <Truck className="h-5 w-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                          Folio #{r.folio}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {r.tipo === 'traslado_bodega' ? 'Traslado a Bodega' : 'Venta en Ruta'}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            isActive
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : r.estado === 'Cancelada'
                              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.estado}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>
                          Repartidor: <strong className="text-slate-700 dark:text-slate-200">{r.repartidor}</strong>
                        </span>
                        {r.vehiculo && <span>· Unidad: {r.vehiculo}</span>}
                        <span>· Salida: {r.fecha_salida}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        <span>{r.origen_bodega}</span>
                        {r.destino_bodega && (
                          <>
                            <ArrowRight className="h-3 w-3 text-slate-400" />
                            <span className="text-indigo-600 dark:text-indigo-400">
                              {r.destino_bodega}
                            </span>
                          </>
                        )}
                        {r.cliente_referencia && <span>· Cliente/Ref: {r.cliente_referencia}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-[10px] uppercase text-slate-400">Valor Cargado</div>
                    <div className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                      ${r.total_cargado.toFixed(2)}
                    </div>
                    {typeof r.total_vendido === 'number' && (
                      <div className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        Vendido: ${r.total_vendido.toFixed(2)}
                      </div>
                    )}
                    {r.tickets_generados && r.tickets_generados.length > 0 && (
                      <div className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                        Ticket #{r.tickets_generados.join(', #')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items table */}
                <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                  <table className="w-full min-w-[460px] text-left text-[11px]">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="px-3 py-1.5">Código</th>
                        <th className="px-3 py-1.5">Producto</th>
                        <th className="px-3 py-1.5 text-center">En Ruta / Env.</th>
                        {!isActive && (
                          <th className="px-3 py-1.5 text-center">
                            {r.tipo === 'traslado_bodega' ? 'Recibido' : 'Vendido'}
                          </th>
                        )}
                        {!isActive && <th className="px-3 py-1.5 text-center">Devuelto</th>}
                        <th className="px-3 py-1.5 text-right">Precio Unit.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {r.productos.map((l) => (
                        <tr key={l.codigo}>
                          <td className="px-3 py-1.5 font-mono text-slate-500">{l.codigo}</td>
                          <td className="px-3 py-1.5 font-medium">{l.descripcion}</td>
                          <td className="px-3 py-1.5 text-center font-mono font-bold">
                            {l.cantidad_enviada} {l.unidad || 'PZA'}
                          </td>
                          {!isActive && (
                            <td className="px-3 py-1.5 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {r.tipo === 'traslado_bodega' ? l.cantidad_recibida : l.cantidad_vendida}
                            </td>
                          )}
                          {!isActive && (
                            <td className="px-3 py-1.5 text-center font-mono text-slate-500">
                              {l.cantidad_devuelta}
                            </td>
                          )}
                          <td className="px-3 py-1.5 text-right font-mono">
                            ${l.precio_unitario.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Action buttons */}
                {isActive && (
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    {canManage && confirmCancelId !== r.id && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(r.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-500/40 px-3 text-xs font-semibold text-red-600 hover:bg-red-500/10"
                      >
                        <XCircle className="h-4 w-4" />
                        Cancelar Salida
                      </button>
                    )}
                    {confirmCancelId === r.id && (
                      <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs">
                        <span className="font-semibold text-red-700 dark:text-red-300">
                          ¿Devolver todo al almacén?
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700"
                        >
                          No
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCancelRoute(r.id)}
                          className="rounded-lg bg-red-600 px-2.5 py-1 font-bold text-white"
                        >
                          Sí, cancelar
                        </button>
                      </div>
                    )}
                    {r.tipo === 'venta_ruta' ? (
                      <button
                        type="button"
                        onClick={() => openSettleModal(r)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Confirmar Ventas y Generar Ticket
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openConfirmTransfer(r)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        <PackageCheck className="h-4 w-4" />
                        Confirmar Recepción en Bodega
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Create Route Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateRoute}
            className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Nueva Salida a Ruta / Traslado a Bodega</h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipo('venta_ruta')}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border text-xs font-bold ${
                  tipo === 'venta_ruta'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Truck className="h-4 w-4" />
                Venta en Ruta
              </button>
              <button
                type="button"
                onClick={() => setTipo('traslado_bodega')}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border text-xs font-bold ${
                  tipo === 'traslado_bodega'
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <Building2 className="h-4 w-4" />
                Envío a Otra Bodega / Sucursal
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Repartidor / Responsable
                </label>
                <select
                  value={repartidor}
                  onChange={(e) => setRepartidor(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {driverOptions.map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Vehículo / Unidad (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej. Camioneta Nissan #2"
                  value={vehiculo}
                  onChange={(e) => setVehiculo(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Bodega / Sucursal Origen
                </label>
                <select
                  value={origenBodega}
                  onChange={(e) => setOrigenBodega(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.nombre}>
                      {b.nombre}
                    </option>
                  ))}
                </select>
              </div>
              {tipo === 'traslado_bodega' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">
                    Bodega / Sucursal Destino *
                  </label>
                  <input
                    type="text"
                    list="pos-branches-list"
                    required
                    placeholder="Selecciona o escribe sucursal destino"
                    value={destinoBodega}
                    onChange={(e) => setDestinoBodega(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <datalist id="pos-branches-list">
                    {branches.map((b) => (
                      <option key={b.id} value={b.nombre} />
                    ))}
                  </datalist>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">
                    Cliente o Zona de Ruta (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Ruta Norte / Taller Gómez"
                    value={clienteRef}
                    onChange={(e) => setClienteRef(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              )}
            </div>

            {/* Product Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar producto para cargar a ruta..."
                value={searchProd}
                onChange={(e) => setSearchProd(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            {prodMatches.length > 0 && (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                {prodMatches.map((p) => (
                  <button
                    key={p.codigo}
                    type="button"
                    onClick={() => addLineProduct(p)}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-blue-600/10"
                  >
                    <span className="truncate font-medium">
                      {p.descripcion}{' '}
                      <span className="font-mono text-[10px] text-slate-400">
                        (Stock: {p.stock})
                      </span>
                    </span>
                    <span className="font-mono font-bold text-blue-600">
                      ${Number(p.precios_con_impuesto?.[0] ?? p.precio_1 ?? 0).toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Loaded products */}
            <div className="space-y-2">
              {lines.map((l, idx) => (
                <div
                  key={l.codigo}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{l.descripcion}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {l.codigo} · ${l.precio_unitario.toFixed(2)}
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={l.cantidad_enviada}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, cantidad_enviada: Math.max(0.01, Number(e.target.value || 1)) } : x
                        )
                      )
                    }
                    className="h-9 w-20 rounded-lg border border-slate-200 bg-white text-center font-mono font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <input
              type="text"
              placeholder="Comentarios o instrucciones de entrega..."
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-xs font-semibold dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[44px] flex-1 rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {creating ? 'Registrando...' : 'Despachar y Pasar a Inventario de Ruta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Settle Route Sales Modal */}
      {settleRoute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">Liquidar Ruta #{settleRoute.folio}</h3>
                <p className="text-xs text-slate-500">
                  Indica cuántas piezas se vendieron. Se generará el ticket automáticamente y el resto regresa al inventario.
                </p>
              </div>
              <button type="button" onClick={() => setSettleRoute(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={settleClient}
                onChange={(e) => setSettleClient(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Mostrador">Mostrador / Ruta General</option>
                {clientes.map((c) => (
                  <option key={c.clave} value={c.nombre}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              <select
                value={settleMethod}
                onChange={(e) => setSettleMethod(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta">Tarjeta</option>
                <option value="Crédito">Crédito</option>
              </select>
            </div>

            <div className="space-y-2">
              {settleRoute.productos.map((l) => {
                const soldVal = Math.max(0, Math.min(l.cantidad_enviada, Number(soldQtyMap[l.codigo] || 0)));
                const backVal = l.cantidad_enviada - soldVal;
                return (
                  <div
                    key={l.codigo}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{l.descripcion}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        Enviado: {l.cantidad_enviada} · Regresa: {backVal} · ${l.precio_unitario.toFixed(2)} c/u
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold">Vendido:</span>
                      <input
                        type="number"
                        min="0"
                        max={l.cantidad_enviada}
                        step="any"
                        value={soldQtyMap[l.codigo] ?? '0'}
                        onChange={(e) =>
                          setSoldQtyMap((prev) => ({ ...prev, [l.codigo]: e.target.value }))
                        }
                        className="h-9 w-20 rounded-lg border border-emerald-500/40 bg-white text-center font-mono font-bold dark:bg-slate-900"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <input
              type="text"
              placeholder="Notas de cierre..."
              value={settleNotes}
              onChange={(e) => setSettleNotes(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
              <span className="text-sm font-semibold">Total Ticket a Generar</span>
              <span className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                $
                {settleRoute.productos
                  .reduce(
                    (s, l) =>
                      s +
                      Math.max(0, Math.min(l.cantidad_enviada, Number(soldQtyMap[l.codigo] || 0))) *
                        l.precio_unitario,
                    0
                  )
                  .toFixed(2)}
              </span>
            </div>

            <button
              type="button"
              disabled={settling}
              onClick={() => void handleSettleSubmit()}
              className="min-h-[44px] w-full rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {settling ? 'Procesando...' : 'Confirmar Ventas, Generar Ticket y Devolver Sobrante'}
            </button>
          </div>
        </div>
      )}

      {/* Confirm Warehouse Transfer Modal */}
      {confirmTransferRoute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold">
                  Confirmar Recepción · Traslado #{confirmTransferRoute.folio}
                </h3>
                <p className="text-xs text-slate-500">
                  Destino: <strong>{confirmTransferRoute.destino_bodega}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setConfirmTransferRoute(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2">
              {confirmTransferRoute.productos.map((l) => (
                <div
                  key={l.codigo}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{l.descripcion}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      Enviado: {l.cantidad_enviada} {l.unidad || 'PZA'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold">Recibido:</span>
                    <input
                      type="number"
                      min="0"
                      max={l.cantidad_enviada}
                      step="any"
                      value={recQtyMap[l.codigo] ?? String(l.cantidad_enviada)}
                      onChange={(e) =>
                        setRecQtyMap((prev) => ({ ...prev, [l.codigo]: e.target.value }))
                      }
                      className="h-9 w-20 rounded-lg border border-indigo-500/40 bg-white text-center font-mono font-bold dark:bg-slate-900"
                    />
                  </div>
                </div>
              ))}
            </div>
            <input
              type="text"
              placeholder="Notas de recepción o incidencias..."
              value={recNotes}
              onChange={(e) => setRecNotes(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              disabled={confirmingTransfer}
              onClick={() => void handleConfirmTransferSubmit()}
              className="min-h-[44px] w-full rounded-xl bg-indigo-600 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {confirmingTransfer ? 'Confirmando...' : 'Confirmar Entrega en Bodega Destino'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
