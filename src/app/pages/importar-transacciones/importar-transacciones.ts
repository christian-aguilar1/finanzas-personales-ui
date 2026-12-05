import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { MessageService } from 'primeng/api';
import { ImportacionService } from '../../services/importacion.service';
import { CuentaService } from '../../services/cuenta.service';
import { CategoriaService } from '../../services/categoria.service';
import { CambiosFinancierosService } from '../../services/cambios-financieros.service';
import { Cuenta } from '../../models/cuenta.model';
import { Categoria } from '../../models/categoria.model';
import { AnalisisImportacion, MovimientoPropuesto } from '../../models/importacion.model';
import { TipoTransaccion, TransaccionRequest } from '../../models/transaccion.model';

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

interface OpcionCategoria {
  id: number;
  etiqueta: string;
}

@Component({
  selector: 'app-importar-transacciones',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './importar-transacciones.html',
  styleUrls: ['./importar-transacciones.css'],
})
export class ImportarTransaccionesComponent implements OnInit, OnDestroy {
  static readonly MAX_BYTES = 10 * 1024 * 1024;
  readonly formatos = '.pdf,.xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp';
  readonly medios = ['DEBITO', 'CREDITO', 'EFECTIVO', 'PREPAGO', 'TRANSFERENCIA', 'OTRO'];

  paso: PasoImportacion = 'SUBIR';
  archivo: File | null = null;
  arrastrando = false;
  error = '';

  cuentas: Cuenta[] = [];
  private categorias: Categoria[] = [];
  private opciones: Record<string, OpcionCategoria[]> = { EGRESO: [], INGRESO: [] };

  analisis: AnalisisImportacion | null = null;
  filas: FilaImportacion[] = [];
  cuentaId: number | null = null;
  periodoFacturacion = '';
  medio = 'DEBITO';

  private suscripcion?: Subscription;

  constructor(
    private importacionService: ImportacionService,
    private cuentaService: CuentaService,
    private categoriaService: CategoriaService,
    private cambios: CambiosFinancierosService,
    private messageService: MessageService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.cuentaService.obtenerCuentas().subscribe({
      next: (cuentas) => (this.cuentas = cuentas),
      error: () => (this.error = 'No se pudieron cargar las cuentas'),
    });
    this.categoriaService.obtenerCategorias().subscribe({
      next: (categorias) => this.prepararCategorias(categorias),
      error: () => (this.error = 'No se pudieron cargar las categorías'),
    });
  }

  ngOnDestroy(): void {
    this.suscripcion?.unsubscribe();
  }

  seleccionarArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    this.elegir(input.files?.[0] ?? null);
    input.value = '';
  }

  soltarArchivo(evento: DragEvent): void {
    evento.preventDefault();
    this.arrastrando = false;
    this.elegir(evento.dataTransfer?.files?.[0] ?? null);
  }

  arrastrarSobre(evento: DragEvent): void {
    evento.preventDefault();
    this.arrastrando = true;
  }

  elegir(archivo: File | null): void {
    this.error = '';
    if (!archivo) return;
    if (archivo.size > ImportarTransaccionesComponent.MAX_BYTES) {
      this.archivo = null;
      this.error = 'El archivo supera el máximo de 10 MB';
      return;
    }
    this.archivo = archivo;
  }

  analizar(): void {
    if (!this.archivo) return;
    this.error = '';
    this.paso = 'ANALIZANDO';
    this.suscripcion?.unsubscribe();
    this.suscripcion = this.importacionService
      .iniciarAnalisis(this.archivo)
      .pipe(switchMap((jobId) => this.importacionService.esperarResultado(jobId)))
      .subscribe({
        next: (analisis) => this.cargarPropuesta(analisis),
        error: (e) => {
          this.paso = 'SUBIR';
          this.error = this.mensajeError(e, 'No se pudo analizar el archivo');
        },
      });
  }

  cargarPropuesta(analisis: AnalisisImportacion): void {
    this.analisis = analisis;
    this.cuentaId = analisis.cuentaId;
    this.medio = analisis.medio ?? this.medioSegunCuenta(analisis.cuentaId);
    this.periodoFacturacion = analisis.periodoFacturacion ?? '';
    this.filas = analisis.movimientos.map((m) => this.aFila(m));
    this.paso = 'REVISAR';
  }

  cambiarCuenta(cuentaId: number | null): void {
    this.cuentaId = cuentaId;
    this.medio = this.medioSegunCuenta(cuentaId);
  }

  opcionesPara(tipo: TipoTransaccion): OpcionCategoria[] {
    return this.opciones[tipo] ?? [];
  }

  cambiarTipo(fila: FilaImportacion, tipo: TipoTransaccion): void {
    fila.tipo = tipo;
    if (fila.categoriaSel !== null && !this.opcionesPara(tipo).some((o) => o.id === fila.categoriaSel)) {
      fila.categoriaSel = null;
    }
  }

  marcarTodas(incluir: boolean): void {
    this.filas.forEach((f) => (f.incluir = incluir));
  }

  get seleccionadas(): FilaImportacion[] {
    return this.filas.filter((f) => f.incluir);
  }

  get todasMarcadas(): boolean {
    return this.filas.length > 0 && this.filas.every((f) => f.incluir);
  }

  get totalEgresos(): number {
    return this.sumar('EGRESO');
  }

  get totalIngresos(): number {
    return this.sumar('INGRESO');
  }

  get sinCategoria(): number {
    return this.seleccionadas.filter((f) => f.categoriaSel === null).length;
  }

  get nombreCuenta(): string {
    return this.cuentas.find((c) => c.id === this.cuentaId)?.nombre ?? 'sin cuenta elegida';
  }

  get puedeConfirmar(): boolean {
    return (
      this.paso === 'REVISAR' &&
      this.cuentaId !== null &&
      this.seleccionadas.length > 0 &&
      this.seleccionadas.every((f) => !!f.fecha && f.monto > 0)
    );
  }

  confirmar(): void {
    if (!this.puedeConfirmar || this.cuentaId === null) return;
    const cuentaId = this.cuentaId;
    const requests = this.seleccionadas.map((f) => this.aRequest(f, cuentaId));
    this.error = '';
    this.paso = 'GUARDANDO';
    this.importacionService.confirmar(requests).subscribe({
      next: (resultado) => {
        this.messageService.add({
          severity: 'success',
          summary: 'Movimientos importados',
          detail: `Se agregaron ${resultado.creadas} movimientos`,
        });
        this.cambios.notificar();
        this.router.navigate(['/transacciones']);
      },
      error: (e) => {
        this.paso = 'REVISAR';
        this.error = this.mensajeError(e, 'No se pudieron guardar los movimientos');
      },
    });
  }

  reiniciar(): void {
    this.suscripcion?.unsubscribe();
    this.paso = 'SUBIR';
    this.archivo = null;
    this.analisis = null;
    this.filas = [];
    this.error = '';
  }

  aRequest(fila: FilaImportacion, cuentaId: number): TransaccionRequest {
    const categoria = this.categorias.find((c) => c.id === fila.categoriaSel) ?? null;
    const credito = this.medio === 'CREDITO';
    return {
      cuentaId,
      tipo: fila.tipo,
      fecha: fila.fecha,
      periodoFacturacion: credito && this.periodoFacturacion ? this.periodoFacturacion : null,
      monto: Number(fila.monto),
      categoriaId: categoria ? categoria.parentId ?? categoria.id : null,
      subcategoriaId: categoria?.parentId ? categoria.id : null,
      medio: this.medio,
      comercioId: null,
      descripcion: fila.descripcion.trim().slice(0, 300),
      esRecurrente: false,
      totalCuotas: credito && fila.cuotaActual && fila.totalCuotas ? fila.totalCuotas : null,
      cuotaActual: credito && fila.cuotaActual && fila.totalCuotas ? fila.cuotaActual : null,
      tagIds: [],
    };
  }

  private aFila(m: MovimientoPropuesto): FilaImportacion {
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

  private prepararCategorias(categorias: Categoria[]): void {
    // Las de préstamo exigen datos que el archivo no trae; se registran desde el formulario.
    this.categorias = categorias.filter((c) => !c.codigoSistema?.startsWith('PRESTAMO'));
    const porNombre = (a: Categoria, b: Categoria) => a.nombre.localeCompare(b.nombre, 'es');
    for (const tipo of ['EGRESO', 'INGRESO']) {
      const delTipo = this.categorias.filter((c) => c.tipo === tipo);
      this.opciones[tipo] = delTipo
        .filter((c) => !c.parentId)
        .sort(porNombre)
        .flatMap((padre) => [
          { id: padre.id, etiqueta: padre.nombre },
          ...delTipo
            .filter((h) => h.parentId === padre.id)
            .sort(porNombre)
            .map((h) => ({ id: h.id, etiqueta: `${padre.nombre} › ${h.nombre}` })),
        ]);
    }
  }

  private medioSegunCuenta(cuentaId: number | null): string {
    const tipo = this.cuentas.find((c) => c.id === cuentaId)?.tipo?.trim().toUpperCase();
    return tipo === 'CREDITO' ? 'CREDITO' : 'DEBITO';
  }

  private sumar(tipo: TipoTransaccion): number {
    return this.seleccionadas.filter((f) => f.tipo === tipo).reduce((s, f) => s + (Number(f.monto) || 0), 0);
  }

  private mensajeError(e: unknown, porDefecto: string): string {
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
}
