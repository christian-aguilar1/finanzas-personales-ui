export type FrecuenciaRecurrencia = 'MENSUAL' | 'TRIMESTRAL' | 'CUATRIMESTRAL' | 'SEMESTRAL' | 'ANUAL';
export const FRECUENCIAS_RECURRENCIA: {valor: FrecuenciaRecurrencia; etiqueta: string}[] = [
  {valor: 'MENSUAL', etiqueta: 'Mensual'},
  {valor: 'TRIMESTRAL', etiqueta: 'Trimestral'},
  {valor: 'CUATRIMESTRAL', etiqueta: 'Cuatrimestral'},
  {valor: 'SEMESTRAL', etiqueta: 'Semestral'},
  {valor: 'ANUAL', etiqueta: 'Anual'},
];

export type TipoTransaccion = 'INGRESO' | 'EGRESO';
export type ModoBusquedaTransacciones = 'PERIODO_FACTURACION' | 'FECHA_TRANSACCION';
export type ModoFechaFiltro = 'PREDEFINIDO' | 'RANGO';

export interface Transaccion {
  id: number;
  fecha: string;
  periodoFacturacion?: string;
  monto: number;
  tipo: TipoTransaccion;
  esRecurrente?: boolean;
  nombreRecurrente?: string | null;
  frecuenciaRecurrencia?: FrecuenciaRecurrencia | null;
  cuotaActual?: number | null;
  totalCuotas?: number | null;
  descripcion?: string;
  comercioId?: number | null;
  comercioNombre?: string | null;
  cuentaId?: number;
  cuentaNombre?: string;
  categoriaId?: number;
  categoriaNombre?: string;
  categoriaEsHija?: boolean | null;
  categoriaPadreId?: number | null;
  categoriaPadreNombre?: string;
  prestamoPersona?: string | null;
  prestamoFechaDevolucion?: string | null;
  prestamoOrigenId?: number | null;
  /** Préstamos que salda la devolución; lo devuelto se reparte del más antiguo al más nuevo. */
  prestamoOrigenIds?: number[] | null;
  prestamoMontoDevuelto?: number | null;
  categoriaCodigoSistema?: string | null;
  /** false: no cuenta en los ingresos ni egresos del mes, pero sí mueve el saldo. */
  incluirEnTotales?: boolean;
}

/** Las transacciones antiguas no traen el campo: se cuentan en los totales. */
export const cuentaEnTotales = (t: Pick<Transaccion, 'incluirEnTotales'>): boolean =>
  t.incluirEnTotales !== false;

/**
 * El pago de la tarjeta de crédito no es un ingreso ni un gasto del mes: las compras que paga ya
 * se registraron una a una. Sí mueve el saldo de la cuenta con la que se pagó (eso lo calcula el backend).
 */
export const esPagoTarjeta = (t: Pick<Transaccion, 'categoriaCodigoSistema'>): boolean =>
  t.categoriaCodigoSistema === 'PAGO_TARJETA_CREDITO';

export interface TransaccionRequest {
  cuentaId: number;
  tipo: TipoTransaccion;
  fecha: string;
  periodoFacturacion: string | null;
  monto: number;
  categoriaId: number | null;
  subcategoriaId: number | null;
  medio: string;
  comercioId: number | null;
  descripcion: string;
  esRecurrente: boolean;
  nombreRecurrente?: string | null;
  frecuenciaRecurrencia?: FrecuenciaRecurrencia | null;
  totalCuotas: number | null;
  cuotaActual: number | null;
  tagIds: number[];
  prestamoPersona?: string | null;
  prestamoFechaDevolucion?: string | null;
  prestamoOrigenId?: number | null;
  /** Préstamos que salda la devolución; lo devuelto se reparte del más antiguo al más nuevo. */
  prestamoOrigenIds?: number[] | null;
  prestamoMontoDevuelto?: number | null;
  /** false la deja fuera de los ingresos y egresos del mes; si se omite, cuenta. */
  incluirEnTotales?: boolean;
}

export type CrearTransaccionRequest = TransaccionRequest;

export type PeriodoFiltro = 'HOY' | 'ULTIMOS_7_DIAS' | 'ULTIMOS_30_DIAS' | 'MES_ACTUAL';

export interface FiltroTransacciones {
  modoBusqueda: ModoBusquedaTransacciones;
  modoFecha: ModoFechaFiltro;
  periodo: PeriodoFiltro;
  fechaDesde: string | null;
  fechaHasta: string | null;
  /** `yyyy-MM`, o `TODOS`. */
  mesFacturacion: string | null;
  tipo: 'TODOS' | TipoTransaccion;
  cuentaId: number | null;
  categoriaId: number | null;
  /** Texto libre que el backend busca dentro de los demás filtros; se guarda con ellos. */
  busqueda?: string | null;
}

export interface ProyeccionCategoria {
  categoriaPadreId: number | null;
  categoriaNombre: string;
  total: number;
  cantidad: number;
}

export interface ProyeccionTransaccion {
  descripcion?: string | null;
  cuenta?: string | null;
  categoria: string;
  cuota?: string | null;
  fecha: string;
  monto: number;
  tipo: TipoTransaccion;
  /** true si ya está registrada en el periodo en curso; false si está proyectada. */
  esRealizada: boolean;
  cuentaId?: number | null;
  categoriaId?: number | null;
  subcategoriaId?: number | null;
  comercioId?: number | null;
  comercioNombre?: string | null;
  medio?: string | null;
  esRecurrente?: boolean;
  nombreRecurrente?: string | null;
  frecuenciaRecurrencia?: FrecuenciaRecurrencia | null;
  cuotaActual?: number | null;
  totalCuotas?: number | null;
  transaccionId?: number | null;
  incluirEnTotales?: boolean;
}

export interface Proyeccion {
  periodo: string;
  ingresoTotal: number;
  egresoTotal: number;
  /** Neto de lo marcado fuera de los totales: no es ingreso ni gasto, pero mueve el saldo. */
  netoFueraDeTotales?: number;
  total: number;
  saldoInicio?: number;
  ingresosPorCategoria: ProyeccionCategoria[];
  egresosPorCategoria: ProyeccionCategoria[];
  transacciones: ProyeccionTransaccion[];
  transaccionesOmitidas?: ProyeccionTransaccion[];
}

export interface PaginaTransacciones {
  _embedded: {
    transaccionResponseList: Transaccion[];
  };
  _links: {
    first?: { href: string };
    self: { href: string };
    next?: { href: string };
    last?: { href: string };
  };
  /**
   * Saldo con el que abre el periodo consultado (arrastre acumulado). Lo
   * calcula el backend; si no viene, la vista no lo inventa.
   */
  saldoInicio?: number;
  /** Alias del mismo concepto que usa el backend en algunas respuestas. */
  arrastre?: number;
  page: {
    size: number;
    totalElements: number;
    totalPages: number;
    number: number;
  };
}

export {};

