import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Edit3,
  Plus,
  Printer,
  Send,
  Settings,
  Tablet,
  Trash2,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { apiRequest, buildUploadUrl } from '../lib/api';
import type {
  DayMenu,
  DishOrderItem,
  ModulePermissions,
  PublicCompany,
  RestaurantItemCategory,
  RestaurantMenuItem,
  RestaurantOrder,
  RestaurantTable,
  UserRole,
} from '../types/erp';

interface RestaurantModuleProps {
  company: PublicCompany;
  role: UserRole;
  modulos?: ModulePermissions;
  menuItems: RestaurantMenuItem[];
  mesas: RestaurantTable[];
  pedidos: RestaurantOrder[];
  menuDia: DayMenu;
  notify: (title: string, msg: string) => void;
}

type RestTab = 'meseros' | 'cocina' | 'catalogo' | 'menu_digital';

const CATEGORY_META: Array<{ id: RestaurantItemCategory; label: string; badgeClass: string }> = [
  {
    id: 'platillos',
    label: 'Platillos',
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  {
    id: 'postres',
    label: 'Postres',
    badgeClass: 'bg-pink-500/15 text-pink-700 dark:text-pink-300',
  },
  {
    id: 'otros',
    label: 'Otros',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
];

export const RestaurantModule: React.FC<RestaurantModuleProps> = ({
  company,
  role,
  modulos,
  menuItems,
  mesas,
  pedidos,
  menuDia,
  notify,
}) => {
  const isAdmin = role === 'admin' || role === 'creador';
  const canMeseros = isAdmin || (modulos?.restaurante_meseros ?? modulos?.restaurante ?? true);
  const canCocina = isAdmin || (modulos?.restaurante_cocina ?? modulos?.restaurante ?? true);
  const canCaja = isAdmin || (modulos?.restaurante_caja ?? modulos?.restaurante ?? true);
  const canEditCatalog = isAdmin || Boolean(modulos?.restaurante);

  const [activeTab, setActiveTab] = useState<RestTab>(() =>
    canMeseros ? 'meseros' : canCocina ? 'cocina' : 'catalogo'
  );

  // Meseros state
  const [selectedTableId, setSelectedTableId] = useState<string>(mesas[0]?.id || '');
  const [newTableOpen, setNewTableOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todos' | RestaurantItemCategory>('todos');
  const [comanda, setComanda] = useState<DishOrderItem[]>([]);

  // Catalog CRUD state (separated strictly from POS inventory)
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editItemId, setEditItemId] = useState('');
  const [itemNombre, setItemNombre] = useState('');
  const [itemCategoria, setItemCategoria] = useState<RestaurantItemCategory>('platillos');
  const [itemPrecio, setItemPrecio] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemDisponible, setItemDisponible] = useState(true);
  const [savingItem, setSavingItem] = useState(false);
  const [catalogCatFilter, setCatalogCatFilter] = useState<'todos' | RestaurantItemCategory>('todos');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Extra dish modal
  const [extraOpen, setExtraOpen] = useState(false);
  const [extraDesc, setExtraDesc] = useState('');
  const [extraPrice, setExtraPrice] = useState('');
  const [extraNote, setExtraNote] = useState('');

  // Day menu config modal
  const [dayMenuOpen, setDayMenuOpen] = useState(false);
  const [dmCost, setDmCost] = useState(String(menuDia.costo || 0));
  const [dmSoup, setDmSoup] = useState(menuDia.sopa || '');
  const [dmMain, setDmMain] = useState(menuDia.fuerte || '');
  const [dmDrink, setDmDrink] = useState(menuDia.bebida || '');
  const [dmDessert, setDmDessert] = useState(menuDia.postre || '');

  // Close & pay table modal
  const [payModalTable, setPayModalTable] = useState<RestaurantTable | null>(null);
  const [payMethod, setPayMethod] = useState('Efectivo');

  // Camera capture state for dish photos
  const [cameraDish, setCameraDish] = useState<RestaurantMenuItem | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedTable = mesas.find((m) => m.id === selectedTableId) || mesas[0] || null;

  const filteredWaiterMenu = useMemo(() => {
    const avail = menuItems.filter((i) => i.disponible !== false);
    if (categoryFilter === 'todos') return avail;
    return avail.filter((i) => i.categoria === categoryFilter);
  }, [menuItems, categoryFilter]);

  const filteredCatalog = useMemo(() => {
    if (catalogCatFilter === 'todos') return menuItems;
    return menuItems.filter((i) => i.categoria === catalogCatFilter);
  }, [menuItems, catalogCatFilter]);

  const countsByCat = useMemo(() => {
    const counts = { platillos: 0, postres: 0, otros: 0 };
    for (const item of menuItems) {
      if (item.categoria === 'postres') counts.postres += 1;
      else if (item.categoria === 'otros') counts.otros += 1;
      else counts.platillos += 1;
    }
    return counts;
  }, [menuItems]);

  const openTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableName.trim()) return;
    try {
      const updated = await apiRequest<RestaurantTable[]>('/api/restaurant/tables', {
        method: 'POST',
        body: JSON.stringify({ nombre: newTableName }),
      });
      const last = updated[updated.length - 1];
      if (last) setSelectedTableId(last.id);
      setNewTableName('');
      setNewTableOpen(false);
      notify('Mesa Abierta', `Mesa ${newTableName} lista para comandar.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const openNewItemModal = (defaultCat: RestaurantItemCategory = 'platillos') => {
    setEditItemId('');
    setItemNombre('');
    setItemCategoria(defaultCat);
    setItemPrecio('');
    setItemDesc('');
    setItemDisponible(true);
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: RestaurantMenuItem) => {
    setEditItemId(item.id);
    setItemNombre(item.nombre);
    setItemCategoria(item.categoria);
    setItemPrecio(String(item.precio ?? 0));
    setItemDesc(item.descripcion || '');
    setItemDisponible(item.disponible !== false);
    setItemModalOpen(true);
  };

  const saveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemNombre.trim()) return;
    setSavingItem(true);
    try {
      await apiRequest('/api/restaurant/menu-items', {
        method: 'POST',
        body: JSON.stringify({
          id: editItemId || undefined,
          nombre: itemNombre.trim(),
          categoria: itemCategoria,
          precio: Number(itemPrecio || 0),
          descripcion: itemDesc.trim(),
          disponible: itemDisponible,
        }),
      });
      setItemModalOpen(false);
      notify(
        editItemId ? 'Elemento Actualizado' : 'Elemento Agregado',
        `${itemNombre.trim()} guardado en el menú exclusivo de cocina.`
      );
    } catch (err) {
      notify('Error', (err as Error).message);
    } finally {
      setSavingItem(false);
    }
  };

  const deleteMenuItem = async (id: string) => {
    try {
      await apiRequest(`/api/restaurant/menu-items/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      notify('Eliminado', 'Se retiró el elemento del menú de cocina.');
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const addDishToComanda = (item: DishOrderItem) => {
    setComanda((prev) => [...prev, item]);
  };

  const sendOrderToKitchen = async () => {
    if (!selectedTable || comanda.length === 0) return;
    const total = comanda.reduce((s, d) => s + Number(d.precio || 0), 0);
    try {
      await apiRequest('/api/restaurant/orders', {
        method: 'POST',
        body: JSON.stringify({
          mesa_id: selectedTable.id,
          platillos: comanda,
          total,
        }),
      });
      setComanda([]);
      notify('Comanda Enviada', `Pedido enviado a cocina para ${selectedTable.nombre}.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const advanceOrderState = async (id: string, estado: RestaurantOrder['estado']) => {
    try {
      await apiRequest(`/api/restaurant/orders/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ estado }),
      });
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const closeAndPayTable = async () => {
    if (!payModalTable) return;
    try {
      await apiRequest(`/api/restaurant/tables/${payModalTable.id}/close`, {
        method: 'POST',
        body: JSON.stringify({ metodo_pago: payMethod }),
      });
      setPayModalTable(null);
      setSelectedTableId('');
      notify('Cuenta Cobrada', `Mesa ${payModalTable.nombre} cerrada y registrada en caja.`);
    } catch (err) {
      notify('Error', (err as Error).message);
    }
  };

  const openCameraForDish = async (dish: RestaurantMenuItem) => {
    setCameraDish(dish);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      notify('Cámara', 'No se pudo acceder a la cámara del dispositivo.');
      setCameraDish(null);
    }
  };

  const closeCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraDish(null);
  };

  const captureAndUploadPhoto = async () => {
    if (!videoRef.current || !cameraDish) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    try {
      await apiRequest('/api/upload-camera', {
        method: 'POST',
        body: JSON.stringify({ image: dataUrl, menuItemId: cameraDish.id }),
      });
      notify('Foto Guardada', `Imagen añadida a ${cameraDish.nombre}.`);
      closeCamera();
    } catch (err) {
      notify('Error al guardar foto', (err as Error).message);
    }
  };

  const getCatMeta = (cat: RestaurantItemCategory) =>
    CATEGORY_META.find((c) => c.id === cat) || CATEGORY_META[0];

  return (
    <div className="space-y-5">
      {/* SUB-TABS */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {canMeseros && (
            <button
              type="button"
              onClick={() => setActiveTab('meseros')}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold ${
                activeTab === 'meseros'
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Utensils className="h-4 w-4" />
              <span>Meseros / Mesas</span>
            </button>
          )}
          {canCocina && (
            <button
              type="button"
              onClick={() => setActiveTab('cocina')}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold ${
                activeTab === 'cocina'
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <ChefHat className="h-4 w-4" />
              <span>Cocina KDS ({pedidos.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('catalogo')}
            className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold ${
              activeTab === 'catalogo'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            <span>Platillos, Postres y Otros ({menuItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('menu_digital')}
            className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold ${
              activeTab === 'menu_digital'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Tablet className="h-4 w-4" />
            <span>Menú Digital (Tableta)</span>
          </button>
        </div>
      </div>

      {/* ==========================================
          1. MESEROS / MESAS
          ========================================== */}
      {activeTab === 'meseros' && (
        <div className="space-y-4">
          {/* Active Tables Bar */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setNewTableOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              <span>Abrir Mesa</span>
            </button>
            {mesas.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedTableId(m.id)}
                className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                  selectedTable?.id === m.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {m.nombre} · <span className="font-mono tabular-nums">${m.total.toFixed(2)}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Left: Menu del Dia + Dedicated Kitchen Menu */}
            <div className="space-y-4 xl:col-span-7">
              <div className="rounded-2xl border border-amber-500/30 bg-amber-50/70 p-4 dark:bg-amber-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-amber-800 dark:text-amber-300">
                      Menú del Día Ejecutivo — ${Number(menuDia.costo || 0).toFixed(2)}
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Sopa: {menuDia.sopa || 'N/D'} · Fuerte: {menuDia.fuerte || 'N/D'} · Bebida:{' '}
                      {menuDia.bebida || 'N/D'} · Postre: {menuDia.postre || 'N/D'}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setDmCost(String(menuDia.costo || 0));
                          setDmSoup(menuDia.sopa || '');
                          setDmMain(menuDia.fuerte || '');
                          setDmDrink(menuDia.bebida || '');
                          setDmDessert(menuDia.postre || '');
                          setDayMenuOpen(true);
                        }}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 text-amber-700 dark:text-amber-300"
                        title="Configurar Menú del Día"
                      >
                        <Settings className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!selectedTable}
                      onClick={() =>
                        addDishToComanda({
                          codigo: 'MENU-DIA',
                          descripcion: `Menú del Día (${menuDia.fuerte || 'Ejecutivo'})`,
                          precio: Number(menuDia.costo || 0),
                          nota: '',
                        })
                      }
                      className="min-h-[40px] rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      + Agregar Menú
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('todos')}
                    className={`min-h-[38px] shrink-0 rounded-xl px-3 text-xs font-semibold ${
                      categoryFilter === 'todos'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Todos ({menuItems.filter((i) => i.disponible !== false).length})
                  </button>
                  {CATEGORY_META.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`min-h-[38px] shrink-0 rounded-xl px-3 text-xs font-semibold ${
                        categoryFilter === cat.id
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  {canEditCatalog && (
                    <button
                      type="button"
                      onClick={() => openNewItemModal(categoryFilter === 'todos' ? 'platillos' : categoryFilter)}
                      className="min-h-[38px] rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                    >
                      + Nuevo en Cocina
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setExtraOpen(true)}
                    className="min-h-[38px] rounded-xl border border-blue-500/40 bg-blue-500/10 px-3 text-xs font-semibold text-blue-600 dark:text-blue-400"
                  >
                    + Platillo Extra
                  </button>
                </div>
              </div>

              {filteredWaiterMenu.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
                  <UtensilsCrossed className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Menú exclusivo de cocina vacío en esta categoría
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Aquí solo aparecen platillos, postres y otros registrados para cocina (separados del Punto de Venta).
                  </p>
                  {canEditCatalog && (
                    <button
                      type="button"
                      onClick={() => openNewItemModal(categoryFilter === 'todos' ? 'platillos' : categoryFilter)}
                      className="mt-3 min-h-[40px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      + Agregar Primer Elemento
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {filteredWaiterMenu.map((d) => {
                    const meta = getCatMeta(d.categoria);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        disabled={!selectedTable}
                        onClick={() =>
                          addDishToComanda({
                            codigo: d.id,
                            descripcion: d.nombre,
                            precio: d.precio || 0,
                            nota: '',
                          })
                        }
                        className="flex flex-col items-start justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-blue-500 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="w-full">
                          {d.fotos?.[0] && (
                            <img
                              src={buildUploadUrl(company.id, d.fotos[0])}
                              alt={d.nombre}
                              className="mb-2 h-24 w-full rounded-xl object-cover"
                            />
                          )}
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <div className="mt-1 line-clamp-2 text-xs font-bold text-slate-900 dark:text-white">
                            {d.nombre}
                          </div>
                        </div>
                        <div className="mt-2 font-mono text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                          ${Number(d.precio || 0).toFixed(2)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Comanda & Table Bill */}
            <div className="space-y-4 xl:col-span-5">
              {!selectedTable ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  Abre o selecciona una mesa arriba para comenzar a comandar.
                </div>
              ) : (
                <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {selectedTable.nombre}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Mesero: {selectedTable.abierta_por} · {selectedTable.fecha_apertura}
                      </p>
                    </div>
                    <span className="font-mono text-xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                      ${selectedTable.total.toFixed(2)}
                    </span>
                  </div>

                  {/* New Comanda Draft */}
                  <div>
                    <div className="mb-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                      Por Enviar a Cocina ({comanda.length})
                    </div>
                    <div className="max-h-48 space-y-2 overflow-y-auto">
                      {comanda.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500">
                          Toca platillos, postres u otros para armar la comanda.
                        </p>
                      ) : (
                        comanda.map((d, idx) => (
                          <div
                            key={idx}
                            className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">{d.descripcion}</span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold tabular-nums">${d.precio.toFixed(2)}</span>
                                <button
                                  type="button"
                                  onClick={() => setComanda((p) => p.filter((_, i) => i !== idx))}
                                  className="text-red-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <input
                              type="text"
                              placeholder="Nota de cocina (sin cebolla, término 3/4...)"
                              value={d.nota || ''}
                              onChange={(e) =>
                                setComanda((p) =>
                                  p.map((x, i) => (i === idx ? { ...x, nota: e.target.value } : x))
                                )
                              }
                              className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                            />
                          </div>
                        ))
                      )}
                    </div>
                    {comanda.length > 0 && (
                      <button
                        type="button"
                        onClick={sendOrderToKitchen}
                        className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
                      >
                        <Send className="h-4 w-4" />
                        <span>Enviar Comanda a Cocina</span>
                      </button>
                    )}
                  </div>

                  {/* Already sent items */}
                  {selectedTable.platillos.length > 0 && (
                    <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                      <div className="mb-2 text-xs font-semibold text-slate-500">
                        Consumo Acumulado en Mesa
                      </div>
                      <div className="max-h-36 space-y-1 overflow-y-auto text-xs">
                        {selectedTable.platillos.map((p, i) => (
                          <div key={i} className="flex justify-between">
                            <span>{p.descripcion}</span>
                            <span className="font-mono tabular-nums">${p.precio.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold dark:border-slate-700"
                    >
                      <Printer className="h-4 w-4" />
                      <span>Imprimir Cuenta</span>
                    </button>
                    {canCaja && (
                      <button
                        type="button"
                        onClick={() => setPayModalTable(selectedTable)}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Cobrar Mesa</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==========================================
          2. COCINA KDS
          ========================================== */}
      {activeTab === 'cocina' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(['Recepcion', 'Preparacion', 'Terminado'] as const).map((col) => {
            const colOrders = pedidos.filter((p) => p.estado === col);
            const nextState: Record<typeof col, RestaurantOrder['estado']> = {
              Recepcion: 'Preparacion',
              Preparacion: 'Terminado',
              Terminado: 'Entregado',
            };
            const btnLabel: Record<typeof col, string> = {
              Recepcion: 'Iniciar Preparación',
              Preparacion: 'Marcar Listo',
              Terminado: 'Entregar y Limpiar',
            };
            return (
              <div
                key={col}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {col === 'Recepcion'
                      ? '1. Recepción'
                      : col === 'Preparacion'
                      ? '2. En Preparación'
                      : '3. Listos para Entregar'}
                  </span>
                  <span className="font-mono text-xs font-bold text-blue-600 tabular-nums">
                    {colOrders.length}
                  </span>
                </div>
                <div className="space-y-3">
                  {colOrders.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">Sin comandas.</p>
                  ) : (
                    colOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {ord.mesa_nombre}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">{ord.fecha_hora}</span>
                        </div>
                        <div className="mt-2 space-y-1">
                          {ord.platillos.map((pl, idx) => (
                            <div key={idx} className="text-xs">
                              <div className="font-medium">• {pl.descripcion}</div>
                              {pl.nota && (
                                <div className="pl-3 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                  Nota: {pl.nota}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => advanceOrderState(ord.id, nextState[col])}
                          className="mt-3 min-h-[40px] w-full rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          {btnLabel[col]}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==========================================
          3. CATÁLOGO EXCLUSIVO COCINA (PLATILLOS, POSTRES, OTROS)
          ========================================== */}
      {activeTab === 'catalogo' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Catálogo Exclusivo de Cocina (Platillos, Postres y Otros)
              </h2>
              <p className="text-xs text-slate-500">
                Completamente separado del catálogo e inventario de Punto de Venta para evitar confusiones.
              </p>
            </div>
            {canEditCatalog && (
              <div className="flex flex-wrap gap-2">
                {CATEGORY_META.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => openNewItemModal(cat.id)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ {cat.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCatalogCatFilter('todos')}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold ${
                catalogCatFilter === 'todos'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Todos ({menuItems.length})
            </button>
            {CATEGORY_META.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatalogCatFilter(cat.id)}
                className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold ${
                  catalogCatFilter === cat.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {cat.label} ({countsByCat[cat.id]})
              </button>
            ))}
          </div>

          {filteredCatalog.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              No hay elementos registrados en esta sección. Usa los botones superiores para agregar Platillos, Postres u Otros.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCatalog.map((item) => {
                const meta = getCatMeta(item.categoria);
                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between overflow-hidden rounded-2xl border bg-white dark:bg-slate-900 ${
                      item.disponible === false
                        ? 'border-slate-200 opacity-60 dark:border-slate-800'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {item.fotos?.[0] ? (
                      <img
                        src={buildUploadUrl(company.id, item.fotos[0])}
                        alt={item.nombre}
                        className="h-36 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-36 items-center justify-center bg-slate-100 text-slate-400 dark:bg-slate-800">
                        <UtensilsCrossed className="h-7 w-7" />
                      </div>
                    )}
                    <div className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <h3 className="mt-1 font-bold text-slate-900 dark:text-white">{item.nombre}</h3>
                        </div>
                        <span className="font-mono text-base font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                          ${Number(item.precio || 0).toFixed(2)}
                        </span>
                      </div>
                      {item.descripcion && (
                        <p className="text-xs text-slate-500">{item.descripcion}</p>
                      )}
                      {item.disponible === false && (
                        <div className="text-[11px] font-semibold text-red-500">No disponible hoy</div>
                      )}
                      {canEditCatalog && (
                        <div className="flex gap-1.5 pt-2">
                          <button
                            type="button"
                            onClick={() => openCameraForDish(item)}
                            className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <span>Foto</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditItemModal(item)}
                            className="inline-flex min-h-[36px] w-10 items-center justify-center rounded-lg border border-slate-200 text-amber-600 hover:bg-amber-50 dark:border-slate-700"
                            title="Editar"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {confirmDeleteId === item.id ? (
                            <button
                              type="button"
                              onClick={() => void deleteMenuItem(item.id)}
                              className="min-h-[36px] rounded-lg bg-red-600 px-2.5 text-[11px] font-bold text-white"
                            >
                              ¿Borrar?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex min-h-[36px] w-10 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 dark:border-slate-700"
                              title="Eliminar"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==========================================
          4. MENÚ DIGITAL (TABLETA + CÁMARA)
          ========================================== */}
      {activeTab === 'menu_digital' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{company.nombre} — Menú Digital</h2>
            <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">
              Menú Ejecutivo Hoy (${Number(menuDia.costo || 0).toFixed(2)}): {menuDia.sopa} · {menuDia.fuerte} ·{' '}
              {menuDia.bebida} · {menuDia.postre}
            </p>
          </div>
          {CATEGORY_META.map((cat) => {
            const catItems = menuItems.filter((i) => i.categoria === cat.id && i.disponible !== false);
            if (catItems.length === 0) return null;
            return (
              <div key={cat.id} className="space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{cat.label}</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {catItems.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                    >
                      {d.fotos?.[0] ? (
                        <img
                          src={buildUploadUrl(company.id, d.fotos[0])}
                          alt={d.nombre}
                          className="h-44 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-44 items-center justify-center bg-slate-100 text-slate-400 dark:bg-slate-800">
                          <ClipboardList className="h-8 w-8" />
                        </div>
                      )}
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-slate-900 dark:text-white">{d.nombre}</h4>
                          <span className="font-mono text-base font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                            ${Number(d.precio || 0).toFixed(2)}
                          </span>
                        </div>
                        {d.descripcion && (
                          <p className="mt-1 text-xs text-slate-500">{d.descripcion}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => openCameraForDish(d)}
                          className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Camera className="h-4 w-4" />
                          <span>Tomar Foto con Cámara</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {menuItems.filter((i) => i.disponible !== false).length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              Agrega platillos, postres u otros en la pestaña "Platillos, Postres y Otros" para mostrarlos aquí.
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={saveMenuItem}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold">
                {editItemId ? 'Editar Elemento de Cocina' : 'Nuevo Elemento de Cocina'}
              </h3>
              <button type="button" onClick={() => setItemModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Sección</label>
              <div className="grid grid-cols-3 gap-2">
                {CATEGORY_META.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setItemCategoria(cat.id)}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold ${
                      itemCategoria === cat.id
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              required
              placeholder="Nombre (ej. Enchiladas Suizas, Flan Napolitano, Agua de Horchata)"
              value={itemNombre}
              onChange={(e) => setItemNombre(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              step="any"
              min="0"
              required
              placeholder="Precio ($)"
              value={itemPrecio}
              onChange={(e) => setItemPrecio(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={2}
              placeholder="Descripción o ingredientes (opcional)"
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={itemDisponible}
                onChange={(e) => setItemDisponible(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              <span>Disponible en menú para meseros y tableta</span>
            </label>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="min-h-[44px] flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {savingItem ? 'Guardando...' : 'Guardar en Cocina'}
              </button>
            </div>
          </form>
        </div>
      )}

      {newTableOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={openTable}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="font-bold">Abrir Nueva Mesa</h3>
            <input
              type="text"
              required
              placeholder="Ej. Mesa 5 / Terraza 2 / Barra"
              value={newTableName}
              onChange={(e) => setNewTableName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setNewTableOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm dark:border-slate-700"
              >
                Cancelar
              </button>
              <button type="submit" className="min-h-[44px] flex-1 rounded-xl bg-emerald-600 text-sm font-semibold text-white">
                Abrir
              </button>
            </div>
          </form>
        </div>
      )}

      {extraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold">Platillo o Extra Manual</h3>
            <input
              type="text"
              placeholder="Descripción *"
              value={extraDesc}
              onChange={(e) => setExtraDesc(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              step="any"
              placeholder="Precio *"
              value={extraPrice}
              onChange={(e) => setExtraPrice(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              placeholder="Nota de cocina"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExtraOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!extraDesc.trim()) return;
                  addDishToComanda({
                    codigo: 'EXTRA',
                    descripcion: extraDesc.trim(),
                    precio: Number(extraPrice || 0),
                    nota: extraNote.trim(),
                  });
                  setExtraDesc('');
                  setExtraPrice('');
                  setExtraNote('');
                  setExtraOpen(false);
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white"
              >
                Añadir
              </button>
            </div>
          </div>
        </div>
      )}

      {dayMenuOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/restaurant/day-menu', {
                method: 'POST',
                body: JSON.stringify({
                  costo: Number(dmCost || 0),
                  sopa: dmSoup,
                  fuerte: dmMain,
                  bebida: dmDrink,
                  postre: dmDessert,
                }),
              });
              setDayMenuOpen(false);
              notify('Menú del Día', 'Menú ejecutivo actualizado.');
            }}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="font-bold">Configurar Menú del Día</h3>
            <input
              type="number"
              step="any"
              placeholder="Costo ($)"
              value={dmCost}
              onChange={(e) => setDmCost(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              placeholder="Sopa / Entrada"
              value={dmSoup}
              onChange={(e) => setDmSoup(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              placeholder="Plato Fuerte"
              value={dmMain}
              onChange={(e) => setDmMain(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              placeholder="Agua / Bebida"
              value={dmDrink}
              onChange={(e) => setDmDrink(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              placeholder="Postre"
              value={dmDessert}
              onChange={(e) => setDmDessert(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDayMenuOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm dark:border-slate-700"
              >
                Cancelar
              </button>
              <button type="submit" className="min-h-[44px] flex-1 rounded-xl bg-amber-600 text-sm font-semibold text-white">
                Guardar Menú
              </button>
            </div>
          </form>
        </div>
      )}

      {payModalTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold">Cobrar y Cerrar {payModalTable.nombre}</h3>
            <div className="font-mono text-2xl font-bold text-emerald-600 tabular-nums">
              Total: ${payModalTable.total.toFixed(2)}
            </div>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Efectivo">Efectivo</option>
              <option value="Tarjeta">Tarjeta</option>
              <option value="Transferencia">Transferencia</option>
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPayModalTable(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={closeAndPayTable}
                className="min-h-[44px] flex-1 rounded-xl bg-emerald-600 text-sm font-semibold text-white"
              >
                Confirmar Cobro
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraDish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Foto: {cameraDish.nombre}</h3>
              <button type="button" onClick={closeCamera}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <video ref={videoRef} autoPlay playsInline className="w-full rounded-xl bg-black" />
            <button
              type="button"
              onClick={captureAndUploadPhoto}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-bold text-white"
            >
              <Camera className="h-4 w-4" />
              <span>Capturar y Guardar Foto</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
