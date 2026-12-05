import { Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { MessageService } from 'primeng/api';
import { ImportacionService } from './importacion.service';
import { AnalisisImportacion, MovimientoPropuesto } from '../models/importacion.model';
import { TipoTransaccion } from '../models/transaccion.model';

export type PasoImportacion = 'SUBIR' | 'ANALIZANDO' | 'REVISAR' | 'GUARDANDO';

/** Fila editable de la vista previa. {@code categoriaSel} puede ser una categoría o una subcategoría. */
export interface FilaImportacion {
  incluir: boolean;
  fecha: string;
  descripcion: string;
  monto: number;
  tipo: TipoTransaccion;
  categoriaSel: number | null;
  cuotaActual: number | null;
  totalCuotas: number | null;
  posibleDuplicado: boolean;
  advertencias: string[];
}

interface EstadoGuardado {
  paso: PasoImportacion;
  jobId: string | null;
  nombreArchivo: string;
  analisis: AnalisisImportacion | null;
  filas: FilaImportacion[];
  cuentaId: number | null;
  medio: string;
  periodoFacturacion: string;
}

/**
 * Importación en curso, independiente de la página: el análisis sigue mientras el usuario navega
 * y la propuesta (con sus ediciones) se conserva en localStorage hasta confirmar o cancelar.
 */
@Injectable({ providedIn: 'root' })
export class ImportacionEnCursoService {
  static readonly CLAVE = 'importacion-en-curso';

  readonly paso = signal<PasoImportacion>('SUBIR');
  readonly nombreArchivo = signal('');
  error = '';
  jobId: string | null = null;
  analisis: AnalisisImportacion | null = null;
  filas: FilaImportacion[] = [];
  cuentaId: number | null = null;
  medio = 'DEBITO';
  periodoFacturacion = '';
  /** La página de importación está abierta; si no, al terminar se avisa con un toast. */
  paginaAbierta = false;

  private sondeo?: Subscription;

  constructor(
    private importacionService: ImportacionService,
    private messageService: MessageService
  ) {
    this.restaurar();
    window.addEventListener('beforeunload', () => this.persistir());
  }

  get activa(): boolean {
    return this.paso() !== 'SUBIR';
  }

  iniciar(archivo: File): void {
    this.detenerSondeo();
    this.limpiarPropuesta();
    this.error = '';
    this.nombreArchivo.set(archivo.name);
    this.paso.set('ANALIZANDO');
    this.sondeo = this.importacionService.iniciarAnalisis(archivo).subscribe({
      next: (jobId) => {
        this.jobId = jobId;
        this.persistir();
        this.esperar(jobId);
      },
      error: (e) => this.fallar(e),
    });
  }

  /** Descarta la importación en cualquier paso y corta el análisis en el backend. */
  cancelar(): void {
    this.detenerSondeo();
    if (this.jobId && this.paso() === 'ANALIZANDO') {
      this.importacionService.cancelar(this.jobId).subscribe({ error: () => undefined });
    }
    this.reiniciar();
  }

  /** Vuelve al inicio sin avisar al backend (por ejemplo, después de confirmar). */
  reiniciar(): void {
    this.detenerSondeo();
    this.jobId = null;
    this.error = '';
    this.nombreArchivo.set('');
    this.limpiarPropuesta();
    this.paso.set('SUBIR');
    localStorage.removeItem(ImportacionEnCursoService.CLAVE);
  }

  cargarPropuesta(analisis: AnalisisImportacion, medioPorDefecto: string): void {
    this.analisis = analisis;
    this.cuentaId = analisis.cuentaId;
    this.medio = analisis.medio ?? medioPorDefecto;
    this.periodoFacturacion = analisis.periodoFacturacion ?? '';
    this.filas = analisis.movimientos.map((m) => aFila(m));
    this.paso.set('REVISAR');
    this.persistir();
  }

  marcarGuardando(guardando: boolean): void {
    this.paso.set(guardando ? 'GUARDANDO' : 'REVISAR');
  }

  persistir(): void {
    if (this.paso() === 'SUBIR') return;
    const estado: EstadoGuardado = {
      // Un guardado interrumpido se retoma en revisión: el backend confirma todo o nada.
      paso: this.paso() === 'GUARDANDO' ? 'REVISAR' : this.paso(),
      jobId: this.jobId,
      nombreArchivo: this.nombreArchivo(),
      analisis: this.analisis,
      filas: this.filas,
      cuentaId: this.cuentaId,
      medio: this.medio,
      periodoFacturacion: this.periodoFacturacion,
    };
    try {
      localStorage.setItem(ImportacionEnCursoService.CLAVE, JSON.stringify(estado));
    } catch {
      // Sin espacio: la importación sigue en memoria mientras la pestaña esté abierta.
    }
  }

  private restaurar(): void {
    let estado: EstadoGuardado | null = null;
    try {
      estado = JSON.parse(localStorage.getItem(ImportacionEnCursoService.CLAVE) ?? 'null');
    } catch {
      estado = null;
    }
    if (!estado || (estado.paso !== 'ANALIZANDO' && estado.paso !== 'REVISAR')) {
      localStorage.removeItem(ImportacionEnCursoService.CLAVE);
      return;
    }
    this.jobId = estado.jobId;
    this.nombreArchivo.set(estado.nombreArchivo ?? '');
    this.analisis = estado.analisis;
    this.filas = estado.filas ?? [];
    this.cuentaId = estado.cuentaId;
    this.medio = estado.medio ?? 'DEBITO';
    this.periodoFacturacion = estado.periodoFacturacion ?? '';
    if (estado.paso === 'REVISAR' && this.analisis) {
      this.paso.set('REVISAR');
    } else if (estado.paso === 'ANALIZANDO' && this.jobId) {
      this.paso.set('ANALIZANDO');
      this.esperar(this.jobId);
    } else {
      this.reiniciar();
    }
  }

  private esperar(jobId: string): void {
    this.detenerSondeo();
    this.sondeo = this.importacionService.esperarResultado(jobId).subscribe({
      next: (analisis) => {
        this.cargarPropuesta(analisis, 'DEBITO');
        if (!this.paginaAbierta) {
          this.messageService.add({
            severity: 'success',
            summary: 'Análisis listo',
            detail: `${analisis.movimientos.length} movimientos de ${this.nombreArchivo()} esperan tu revisión en Importar archivo`,
            life: 8000,
          });
        }
      },
      error: (e) => this.fallar(e),
    });
  }

  private fallar(e: unknown): void {
    const mensaje = mensajeError(e, 'No se pudo analizar el archivo');
    const archivo = this.nombreArchivo();
    this.reiniciar();
    this.error = mensaje;
    if (!this.paginaAbierta) {
      this.messageService.add({ severity: 'error', summary: `No se pudo analizar ${archivo}`, detail: mensaje, life: 8000 });
    }
  }

  private limpiarPropuesta(): void {
    this.analisis = null;
    this.filas = [];
    this.cuentaId = null;
    this.medio = 'DEBITO';
    this.periodoFacturacion = '';
  }

  private detenerSondeo(): void {
    this.sondeo?.unsubscribe();
    this.sondeo = undefined;
  }
}

function aFila(m: MovimientoPropuesto): FilaImportacion {
  return {
    // Los posibles duplicados quedan fuera salvo que el usuario los marque.
    incluir: !m.posibleDuplicado,
    fecha: m.fecha,
    descripcion: m.descripcion,
    monto: m.monto,
    tipo: m.tipo,
    categoriaSel: m.subcategoriaId ?? m.categoriaId,
    cuotaActual: m.cuotaActual,
    totalCuotas: m.totalCuotas,
    posibleDuplicado: m.posibleDuplicado,
    advertencias: m.advertencias ?? [],
  };
}

export function mensajeError(e: unknown, porDefecto: string): string {
  if (e instanceof HttpErrorResponse) {
    const cuerpo = e.error as { message?: string; fieldErrors?: Record<string, string> } | null;
    if (cuerpo?.message) return cuerpo.message;
    if (cuerpo?.fieldErrors) return Object.values(cuerpo.fieldErrors).join('. ');
    return porDefecto;
  }
  if (e instanceof Error && e.name === 'TimeoutError') {
    return 'El análisis está tardando demasiado. Inténtalo con un archivo más pequeño';
  }
  return e instanceof Error && e.message ? e.message : porDefecto;
}
