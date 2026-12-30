import { MontoInputDirective } from '../../shared/monto-input.directive';
import { ComercioService } from '../../services/comercio.service';
import { Comercio } from '../../models/comercio.model';
import {AutoComplete} from 'primeng/autocomplete';
import { Component, OnInit } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import { CategoriaService } from '../../services/categoria.service';
import { Categoria } from '../../models/categoria.model';
import {Cuenta} from '../../models/cuenta.model';
import {CuentaService} from '../../services/cuenta.service';
import {CommonModule} from '@angular/common';
import {TransaccionService} from '../../services/transaccion.service';
import {MessageService} from 'primeng/api';
import {Transaccion, TransaccionRequest, FRECUENCIAS_RECURRENCIA} from '../../models/transaccion.model';
import {Prestamo, PrestamoService} from '../../services/prestamo.service';

@Component({
  selector: 'app-transaccion',
  templateUrl: './transaccion.html',
  styleUrls: ['./transaccion.css'],
  standalone: true,
  imports: [ReactiveFormsModule, CommonModule, RouterLink, AutoComplete, MontoInputDirective]
})
export class TransaccionComponent implements OnInit {
  transaccionForm: FormGroup;
  transaccionId: number | null = null;
  modoEdicion = false;
  private volverARecurrentes = false;

  categorias: Categoria[] = [];
  prestamos: Prestamo[] = [];
  /** Monto devuelto que tenía la transacción al abrirla para editar. */
  private montoDevueltoOriginal: number | null = null;
  /** Monto que tenía la transacción al abrirla para editar. */
  private montoOriginal = 0;
  buscarCategoria = '';
  selectorCategoriasAbierto = false;
  cuentas: Cuenta[] = [];
  comercios: Comercio[] = [];
  readonly frecuencias = FRECUENCIAS_RECURRENCIA;
  nombresRecurrentes: string[] = [];
  opcionesRecurrentes: string[] = [];
  cargandoCatalogos = true;
  private catalogosPendientes = 2;
  periodosFacturacion: Array<{ etiqueta: string; valor: string }> = [];

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private categoriaService: CategoriaService,
    private cuentaService: CuentaService,
    private transaccionService: TransaccionService,
    private messageService: MessageService,
    private prestamoService: PrestamoService,
    private comercioService: ComercioService
  ) {
    this.transaccionForm = this.fb.group({
      tipo: ['EGRESO', Validators.required],
      fecha: [new Date().toISOString().split('T')[0], Validators.required],
      periodoFacturacion: [this.obtenerPeriodoFacturacionActual(), Validators.required],
      cuenta: ['', Validators.required],
      monto: [null, [Validators.required, Validators.min(1), this.validarMontoDevolucion()]],
      categoria: ['', Validators.required],
      prestamoPersona: [''],
      prestamoFechaDevolucion: [''],
      prestamoOrigenIds: [[] as number[]],
      prestamoMontoDevuelto: [null as number | null, [this.validarMontoDevuelto()]],
      comercio: [''],
      esRecurrente: [false],
      nombreRecurrente: [''],
      frecuenciaRecurrencia: ['MENSUAL'],
      esCompraCuotas: [false],
      cuotaActual: [null],
      totalCuotas: [null],
      incluirEnTotales: [true],
      descripcion: ['']
    }, {
      validators: [this.validarRelacionCuotas()]
    });
  }

  ngOnInit() {
    this.periodosFacturacion = this.crearOpcionesMesesFacturacion();
    this.actualizarValidacionesCuotas();

    this.volverARecurrentes = this.route.snapshot.queryParamMap?.get('volver') === 'recurrentes';
    const navigationState = history.state?.transaccion as Transaccion | undefined;
    const paramId = this.route.snapshot.paramMap.get('id');
    if (paramId) {
      this.transaccionId = Number(paramId);
      this.modoEdicion = true;
    }

    if (navigationState) {
      this.cargarTransaccionEnFormulario(navigationState);
    }

    this.transaccionForm.get('esCompraCuotas')?.valueChanges.subscribe(() => {
      this.actualizarValidacionesCuotas();
    });
    this.transaccionForm.get('categoria')?.valueChanges.subscribe(() => this.actualizarValidacionesPrestamo());
    this.transaccionForm.get('prestamoOrigenIds')?.valueChanges.subscribe(() => {
      this.actualizarValidacionesPrestamo();
      this.transaccionForm.get('monto')?.updateValueAndValidity({emitEvent: false});
    });
    // El monto devuelto depende del préstamo elegido y de las cuotas: revalidarlo cuando cambian.
    for (const campo of ['categoria', 'prestamoOrigenIds', 'esCompraCuotas', 'monto', 'totalCuotas']) {
      this.transaccionForm.get(campo)?.valueChanges.subscribe(() => {
        this.transaccionForm.get('prestamoMontoDevuelto')?.updateValueAndValidity({emitEvent: false});
        if (campo !== 'monto') this.transaccionForm.get('monto')?.updateValueAndValidity({emitEvent: false});
      });
    }
    this.transaccionForm.get('tipo')?.valueChanges.subscribe(() => {
      this.transaccionForm.patchValue({ categoria: '', prestamoOrigenIds: [] });
      this.actualizarValidacionesPrestamo();
    });

    this.actualizarValidacionRecurrente();
    this.transaccionForm.get('esRecurrente')?.valueChanges.subscribe(() => this.actualizarValidacionRecurrente());
    this.transaccionService.obtenerNombresRecurrentes().subscribe({
      next: nombres => this.nombresRecurrentes = nombres,
      error: () => this.nombresRecurrentes = []
    });

    // Cargar categorías
    this.categoriaService.obtenerCategorias().subscribe({
      next: data => {
        this.categorias = data;
        this.actualizarValidacionesPrestamo();
        this.prestamoService.obtenerPrestamos().subscribe({
          next: prestamos => this.prestamos = prestamos,
          error: () => this.prestamos = []
        });
      },
      error: err => console.error('Error cargando categorías', err),
      complete: () => this.cerrarCargaCatalogos()
    });

    this.comercioService.obtenerComercios().subscribe({
      next: comercios => this.comercios = comercios,
      error: () => this.messageService.add({ severity: 'error', summary: 'Comercios', detail: 'No se pudieron cargar los comercios.' }),
    });

    // Cargar cuentas
    this.cuentaService.obtenerCuentas().subscribe({
      next: (data: Cuenta[]) => this.cuentas = data,
      error: (err: any) => console.error('Error cargando cuentas', err),
      complete: () => this.cerrarCargaCatalogos()
    });
  }

  /** Un usuario nuevo llega sin cuentas ni categorías: no se puede registrar nada todavía. */
  get sinCuentas(): boolean {
    return this.cuentas.length === 0;
  }

  get sinCategorias(): boolean {
    return this.categorias.length === 0;
  }

  /** No bloquea mientras los catálogos siguen cargando, solo cuando ya sabemos que están vacíos. */
  get bloqueoConfiguracionInicial(): boolean {
    return !this.cargandoCatalogos && (this.sinCuentas || this.sinCategorias);
  }

  guardar() {
    if (this.bloqueoConfiguracionInicial) {
      return;
    }

    if (this.transaccionForm.invalid) {
      this.transaccionForm.markAllAsTouched();
      return;
    }

    const form = this.transaccionForm.value;

    const esCompraCuotas = Boolean(form.esCompraCuotas);

    const request: TransaccionRequest = {
      cuentaId: form.cuenta,
      tipo: form.tipo,
      fecha: form.fecha,
      periodoFacturacion: form.periodoFacturacion,
      monto: form.monto,
      categoriaId: Number(form.categoria) || null,
      subcategoriaId: null,
      comercioId: form.comercio || null,
      descripcion: form.descripcion || "",
      esRecurrente: form.esRecurrente,
      frecuenciaRecurrencia: form.esRecurrente ? form.frecuenciaRecurrencia : null,
      nombreRecurrente: form.esRecurrente ? form.nombreRecurrente.trim().replace(/\s+/g, ' ') : null,
      medio: this.obtenerMedioPago(form.cuenta, esCompraCuotas),
      totalCuotas: esCompraCuotas ? Number(form.totalCuotas) : null,
      cuotaActual: esCompraCuotas ? Number(form.cuotaActual) : null,
      incluirEnTotales: form.incluirEnTotales !== false,
      tagIds: [],
      prestamoPersona: this.esPrestamoNuevo ? form.prestamoPersona?.trim() : null,
      prestamoFechaDevolucion: this.esPrestamoNuevo ? form.prestamoFechaDevolucion : null,
      prestamoOrigenId: this.esPrestamo ? this.prestamosSeleccionados[0]?.transaccionId ?? null : null,
      prestamoOrigenIds: this.esPrestamo ? this.prestamosSeleccionados.map(p => p.transaccionId) : [],
      prestamoMontoDevuelto: this.esDevolucionEnCuotas ? Number(form.prestamoMontoDevuelto) : null
    };

    const request$ = this.modoEdicion && this.transaccionId !== null
      ? this.transaccionService.actualizarTransaccion(this.transaccionId, request)
      : this.transaccionService.agregarTransaccion(request);

    request$.subscribe({
      next: () => {
        if (request.nombreRecurrente && !this.nombresRecurrentes.some(n => this.normalizarNombre(n) === this.normalizarNombre(request.nombreRecurrente!))) {
          this.nombresRecurrentes = [...this.nombresRecurrentes, request.nombreRecurrente];
        }
        this.messageService.add({ severity: 'success', summary: 'Éxito', detail: this.modoEdicion ? 'Transacción actualizada con éxito' : 'Transacción registrada con éxito' });
        if (this.modoEdicion)
          this.router.navigate([this.volverARecurrentes ? '/recurrentes' : '/transacciones']);
        else if (this.esPrestamoEgreso || this.esPrestamoIngreso)
          this.router.navigate(['/prestamos']);
        // this.transaccionForm.reset({
        //   tipo: 'EGRESO',
        //   fecha: new Date().toISOString().split('T')[0],
        //   periodoFacturacion: this.obtenerPeriodoFacturacionActual(),
        //   cuenta: '',
        //   monto: null,
        //   categoria: '',
        //   comercio: '',
        //   esRecurrente: false,
        //   esCompraCuotas: false,
        //   cuotaActual: null,
        //   totalCuotas: null,
        //   descripcion: ''
        // });
        this.transaccionId = null;
        this.modoEdicion = false;
      },
      error: (err) => {
        console.error('Error al guardar la transacción:', err);
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'No se pudo guardar la transacción. Intente nuevamente.' });
      }
    });
  }

  /**
   * El backend deduce el medio de pago salvo para compras en cuotas, que solo
   * accepts `CREDITO`. `AHORRO` es un tipo de cuenta, no un `MedioPago`, así que
   * se imputa como `DEBITO`.
   */
  private obtenerMedioPago(cuentaId: unknown, esCompraCuotas: boolean): string {
    if (esCompraCuotas) {
      return 'CREDITO';
    }

    const tipo = this.cuentas.find((cuenta) => cuenta.id === Number(cuentaId))?.tipo;

    return tipo === 'AHORRO' ? 'DEBITO' : tipo ?? 'EFECTIVO';
  }

  private normalizarNombre(nombre: string): string {
    return nombre.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  }

  get sugerenciasRecurrentes(): string[] {
    const prefijo = this.normalizarNombre(this.transaccionForm.get('nombreRecurrente')?.value ?? '');
    return this.nombresRecurrentes.filter(nombre => this.normalizarNombre(nombre).startsWith(prefijo));
  }

  buscarNombresRecurrentes(): void {
    this.opcionesRecurrentes = this.sugerenciasRecurrentes;
  }

  private actualizarValidacionRecurrente(): void {
    const control = this.transaccionForm.get('nombreRecurrente')!;
    control.setValidators(this.transaccionForm.get('esRecurrente')?.value
      ? [Validators.required, Validators.maxLength(100), Validators.pattern(/.*[\p{L}\p{N}].*/u)] : []);
    control.updateValueAndValidity();
    const frecuencia = this.transaccionForm.get('frecuenciaRecurrencia')!;
    frecuencia.setValidators(this.transaccionForm.get('esRecurrente')?.value ? [Validators.required] : []);
    frecuencia.updateValueAndValidity();
  }

  cancelar() {
    this.router.navigate([this.volverARecurrentes ? '/recurrentes' : '/inicio']);
  }

  get categoriaSeleccionada(): Categoria | undefined {
    return this.categorias.find(c => c.id === Number(this.transaccionForm.get('categoria')?.value));
  }

  get esPrestamoEgreso(): boolean {
    return this.categoriaSeleccionada?.codigoSistema === 'PRESTAMO_EGRESO';
  }

  get esPrestamoIngreso(): boolean {
    return this.categoriaSeleccionada?.codigoSistema === 'PRESTAMO_INGRESO';
  }

  get esPrestamo(): boolean {
    return this.esPrestamoEgreso || this.esPrestamoIngreso;
  }

  /** Sin préstamos de origen seleccionados, la transacción es un préstamo nuevo (otorgado o recibido). */
  get esPrestamoNuevo(): boolean {
    return this.esPrestamo && this.idsSeleccionados.length === 0;
  }

  private get idsSeleccionados(): number[] {
    const valor = this.transaccionForm.get('prestamoOrigenIds')?.value;
    return Array.isArray(valor) ? valor.map(Number) : [];
  }

  prestamoMarcado(id: number): boolean {
    return this.idsSeleccionados.includes(id);
  }

  alternarPrestamo(id: number, marcado: boolean): void {
    const ids = this.idsSeleccionados.filter(i => i !== id);
    this.transaccionForm.get('prestamoOrigenIds')?.setValue(marcado ? [...ids, id] : ids);
  }

  /** Un egreso devuelve un préstamo que te hicieron; un ingreso, uno que hiciste tú. Del más antiguo al más nuevo. */
  get prestamosParaDevolver(): Prestamo[] {
    const tipo = this.esPrestamoEgreso ? 'RECIBIDO' : 'OTORGADO';
    return this.prestamos
      .filter(p => p.tipo === tipo && (p.pendiente > 0 || this.prestamoMarcado(p.transaccionId)))
      .sort(TransaccionComponent.porAntiguedad);
  }

  /** Los préstamos marcados, del más antiguo al más nuevo: en ese orden se reparte lo devuelto. */
  get prestamosSeleccionados(): Prestamo[] {
    return this.prestamos.filter(p => this.prestamoMarcado(p.transaccionId)).sort(TransaccionComponent.porAntiguedad);
  }

  private static porAntiguedad(a: Prestamo, b: Prestamo): number {
    return a.fechaPrestamo.localeCompare(b.fechaPrestamo) || a.transaccionId - b.transaccionId;
  }

  /** Lo que esta devolución salda de los préstamos: el monto, o lo indicado si se paga en cuotas. */
  private get montoADevolver(): number {
    const campo = this.esDevolucionEnCuotas ? 'prestamoMontoDevuelto' : 'monto';
    return Number(this.transaccionForm.get(campo)?.value) || 0;
  }

  /**
   * Cómo se reparte lo devuelto entre los préstamos marcados, del más antiguo al más nuevo.
   * Al editar no se muestra: lo pendiente que informa el servidor ya descuenta esta misma devolución.
   */
  get repartoPrevisto(): Array<{ prestamo: Prestamo; abono: number; quedaPendiente: number }> {
    if (this.modoEdicion || this.prestamosSeleccionados.length < 2) return [];
    let restante = this.montoADevolver;
    return this.prestamosSeleccionados.map(prestamo => {
      const abono = Math.max(0, Math.min(restante, Number(prestamo.pendiente)));
      restante -= abono;
      return { prestamo, abono, quedaPendiente: Number(prestamo.pendiente) - abono };
    });
  }

  get categoriasPadreFiltradas(): Categoria[] {
    const tipo = this.transaccionForm.get('tipo')?.value;
    const busqueda = this.buscarCategoria.trim().toLocaleLowerCase('es');
    return this.categorias.filter(c => c.tipo === tipo && c.parentId == null)
      .filter(c => !busqueda || c.nombre.toLocaleLowerCase('es').includes(busqueda)
        || this.hijasDe(c.id).some(h => h.nombre.toLocaleLowerCase('es').includes(busqueda)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  hijasDe(parentId: number): Categoria[] {
    const busqueda = this.buscarCategoria.trim().toLocaleLowerCase('es');
    const padreCoincide = this.categorias.find(c => c.id === parentId)?.nombre.toLocaleLowerCase('es').includes(busqueda);
    return this.categorias.filter(c => c.parentId === parentId
      && (!busqueda || padreCoincide || c.nombre.toLocaleLowerCase('es').includes(busqueda)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  seleccionarCategoria(categoria: Categoria): void {
    this.transaccionForm.get('categoria')?.setValue(categoria.id);
    this.selectorCategoriasAbierto = false;
    this.buscarCategoria = '';
  }

  private actualizarValidacionesPrestamo(): void {
    const persona = this.transaccionForm.get('prestamoPersona')!;
    const fecha = this.transaccionForm.get('prestamoFechaDevolucion')!;
    if (!this.esPrestamo) this.transaccionForm.get('prestamoOrigenIds')?.setValue([], {emitEvent: false});
    persona.setValidators(this.esPrestamoNuevo ? [Validators.required, Validators.maxLength(120)] : []);
    fecha.setValidators(this.esPrestamoNuevo ? [Validators.required] : []);
    if (!this.esPrestamoNuevo) {
      persona.setValue('', {emitEvent: false});
      fecha.setValue('', {emitEvent: false});
    }
    persona.updateValueAndValidity({emitEvent: false});
    fecha.updateValueAndValidity({emitEvent: false});
  }

  /** Devolver un préstamo pagando con la tarjeta en cuotas: el total del plan puede incluir intereses. */
  get esDevolucionEnCuotas(): boolean {
    return this.esPrestamo && !this.esPrestamoNuevo
      && Boolean(this.transaccionForm.get('esCompraCuotas')?.value)
      && Number(this.transaccionForm.get('totalCuotas')?.value) > 1;
  }

  /** Lo que pagas en total por el plan: valor de la cuota × número de cuotas. */
  get totalPlanCuotas(): number {
    return (Number(this.transaccionForm.get('monto')?.value) || 0)
      * (Number(this.transaccionForm.get('totalCuotas')?.value) || 0);
  }

  /** Saldo que esta devolución puede cubrir; al editar se suma lo que ella misma ya devolvía. */
  get pendienteDisponible(): number | null {
    const seleccionados = this.prestamosSeleccionados;
    if (!seleccionados.length) return null;
    const pendiente = seleccionados.reduce((total, p) => total + Number(p.pendiente), 0);
    if (!this.modoEdicion) return pendiente;
    if (this.esDevolucionEnCuotas) {
      return this.montoDevueltoOriginal === null ? null : pendiente + this.montoDevueltoOriginal;
    }
    return pendiente + this.montoOriginal;
  }

  /** Una devolución directa no puede superar lo pendiente de los préstamos marcados. */
  private validarMontoDevolucion(): ValidatorFn {
    return control => {
      if (!this.transaccionForm || !this.esPrestamo || this.esPrestamoNuevo || this.esDevolucionEnCuotas) return null;
      const disponible = this.pendienteDisponible;
      return disponible !== null && Number(control.value) > disponible ? { superaPendiente: true } : null;
    };
  }

  private validarMontoDevuelto(): ValidatorFn {
    return control => {
      if (!this.transaccionForm || !this.esDevolucionEnCuotas) return null;
      const valor = Number(control.value);
      if (control.value === null || control.value === '' || !(valor > 0)) return { required: true };
      if (this.totalPlanCuotas > 0 && valor > this.totalPlanCuotas) return { superaTotalPlan: true };
      const disponible = this.pendienteDisponible;
      if (disponible !== null && valor > disponible) return { superaPendiente: true };
      return null;
    };
  }

  mostrarCamposCuotas(): boolean {
    return Boolean(this.transaccionForm.get('esCompraCuotas')?.value);
  }

  private cerrarCargaCatalogos(): void {
    this.catalogosPendientes -= 1;
    this.cargandoCatalogos = this.catalogosPendientes > 0;
  }

  private actualizarValidacionesCuotas(): void {
    const esCompraCuotas = Boolean(this.transaccionForm.get('esCompraCuotas')?.value);
    const cuotaActualControl = this.transaccionForm.get('cuotaActual');
    const totalCuotasControl = this.transaccionForm.get('totalCuotas');

    if (!cuotaActualControl || !totalCuotasControl) {
      return;
    }

    if (esCompraCuotas) {
      cuotaActualControl.setValidators([Validators.required, Validators.min(0)]);
      totalCuotasControl.setValidators([Validators.required, Validators.min(1)]);
    } else {
      cuotaActualControl.clearValidators();
      totalCuotasControl.clearValidators();
      cuotaActualControl.setValue(null);
      totalCuotasControl.setValue(null);
    }

    cuotaActualControl.updateValueAndValidity();
    totalCuotasControl.updateValueAndValidity();
    this.transaccionForm.updateValueAndValidity();
  }

  private validarRelacionCuotas(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const esCompraCuotas = Boolean(control.get('esCompraCuotas')?.value);
      const cuotaActual = Number(control.get('cuotaActual')?.value);
      const totalCuotas = Number(control.get('totalCuotas')?.value);

      if (!esCompraCuotas || Number.isNaN(cuotaActual) || Number.isNaN(totalCuotas)) {
        return null;
      }

      return cuotaActual > totalCuotas ? { cuotaMayorQueTotal: true } : null;
    };
  }

  /**
   * Un año hacia atrás y uno hacia adelante: una compra de fines de diciembre se factura en enero
   * del año siguiente, y en enero todavía se registran movimientos de diciembre.
   */
  private crearOpcionesMesesFacturacion(): Array<{ etiqueta: string; valor: string }> {
    const hoy = new Date();

    return Array.from({ length: 25 }, (_, indice) =>
      this.crearOpcionPeriodo(new Date(hoy.getFullYear(), hoy.getMonth() - 12 + indice, 1)));
  }

  private crearOpcionPeriodo(fecha: Date): { etiqueta: string; valor: string } {
    const mes = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(fecha);

    return {
      etiqueta: `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${fecha.getFullYear()}`,
      valor: `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`,
    };
  }

  /** Al editar una transacción fuera del rango, su período tiene que seguir siendo una opción. */
  private asegurarOpcionPeriodo(periodo: string): void {
    if (this.periodosFacturacion.some(opcion => opcion.valor === periodo)) return;

    const [anio, mes] = periodo.split('-').map(Number);
    this.periodosFacturacion = [...this.periodosFacturacion, this.crearOpcionPeriodo(new Date(anio, mes - 1, 1))]
      .sort((a, b) => a.valor.localeCompare(b.valor));
  }

  private obtenerPeriodoFacturacionActual(): string {
    const hoy = new Date();
    return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
  }

  private cargarTransaccionEnFormulario(transaccion: Transaccion): void {
    this.montoDevueltoOriginal = transaccion.prestamoMontoDevuelto ?? null;
    this.montoOriginal = Number(transaccion.monto) || 0;
    const periodoFacturacion = transaccion.periodoFacturacion ?? this.obtenerPeriodoFacturacionActual();
    const esCompraCuotas = transaccion.totalCuotas != null || transaccion.cuotaActual != null;
    this.asegurarOpcionPeriodo(periodoFacturacion);

    this.transaccionForm.patchValue({
      tipo: transaccion.tipo,
      fecha: transaccion.fecha,
      periodoFacturacion,
      cuenta: transaccion.cuentaId ?? '',
      monto: transaccion.monto,
      categoria: transaccion.categoriaId ?? '',
      comercio: transaccion.comercioId ?? '',
      esRecurrente: transaccion.esRecurrente ?? false,
      nombreRecurrente: transaccion.nombreRecurrente ?? '',
      frecuenciaRecurrencia: transaccion.frecuenciaRecurrencia ?? 'MENSUAL',
      esCompraCuotas,
      cuotaActual: transaccion.cuotaActual ?? null,
      totalCuotas: transaccion.totalCuotas ?? null,
      incluirEnTotales: transaccion.incluirEnTotales !== false,
      descripcion: transaccion.descripcion ?? '',
      prestamoPersona: transaccion.prestamoPersona ?? '',
      prestamoFechaDevolucion: transaccion.prestamoFechaDevolucion ?? '',
      prestamoOrigenIds: transaccion.prestamoOrigenIds?.length
        ? transaccion.prestamoOrigenIds
        : transaccion.prestamoOrigenId ? [transaccion.prestamoOrigenId] : [],
      prestamoMontoDevuelto: transaccion.prestamoMontoDevuelto ?? null
    });

    if (esCompraCuotas) {
      this.actualizarValidacionesCuotas();
    }
  }
}
