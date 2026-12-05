import { TipoTransaccion } from './transaccion.model';

export type EstadoImportacion = 'PENDIENTE' | 'LISTO' | 'ERROR';

export interface MovimientoPropuesto {
  fecha: string;
  descripcion: string;
  monto: number;
  tipo: TipoTransaccion;
  categoriaId: number | null;
  subcategoriaId: number | null;
  cuotaActual: number | null;
  totalCuotas: number | null;
  posibleDuplicado: boolean;
  advertencias: string[];
}

export interface CategoriaConteo {
  categoriaId: number | null;
  nombre: string;
  cantidad: number;
  total: number;
}

export interface ResumenImportacion {
  cantidad: number;
  totalEgresos: number;
  totalIngresos: number;
  fechaDesde: string | null;
  fechaHasta: string | null;
  sinCategoria: number;
  posiblesDuplicados: number;
  porCategoria: CategoriaConteo[];
}

/** Propuesta de la IA: nada está guardado hasta confirmar. */
export interface AnalisisImportacion {
  archivo: string;
  cuentaId: number | null;
  cuentaNombre: string | null;
  periodoFacturacion: string | null;
  medio: string | null;
  observaciones: string;
  resumen: ResumenImportacion;
  movimientos: MovimientoPropuesto[];
}

export interface EstadoAnalisis {
  jobId: string;
  estado: EstadoImportacion;
  resultado: AnalisisImportacion | null;
  error: string | null;
}

export interface ResultadoConfirmacion {
  creadas: number;
  ids: number[];
}

/** Análisis de archivos disponibles en la semana (lunes a domingo, hora de Chile). */
export interface CupoImportacion {
  limite: number;
  usados: number;
  restantes: number;
  /** yyyy-MM-dd del lunes en que se renueva. */
  renuevaEl: string;
}
