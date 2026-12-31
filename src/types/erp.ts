export type UserRole = 'creador' | 'admin' | 'usuario/ventas' | 'repartidor' | 'user';

export type DashboardLayoutId =
  | 'clasico'
  | 'ejecutivo'
  | 'comando'
  | 'operativo'
  | 'analitico'
  | 'compacto'
  | 'tarjetas';

export type ColorThemeId =
  | 'corporativo'
  | 'esmeralda'
  | 'oceano'
  | 'amatista'
  | 'ambar'
  | 'rubi'
  | 'grafito'
  | 'coral'
  | 'indigo'
  | 'menta';

export type SeasonalThemeId =
  | 'auto'
  | 'none'
  | 'patrias'
  | 'muertos'
  | 'revolucion'
  | 'navidad'
  | 'anio_nuevo'
  | 'reyes'
  | 'amor'
  | 'bandera'
  | 'primavera'
  | 'nino'
  | 'madres'
  | 'padre'
  | 'verano'
  | 'abuelo'
  | 'otono'
  | 'invierno';

export interface GlobalUiConfig {
  dashboardLayout: DashboardLayoutId;
  globalColorTheme?: ColorThemeId | '';
  forceGlobalColorTheme?: boolean;
  seasonalMode: SeasonalThemeId;
  updatedBy?: string;
  updatedAt?: string;
}

export type RentActivityMode = 'tienda' | 'restaurante' | 'gimnasio' | 'ambas' | 'personalizada';

export interface ActivityBilling {
  activa: boolean;
  monto: number;
  pagado: boolean;
  vencimiento?: string;
}

export interface FiscalData {
  rfc?: string;
  razonSocial?: string;
  regimenFiscal?: string;
  codigoPostal?: string;
  direccionFiscal?: string;
  usoCfdi?: string;
}

export interface CustomAreaDef {
  id: string;
  nombre: string;
  descripcion?: string;
  icon?: 'monitor' | 'gamepad' | 'layers' | 'wrench' | 'sparkles';
  monto?: number;
  pagado?: boolean;
  activa: boolean;
}

export interface CompanyRentConfig {
  modo: RentActivityMode;
  tienda: ActivityBilling;
  restaurante: ActivityBilling;
  gimnasio?: ActivityBilling;
  areas_extra?: Record<string, ActivityBilling>;
}

export interface ModulePermissions {
  archivos: boolean;
  punto_venta: boolean;
  restaurante: boolean;
  gimnasio?: boolean;
  contabilidad: boolean;
  configuracion: boolean;
  auditoria_sesiones?: boolean;
  ventas?: boolean;
  inventario_compras?: boolean;
  repartidor?: boolean;
  restaurante_meseros?: boolean;
  restaurante_cocina?: boolean;
  restaurante_caja?: boolean;
  gimnasio_coach?: boolean;
  gimnasio_cliente?: boolean;
  extra_modulos?: Record<string, boolean>;
}

export interface CustomSoundEntry {
  name: string;
  dataUrl?: string;
  filename?: string;
}

export interface CustomThemePalette {
  enabled: boolean;
  accent: string;
  bg: string;
  panel: string;
  card?: string;
  radius?: 'sharp' | 'rounded' | 'pill';
}

export interface UserPreferences {
  tema?: 'dark' | 'light' | 'auto';
  color_theme?: ColorThemeId;
  custom_theme?: CustomThemePalette;
  usar_colores_festivos?: boolean;
  fondo_temporada?: SeasonalThemeId;
  fondo_intensidad?: 'suave' | 'vivido';
  chat_docked?: boolean;
  chat_style?: 'clasico' | 'moderno' | 'burbujas' | 'compacto';
  layout?: 'layout-left' | 'layout-right' | 'layout-bottom';
  chat_size?: number;
  chat_snd?: string;
  font?: string;
  font_scale?: 'normal' | 'grande' | 'extra_grande';
  formato_hora?: '12' | '24';
  notif_duration?: number; // seconds, default 10 (0 = hasta cerrar)
  alert_sound?: string; // catalog id or 'custom:alert'
  calendar_sound?: string; // catalog id or 'custom:calendar'
  chat_sound?: string; // catalog id or 'custom:chat'
  custom_sounds?: Record<string, CustomSoundEntry>;
  calendar_theme?: string; // 'auto' or aesthetic theme id
  calendar_show_holidays?: boolean;
}

export interface PostItNote {
  id: string;
  clientTxId?: string;
  asunto: string;
  info: string;
  fecha: string;
  creado_por?: string;
  origen_ia?: boolean;
}

export interface PublicUser {
  id: string;
  nombre: string;
  nombreCompleto?: string;
  correo: string;
  role: UserRole;
  telefono?: string;
  direccion?: string;
  foto?: string;
  status: 'activo' | 'baja';
  modulos: ModulePermissions;
  notas: PostItNote[];
  prefs: UserPreferences;
}

export interface PublicCompany {
  id: string;
  nombre: string;
  correo: string;
  rfc?: string;
  fiscal?: FiscalData;
  almacenaje?: number;
  vencimiento: string;
  status?: 'activo' | 'inactivo';
  plan?: string;
  createdViaGoogle?: boolean;
  renta?: CompanyRentConfig;
  modulos: ModulePermissions;
  areas_personalizadas?: CustomAreaDef[];
  sys?: SystemConfig;
}

export interface SystemConfig {
  color_bg?: string;
  color_panel?: string;
  color_accent?: string;
  logo?: string;
  fondo_estacional?: string;
  hora_limpieza?: string;
  default_alert_sound?: string;
  default_calendar_sound?: string;
  default_chat_sound?: string;
  default_notif_duration?: number;
  gym_apk_url?: string;
  dashboard_finalized_mode?: 'auto' | 'manual';
  dashboard_finalized_retention_minutes?: number;
  tasks_enable_progress_pct?: boolean;
}

export interface AlertItem {
  id: string;
  clientTxId?: string;
  emisor: string;
  destinatarios: string[];
  asunto: string;
  prioridad: 'Baja' | 'Media' | 'Alta';
  sonido?: string;
  adjunto?: string;
  hora: string;
  fecha_creacion: string;
  fecha_limite?: string;
  origen_ia?: boolean;
  aceptado_por: string | null;
  hora_aceptado?: string;
  fecha_aceptado?: string;
  atendido: boolean;
  hora_fin?: string;
  fecha_fin?: string;
  finalizado_ts?: number;
  oculta_dashboard?: boolean;
  estado_trabajo?: 'pendiente' | 'trabajando' | 'finalizada';
  progreso_pct?: number;
  permite_progreso?: boolean;
  actualizado_por?: string;
  actualizado_hora?: string;
}

export interface CustomAlertButton {
  id: string;
  nombre: string;
  prioridad: 'Baja' | 'Media' | 'Alta';
  color: string;
  sonido?: string;
}

export interface ChatAiActionSummary {
  id: string;
  kind: 'task' | 'postit' | 'calendar' | 'gym_routine' | 'gym_schedule';
  title: string;
  targetUsers: string[];
  createdBy: string;
  when?: string;
  privateOnly: boolean;
}

export interface ChatReplyRef {
  id: string;
  emisor: string;
  mensaje: string;
  tipo?: 'text' | 'audio' | 'image' | 'file';
}

export interface ChatMessage {
  id: string;
  clientTxId?: string;
  ts: number;
  emisor: string;
  destino: string;
  mensaje: string;
  tipo: 'text' | 'audio' | 'image' | 'file';
  audioUrl?: string;
  fileUrl?: string;
  fileName?: string;
  fileMime?: string;
  replyTo?: ChatReplyRef;
  reactions?: Record<string, string[]>;
  editedAt?: string;
  deletedForAll?: boolean;
  pinned?: boolean;
  forwarded?: boolean;
  hora: string;
  fecha: string;
  leido: boolean;
  oculto_para: string[];
  aiActions?: ChatAiActionSummary[];
  pending?: boolean;
}

export interface CalendarEvent {
  id: string;
  clientTxId?: string;
  fecha_hora: string;
  descripcion: string;
  usuarios_asignados: string[];
  completada: boolean;
  completado_ts?: number;
  creado_por: string;
  sonido?: string;
  notificado?: boolean;
  origen_ia?: boolean;
  rutina_id?: string;
}

export interface StorageFileItem {
  filename: string;
  originalName: string;
  descripcion?: string;
  fecha: string;
  fecha_expiracion?: string | null;
  subido_por: string;
  sizeBytes?: number;
  relativePath?: string;
  mimeType?: string;
}

export interface StorageFolder {
  id: string;
  nombre: string;
  descripcion: string;
  archivos: StorageFileItem[];
  parentId?: string | null;
  privada?: boolean;
  creado_por?: string;
  creado_en?: string;
}

export interface StorageQuotaPricing {
  pricePerGbMxn: number;
  advisorName: string;
  advisorPhone: string;
  advisorEmail: string;
}

export interface StorageQuotaRequestRecord {
  id: string;
  companyId: string;
  usuario: string;
  gbSolicitados: number;
  costoEstimadoMxn: number;
  nota?: string;
  fecha_hora: string;
  estado: 'Pendiente' | 'Aprobada' | 'Rechazada';
}

export interface StorageQuotaInfo {
  usedBytes: number;
  limitMb: number;
  limitBytes: number;
  remainingBytes: number;
  unlimited: boolean;
  pricing: StorageQuotaPricing;
  requests?: StorageQuotaRequestRecord[];
}

export interface SupplierCost {
  prov: string;
  costo_sin_impuesto: number;
  costo_con_impuesto: number;
}

export interface ProductItem {
  codigo: string;
  codigos: string[];
  fotos: string[];
  descripcion: string;
  caracteristicas?: string;
  departamento: string;
  categoria: string;
  unidad: string;
  control_inventario: boolean;
  impuestos: number;
  proveedores_costos: SupplierCost[];
  costo_neto: number;
  precios: number[];
  precios_con_impuesto: number[];
  utilidades: number[];
  precio_1: number;
  stock: number;
}

export type ProductHistoryAction = 'crear' | 'editar' | 'eliminar' | 'stock' | 'importar';

export interface ProductHistoryChange {
  campo: string;
  antes: string;
  despues: string;
}

export interface ProductHistoryEntry {
  id: string;
  fecha: string;
  fecha_hora: string;
  ts: number;
  accion: ProductHistoryAction;
  producto_codigo: string;
  producto_descripcion: string;
  usuario: string;
  usuario_id?: string;
  usuario_role?: string;
  origen: string;
  resumen: string;
  cambios?: ProductHistoryChange[];
}

export interface ClientItem {
  clave: string;
  nombre: string;
  alias?: string;
  num_precio: number;
  telefonos: string[];
  correos: string[];
  domicilios: Array<{ tipo: string; direccion: string }>;
  limite_credito: number;
  dias_credito: number;
}

export interface SupplierItem {
  nombre: string;
  alias?: string;
  logo?: string;
  telefonos: string[];
  correos: string[];
  domicilio?: string;
  comentario?: string;
}

export interface SaleLineItem {
  codigo: string;
  descripcion: string;
  cantidad: number;
  precio_venta: number;
  precio_compra: number;
  fotos?: string[];
  devuelta?: number;
}

export interface SaleRecord {
  id: number;
  fecha_registro: string;
  fecha_editada?: boolean;
  cliente: string;
  vendedor?: string;
  metodo_pago: string;
  referencia?: string;
  origen: 'Local' | 'Linea';
  gastos_adicionales: Array<{ concepto: string; monto: number }>;
  comentario?: string;
  productos: SaleLineItem[];
  total: number;
  registrado_por: string;
  devuelta_totalmente?: boolean;
  procesado_por?: string;
  caja_id?: string;
  caja_nombre?: string;
  ruta_id?: string;
  empleado_credito?: string;
}

export interface PosOrderRecord {
  id: number;
  fecha_registro: string;
  cliente: string;
  telefono?: string;
  nota?: string;
  productos: SaleLineItem[];
  total: number;
  estado: 'Pendiente' | 'Entregado' | 'Cancelado';
  registrado_por: string;
}

export interface CfdiRequestRecord {
  id: string;
  saleId: number;
  total: number;
  fecha_solicitud: string;
  rfc: string;
  razonSocial: string;
  usoCfdi: string;
  regimenFiscal: string;
  codigoPostal: string;
  correo: string;
  notas?: string;
  estado: 'Solicitada' | 'Facturada' | 'Cancelada';
  solicitado_por: string;
}

export interface ScaleConfig {
  enabled: boolean;
  prefix: string;
  pluDigits: number;
  valueMode: 'weight' | 'price';
  valueDigits: number;
  decimals: number;
  unit: 'kg' | 'g';
}

export interface ExtractedProductCandidate {
  codigo: string;
  codigos: string[];
  descripcion: string;
  caracteristicas?: string;
  departamento: string;
  categoria: string;
  unidad: string;
  impuestos: number;
  costo_neto: number;
  precio_1: number;
  precio_2: number;
  precio_3: number;
  precio_4: number;
  stock: number;
  control_inventario: boolean;
}

export interface QuoteRecord {
  id: number;
  fecha_registro: string;
  cliente: string;
  vigencia?: string;
  productos: Array<{ descripcion: string; cantidad: number; precio_venta: number }>;
  total: number;
  estado: 'Pendiente' | 'Vendida' | 'Cancelada';
  registrado_por: string;
}

export interface PurchaseDiscountEntry {
  tipo: 'pct' | 'amount';
  valor: number;
}

export interface PurchaseLineItem {
  codigo: string;
  descripcion: string;
  cantidad: number;
  precio_compra: number; // unit cost net (sin impuesto) after discounts
  costo_base?: number; // unit cost before discounts (sin impuesto)
  clave_proveedor?: string;
  unidad?: string;
  impuestos?: number;
  descuentos?: PurchaseDiscountEntry[];
  descuento_pct_total?: number;
  descuento_monto_total?: number;
  comentario?: string;
  precios?: number[];
  precios_con_impuesto?: number[];
  utilidades?: number[];
}

export interface PosPriceTierConfig {
  nombre: string;
  utilidadPct: number;
}

export interface PosCatalogConfig {
  ivaDefault: number;
  priceTiers: PosPriceTierConfig[];
  applyDefaultsOnPurchase: boolean;
}

export interface CashCutMethodSummary {
  metodo: string;
  calculado: number;
  contado: number;
  diferencia: number;
}

export interface CashCutDetail {
  periodo: string;
  notas?: string;
  denominaciones?: Record<string, number>;
  metodos: CashCutMethodSummary[];
  totalCalculado: number;
  totalContado: number;
  totalDiferencia: number;
  efectivoEntradas: number;
  efectivoSalidas: number;
  numVentas: number;
  fondo_apertura?: number;
  caja_chica_accion?: 'dejar' | 'retirar';
  caja_chica_retenida?: number;
  caja_chica_retirada?: number;
}

export interface PurchaseRecord {
  id: number;
  fecha_registro: string;
  proveedor: string;
  folio_factura?: string;
  fecha_factura?: string;
  fecha_entrega?: string;
  estado: 'Pendiente' | 'Pagada' | 'Cancelada';
  fecha_pago?: string;
  metodo_pago?: string;
  productos: PurchaseLineItem[];
  total: number;
  registrado_por: string;
  documento_adjunto?: string;
  documento_nombre?: string;
  documento_tipo?: 'factura' | 'cotizacion';
}

export interface CashMovement {
  id: string;
  fecha_hora: string;
  tipo: 'Entrada' | 'Salida' | 'Corte';
  monto: number;
  concepto: string;
  metodo_pago: string;
  usuario: string;
  corte_detalle?: CashCutDetail;
  caja_id?: string;
  caja_nombre?: string;
}

export interface AccountLedgerEntry {
  id: string;
  fecha_hora: string;
  cliente?: string;
  empleado?: string;
  tipo: 'Cargo' | 'Abono';
  monto: number;
  concepto: string;
  metodo?: string;
  referencia?: string;
  usuario: string;
}

export interface AccountingExpense {
  id: string;
  fecha_hora: string;
  categoria: string;
  monto: number;
  concepto: string;
  usuario: string;
}

export interface DishOrderItem {
  codigo: string;
  descripcion: string;
  precio: number;
  nota?: string;
}

export interface RestaurantTable {
  id: string;
  nombre: string;
  abierta_por: string;
  fecha_apertura: string;
  platillos: DishOrderItem[];
  total: number;
}

export interface RestaurantOrder {
  id: string;
  mesa_id: string;
  mesa_nombre: string;
  platillos: DishOrderItem[];
  total: number;
  estado: 'Recepcion' | 'Preparacion' | 'Terminado' | 'Entregado';
  fecha_hora: string;
  atendido_por: string;
}

export interface DayMenu {
  costo: number;
  sopa: string;
  fuerte: string;
  bebida: string;
  postre: string;
}

export type RestaurantItemCategory = 'platillos' | 'postres' | 'otros';

export interface RestaurantMenuItem {
  id: string;
  nombre: string;
  categoria: RestaurantItemCategory;
  precio: number;
  descripcion?: string;
  fotos?: string[];
  disponible?: boolean;
}

export interface AuditFieldChange {
  campo: string;
  antes: string;
  despues: string;
}

export type AuditModuleId =
  | 'sesiones'
  | 'contabilidad'
  | 'usuarios'
  | 'pos_inventario'
  | 'pos_ventas'
  | 'pos_compras'
  | 'pos_caja'
  | 'pos_clientes'
  | 'pos_proveedores'
  | 'pos_rutas'
  | 'pos_config'
  | 'restaurante'
  | 'gimnasio'
  | 'cyber'
  | 'archivos'
  | 'calendario'
  | 'tareas'
  | 'chat'
  | 'configuracion'
  | 'empresas'
  | 'sistema';

export type AuditActionType =
  | 'crear'
  | 'editar'
  | 'eliminar'
  | 'abono'
  | 'cargo'
  | 'pago'
  | 'venta'
  | 'compra'
  | 'devolucion'
  | 'sesion'
  | 'permiso'
  | 'config'
  | 'otro';

export interface AuditEntry {
  id?: string;
  fecha?: string;
  fecha_hora: string;
  ts?: number;
  usuario: string;
  usuario_role?: string;
  modulo?: AuditModuleId;
  tipo?: AuditActionType;
  accion: string;
  entidad?: string;
  detalle: string;
  cambios?: AuditFieldChange[];
  ip?: string;
}

export type SessionLogKind =
  | 'inicio_sesion'
  | 'cierre_sesion'
  | 'fin_turno'
  | 'pausa_turno'
  | 'break_salida'
  | 'break_regreso'
  | 'permiso_salida'
  | 'salir_empresa';

export interface SessionLogEntry {
  id: string;
  usuario: string;
  role: UserRole;
  tipo: SessionLogKind;
  metodo_o_motivo: string;
  minutos?: number;
  autorizado_por?: string;
  ip?: string;
  fecha: string;
  fecha_hora: string;
  ts: number;
}

export interface HelpdeskTicket {
  id: string;
  empresaId: string;
  empresa: string;
  usuario: string;
  asunto: string;
  fecha_hora: string;
  estado: 'Abierto' | 'En Proceso' | 'Resuelto';
  atendido_por?: string;
  fecha_cierre?: string;
}

export interface BreakStatus {
  motivo: string;
  hora_salida: string;
}

export interface GymPromotion {
  id: string;
  nombre: string;
  tipo: 'team' | 'multi_pago' | 'descuento_plazo' | 'general';
  personasIncluidas: number;
  mesesIncluidos: number;
  aniosIncluidos: number;
  descuentoPorcentaje: number;
  precioPromocional: number;
  numeroPagosPermitidos: number;
  descripcion: string;
  activa: boolean;
}

export interface GymExerciseItem {
  nombre: string;
  grupoMuscular: string;
  series: string;
  repeticiones: string;
  descanso: string;
  notas?: string;
}

export interface GymRoutineVisualSpec {
  poseKey: 'bench_press' | 'squat' | 'deadlift' | 'pullup' | 'plank' | 'cardio' | 'dumbbell' | 'stretch';
  muscleFocus: string;
  accentHex: string;
  coachTips: string[];
  visualSummary: string;
}

export interface GymRoutine {
  id: string;
  titulo: string;
  categoria: string;
  nivel: 'Principiante' | 'Intermedio' | 'Avanzado';
  descripcion: string;
  ejercicios: GymExerciseItem[];
  imagenes: string[];
  visualSpec?: GymRoutineVisualSpec;
  creadoPor: string;
  fechaCreacion: string;
}

export interface GymPaymentEntry {
  id: string;
  fecha: string;
  monto: number;
  metodoPago: string;
  concepto: string;
  cobradoPor: string;
}

export interface GymMembership {
  id: string;
  nombre: string;
  usuarioVinculado?: string;
  telefono?: string;
  correo?: string;
  coachAsignado?: string;
  planTipo: 'Mensual' | 'Anual' | 'Personalizado';
  mesesPagados: number;
  aniosPagados: number;
  fechaInicio: string;
  fechaVencimiento: string;
  promocionId?: string;
  promocionNombre?: string;
  personasTeam: string[];
  montoTotal: number;
  montoPagado: number;
  pagos: GymPaymentEntry[];
  rutinaIds: string[];
  notas?: string;
}

export interface GymVisitRecord {
  id: string;
  memberId: string;
  memberName: string;
  usuarioVinculado?: string;
  fecha: string;
  hora: string;
  rutinaId?: string;
  rutinaTitulo?: string;
  notas?: string;
  registradoPor: string;
}

export interface BootstrapData {
  company: PublicCompany;
  me: PublicUser;
  sys: SystemConfig;
  usuarios: Array<{
    id?: string;
    nombre: string;
    correo: string;
    role: UserRole;
    modulos?: ModulePermissions;
    foto?: string;
  }>;
  onlineUsers: string[];
  breaks: Record<string, BreakStatus>;
  alertas: AlertItem[];
  botones: CustomAlertButton[];
  chatSidebar: ChatMessage[];
  noLeidos: Record<string, number>;
  tareasCal: CalendarEvent[];
  almacen: StorageFolder[];
  inventario: ProductItem[];
  ventas: SaleRecord[];
  clientes: ClientItem[];
  proveedores: SupplierItem[];
  compras: PurchaseRecord[];
  caja: CashMovement[];
  cotizaciones: QuoteRecord[];
  cuentasClientes: AccountLedgerEntry[];
  cuentasEmp: AccountLedgerEntry[];
  contabilidad: AccountingExpense[];
  auditoria: AuditEntry[];
  sesionesLog?: SessionLogEntry[];
  priorSessionToday?: boolean;
  mesasRestaurante: RestaurantTable[];
  pedidosRestaurante: RestaurantOrder[];
  menuDia: DayMenu;
  menuRestaurante?: RestaurantMenuItem[];
  helpdesk: HelpdeskTicket[];
  gymMembers?: GymMembership[];
  gymPromos?: GymPromotion[];
  gymRoutines?: GymRoutine[];
  gymVisits?: GymVisitRecord[];
  globalUi?: GlobalUiConfig;
}

export type ModuleKey =
  | 'inicio'
  | 'usuario'
  | 'archivos'
  | 'punto_venta'
  | 'restaurante'
  | 'gimnasio'
  | 'calendario'
  | 'contabilidad'
  | 'admin'
  | 'actualizaciones'
  | 'cyber'
  | `area:${string}`;

export type PosDashboardLayoutId =
  | 'clasico'
  | 'invertido'
  | 'supermercado'
  | 'tactil_pro'
  | 'compacto_lista'
  | 'ejecutivo_kpi'
  | 'boutique_visual'
  | 'terminal_oscuro'
  | 'flujo_horizontal'
  | 'express_mostrador';

export interface PosRegisterDef {
  id: string;
  numero: string;
  nombre: string;
  sucursal: string;
  activa: boolean;
}

export interface PosBranchDef {
  id: string;
  nombre: string;
  direccion?: string;
  telefono?: string;
  esPrincipal?: boolean;
}

export interface PosTicketFormatConfig {
  encabezado: string;
  piePagina: string;
  paginaWeb: string;
  telefonoEmpresa: string;
  direccionEmpresa: string;
  saludoDigital: string;
  // Sucursal
  mostrarAlmacen: boolean;
  mostrarLogotipo: boolean;
  mostrarTelefono: boolean;
  // General
  mostrarUsuario: boolean;
  mostrarVendedor: boolean;
  mostrarLeyendaImpuestos: boolean;
  mostrarDescuento: boolean;
  mostrarTipoCambio: boolean;
  mostrarCodigoQR: boolean;
  mostrarComentario: boolean;
  mostrarCodigoDocumento: boolean;
  // Cliente
  mostrarDomicilioCliente: boolean;
  // Producto
  mostrarClaveProducto: boolean;
  mostrarComentarioProducto: boolean;
  desglosarPaquetes: boolean;
  desglosarLotes: boolean;
}

export interface PosDigitalDispatchConfig {
  evitarImpresionAutomatica: boolean;
  whatsappEnabled: boolean;
  whatsappPhone: string;
  whatsappLinked: boolean;
  whatsappLastLinkedAt?: string;
  whatsappTemplate: string;
  gmailEnabled: boolean;
  gmailAddress: string;
  gmailSubjectTemplate: string;
  gmailTemplate: string;
}

export interface PosSettingsConfig {
  dashboardLayout: PosDashboardLayoutId;
  registers: PosRegisterDef[];
  branches: PosBranchDef[];
  ticketFormat: PosTicketFormatConfig;
  digitalDispatch: PosDigitalDispatchConfig;
}

export interface DeliveryRouteLine {
  codigo: string;
  descripcion: string;
  cantidad_enviada: number;
  cantidad_vendida: number;
  cantidad_recibida: number;
  cantidad_devuelta: number;
  precio_unitario: number;
  precio_compra?: number;
  unidad?: string;
}

export interface DeliveryRouteRecord {
  id: string;
  folio: number;
  tipo: 'venta_ruta' | 'traslado_bodega';
  estado: 'En Ruta' | 'Liquidada' | 'Recibida en Bodega' | 'Cancelada';
  repartidor: string;
  vehiculo?: string;
  origen_bodega: string;
  destino_bodega?: string;
  cliente_referencia?: string;
  fecha_salida: string;
  fecha_cierre?: string;
  comentario?: string;
  notas_cierre?: string;
  productos: DeliveryRouteLine[];
  total_cargado: number;
  total_vendido?: number;
  tickets_generados?: number[];
  creado_por: string;
  cerrado_por?: string;
}

export interface DigitalDispatchLog {
  id: string;
  fecha_hora: string;
  tipo: 'ticket' | 'cotizacion' | 'factura';
  folio: number;
  canal: 'whatsapp' | 'gmail';
  destino: string;
  cliente: string;
  total: number;
  enviado_por: string;
}

export interface CyberRatePackage {
  id: string;
  nombre: string;
  minutos: number;
  precio: number;
}

export interface CyberConfigPublic {
  servidorNombre: string;
  servidorUrl: string;
  tarifaHora: number;
  tarifaMinuto: number;
  cargoMinimo: number;
  minutosMinimos: number;
  redondeoMultiplo: number;
  mensajeBloqueo: string;
  paquetes: CyberRatePackage[];
  offlineAdminConfigured: boolean;
  offlineAdminUsuario?: string;
  offlineAdminUpdatedAt?: string;
  updatedAt?: string;
}

export type CyberStationStatus =
  | 'disponible'
  | 'en_uso'
  | 'libre'
  | 'pausada'
  | 'agotada'
  | 'admin_libre';

export interface CyberStation {
  id: string;
  nombre: string;
  grupo: 'Cyber' | 'Videojuegos' | 'VIP' | 'Impresiones';
  token: string;
  ipLabel?: string;
  notas?: string;
  tarifaHoraCustom?: number;
  estado: CyberStationStatus;
  cliente?: string;
  modo: 'ninguno' | 'fijo' | 'libre' | 'admin_libre';
  inicioTs?: number | null;
  finTs?: number | null;
  pausadoTs?: number | null;
  segundosPausados?: number;
  segundosRestantesAlPausar?: number;
  minutosContratados?: number;
  precioAcordado?: number;
  desbloqueadoPor?: string;
  lastSeenTs?: number | null;
  lastSeenIp?: string;
  lastAgentVersion?: string;
  registradoPor?: string;
  creadoAt: string;
}

export interface CyberSessionRecord {
  id: string;
  stationId: string;
  stationNombre: string;
  cliente: string;
  modo: 'fijo' | 'libre' | 'admin_libre';
  fecha: string;
  inicioHora: string;
  finHora: string;
  minutosUsados: number;
  total: number;
  metodoPago: string;
  folioVenta?: number;
  cobradoPor: string;
  notas?: string;
}

export interface CyberStatePayload {
  config: CyberConfigPublic;
  stations: CyberStation[];
  sessions: CyberSessionRecord[];
  serverTimeTs: number;
}


