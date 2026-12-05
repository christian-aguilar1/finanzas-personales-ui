import { Component, OnDestroy, OnInit, effect, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ImportacionService } from '../../services/importacion.service';
import {
  FilaImportacion,
  ImportacionEnCursoService,
  mensajeError,
} from '../../services/importacion-en-curso.service';
import { CuentaService } from '../../services/cuenta.service';
import { CategoriaService } from '../../services/categoria.service';
import { CambiosFinancierosService } from '../../services/cambios-financieros.service';
import { Cuenta } from '../../models/cuenta.model';
import { Categoria } from '../../models/categoria.model';
import { TipoTransaccion, TransaccionRequest } from '../../models/transaccion.model';
import { CupoImportacion } from '../../models/importacion.model';

interface OpcionCategoria {
  id: number;
  etiqueta: string;
}

/**
 * Vista de la importación en curso. El estado vive en {@link ImportacionEnCursoService}, así que
 * se puede salir de la página mientras la IA analiza y volver después a revisar.
 */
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

  archivo: File | null = null;
  arrastrando = false;
  private errorLocal = '';
  /** Análisis que le quedan al usuario esta semana; null mientras carga o si falló la consulta. */
  readonly cupo = signal<CupoImportacion | null>(null);

  cuentas: Cuenta[] = [];
  private categorias: Categoria[] = [];
  private opciones: Record<string, OpcionCategoria[]> = { EGRESO: [], INGRESO: [] };

  constructor(
    readonly estado: ImportacionEnCursoService,
    private importacionService: ImportacionService,
    private cuentaService: CuentaService,
    private categoriaService: CategoriaService,
    private cambios: CambiosFinancierosService,
    private messageService: MessageService,
    private router: Router
  ) {
    // Al volver a subir (inicio, error, 429, cancelación o tras guardar) se pide el cupo real; al
    // iniciar un análisis se descuenta de inmediato, porque el backend lo cuenta apenas lo recibe.
    effect(() => {
      const paso = this.estado.paso();
      untracked(() => {
        if (paso === 'SUBIR') this.cargarCupo();
        else if (paso === 'ANALIZANDO') this.descontarCupo();
      });
    });
  }

  ngOnInit(): void {
    this.estado.paginaAbierta = true;
    this.cuentaService.obtenerCuentas().subscribe({
      next: (cuentas) => (this.cuentas = cuentas),
      error: () => (this.errorLocal = 'No se pudieron cargar las cuentas'),
    });
    this.categoriaService.obtenerCategorias().subscribe({
      next: (categorias) => this.prepararCategorias(categorias),
      error: () => (this.errorLocal = 'No se pudieron cargar las categorías'),
    });
  }

  ngOnDestroy(): void {
    // El análisis sigue en segundo plano; solo se guardan las ediciones de la vista previa.
    this.estado.paginaAbierta = false;
    this.estado.persistir();
  }

  get paso() {
    return this.estado.paso();
  }

  get error(): string {
    return this.errorLocal || this.estado.error;
  }

  get filas(): FilaImportacion[] {
    return this.estado.filas;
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
    this.errorLocal = '';
    this.estado.error = '';
    if (!archivo) return;
    if (archivo.size > ImportarTransaccionesComponent.MAX_BYTES) {
      this.archivo = null;
      this.errorLocal = 'El archivo supera el máximo de 10 MB';
      return;
    }
    this.archivo = archivo;
  }

  analizar(): void {
    if (!this.archivo || this.sinCupo) return;
    this.errorLocal = '';
    this.estado.iniciar(this.archivo);
  }

  get sinCupo(): boolean {
    return this.cupo()?.restantes === 0;
  }

  private cargarCupo(): void {
    this.importacionService.obtenerCupo().subscribe({
      next: (cupo) => this.cupo.set(cupo),
      // Sin el dato no se bloquea: el backend igual rechaza con 429 al superar el límite.
      error: () => this.cupo.set(null),
    });
  }

  private descontarCupo(): void {
    const cupo = this.cupo();
    if (!cupo) return;
    this.cupo.set({ ...cupo, usados: cupo.usados + 1, restantes: Math.max(cupo.restantes - 1, 0) });
  }

  cancelar(): void {
    const enRevision = this.paso === 'REVISAR';
    if (enRevision && !window.confirm('¿Descartar los movimientos detectados? No se guardará ninguno.')) return;
    this.estado.cancelar();
    this.archivo = null;
  }

  cambiarCuenta(cuentaId: number | null): void {
    this.estado.cuentaId = cuentaId;
    this.estado.medio = this.medioSegunCuenta(cuentaId);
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
    return this.cuentas.find((c) => c.id === this.estado.cuentaId)?.nombre ?? 'sin cuenta elegida';
  }

  get puedeConfirmar(): boolean {
    return (
      this.paso === 'REVISAR' &&
      this.estado.cuentaId !== null &&
      this.seleccionadas.length > 0 &&
      this.seleccionadas.every((f) => !!f.fecha && f.monto > 0)
    );
  }

  confirmar(): void {
    if (!this.puedeConfirmar || this.estado.cuentaId === null) return;
    const cuentaId = this.estado.cuentaId;
    const requests = this.seleccionadas.map((f) => this.aRequest(f, cuentaId));
    this.errorLocal = '';
    this.estado.marcarGuardando(true);
    this.importacionService.confirmar(requests).subscribe({
      next: (resultado) => {
        this.messageService.add({
          severity: 'success',
          summary: 'Movimientos importados',
          detail: `Se agregaron ${resultado.creadas} movimientos`,
        });
        this.estado.reiniciar();
        this.cambios.notificar();
        this.router.navigate(['/transacciones']);
      },
      error: (e) => {
        this.estado.marcarGuardando(false);
        this.errorLocal = mensajeError(e, 'No se pudieron guardar los movimientos');
      },
    });
  }

  aRequest(fila: FilaImportacion, cuentaId: number): TransaccionRequest {
    const categoria = this.categorias.find((c) => c.id === fila.categoriaSel) ?? null;
    const credito = this.estado.medio === 'CREDITO';
    return {
      cuentaId,
      tipo: fila.tipo,
      fecha: fila.fecha,
      periodoFacturacion: credito && this.estado.periodoFacturacion ? this.estado.periodoFacturacion : null,
      monto: Number(fila.monto),
      categoriaId: categoria ? categoria.parentId ?? categoria.id : null,
      subcategoriaId: categoria?.parentId ? categoria.id : null,
      medio: this.estado.medio,
      comercioId: null,
      descripcion: fila.descripcion.trim().slice(0, 300),
      esRecurrente: false,
      totalCuotas: credito && fila.cuotaActual && fila.totalCuotas ? fila.totalCuotas : null,
      cuotaActual: credito && fila.cuotaActual && fila.totalCuotas ? fila.cuotaActual : null,
      tagIds: [],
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
}
