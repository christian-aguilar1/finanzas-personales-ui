import {CommonModule} from '@angular/common';
import {Component, OnInit, inject} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {CambiosFinancierosService} from '../../services/cambios-financieros.service';
import {FormsModule} from '@angular/forms';
import {Router, RouterLink} from '@angular/router';
import {Subject, forkJoin, of} from 'rxjs';
import {catchError, debounceTime} from 'rxjs/operators';
import {Categoria} from '../../models/categoria.model';
import {Cuenta} from '../../models/cuenta.model';
import {
  FiltroTransacciones,
  PeriodoFiltro,
  Transaccion,
} from '../../models/transaccion.model';
import {CategoriaService} from '../../services/categoria.service';
import {CuentaService} from '../../services/cuenta.service';
import {TransaccionService} from '../../services/transaccion.service';
import {FiltroService} from '../../services/filtro.service';
import {OpcionPeriodo, asegurarOpcionPeriodo, crearOpcionesPeriodo} from '../../shared/periodos-facturacion';
import {MatTableModule, MatTableDataSource} from '@angular/material/table';
import {MatIconModule} from '@angular/material/icon';
import {MatButtonModule} from '@angular/material/button';
import {MatSortModule} from '@angular/material/sort';

@Component({
  selector: 'app-transacciones',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatTableModule, MatIconModule, MatButtonModule, MatSortModule],
  templateUrl: './transacciones.html',
  styleUrl: './transacciones.css',
})
export class TransaccionesComponent implements OnInit {
  get columnaOrden(): string { return this.sortState?.split(',')[0] ?? ''; }
  get direccionOrden(): 'asc' | 'desc' | '' {
    return (this.sortState?.split(',')[1] as 'asc' | 'desc') ?? '';
  }

  cambiarOrden(sort: {active: string; direction: string}): void {
    this.sortState = sort.direction ? `${sort.active},${sort.direction}` : null;
    this.aplicarFiltros();
  }

  /** Un usuario nuevo entra con cero cuentas: la tabla vacía no explica por qué. */
  get sinCuentas(): boolean {
    return !this.cargandoTransacciones && this.cuentas.length === 0;
  }

  columnasVisibles: string[] = ['monto', 'tipo', 'cuenta', 'categoria', 'periodoFacturacion', 'cuotas', 'fecha', 'acciones'];
  dataSource = new MatTableDataSource<Transaccion>();
  modoBusqueda: 'PERIODO_FACTURACION' | 'FECHA_TRANSACCION' = 'PERIODO_FACTURACION';
  sortState: string | null = null;

  cuentas: Cuenta[] = [];
  categorias: Categoria[] = [];
  transaccionesFiltradas: Transaccion[] = [];
  cargandoTransacciones = false;
  error = '';
  filtrando = false;
  paginaActual = 1;
  registrosPorPagina = 10;
  opcionesRegistrosPorPagina = [10, 50, 100];
  terminoBusqueda = '';
  totalPaginasBackend = 1;

  private transacciones: Transaccion[] = [];
  private readonly busqueda$ = new Subject<string>();
  private paginasEnCache: Map<number, Transaccion[]> = new Map();

  filtros: FiltroTransacciones = this.crearFiltrosPorDefecto();

  readonly periodosDisponibles: Array<{ valor: PeriodoFiltro; etiqueta: string }> = [
    {valor: 'HOY', etiqueta: 'Hoy'},
    {valor: 'ULTIMOS_7_DIAS', etiqueta: 'Ultimos 7 dias'},
    {valor: 'ULTIMOS_30_DIAS', etiqueta: 'Ultimos 30 dias'},
    {valor: 'MES_ACTUAL', etiqueta: 'Mes actual'},
  ];

  mesesFacturacionDisponibles: OpcionPeriodo[] = [
    {valor: 'TODOS', etiqueta: 'Todos los meses'},
    ...crearOpcionesPeriodo(),
  ];

  constructor(
    private transaccionService: TransaccionService,
    private cuentaService: CuentaService,
    private categoriaService: CategoriaService,
    private filtroService: FiltroService,
    private router: Router,
  ) {
    inject(CambiosFinancierosService).cambios$.pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.paginasEnCache.clear();
        this.paginaActual = 1;
        this.cargarDatosIniciales();
      });

    // Una consulta por pausa al escribir, no una por tecla.
    this.busqueda$.pipe(debounceTime(350), takeUntilDestroyed())
      .subscribe(() => this.aplicarFiltros());
  }

  ngOnInit(): void {
    const filtrosGuardados = this.filtroService.obtenerFiltros();
    if (filtrosGuardados) {
      // Se fusionan con los defaults: un objeto guardado por una versión anterior
      // puede venir incompleto y dejar filtros en undefined.
      this.filtros = {...this.crearFiltrosPorDefecto(), ...filtrosGuardados.filtros};
      this.restaurarMesFacturacion();
      this.sortState = filtrosGuardados.sort;
      this.modoBusqueda = filtrosGuardados.modoBusqueda ?? this.modoBusqueda;
      this.filtros.modoBusqueda = this.modoBusqueda;
      this.terminoBusqueda = typeof this.filtros.busqueda === 'string' ? this.filtros.busqueda : '';
    }
    this.cargarDatosIniciales();
  }

  /**
   * Las versiones anteriores guardaban solo el mes (`12`): se lee como su ocurrencia más
   * reciente. Sin esto el selector quedaría en blanco y el backend rechazaría el período.
   */
  private restaurarMesFacturacion(): void {
    const guardado = this.filtros.mesFacturacion;
    if (!guardado || guardado === 'TODOS') return;

    let periodo = guardado;
    if (/^(0[1-9]|1[0-2])$/.test(guardado)) {
      const hoy = new Date();
      const anio = Number(guardado) > hoy.getMonth() + 1 ? hoy.getFullYear() - 1 : hoy.getFullYear();
      periodo = `${anio}-${guardado}`;
    }

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
      this.filtros.mesFacturacion = 'TODOS';
      return;
    }

    this.filtros.mesFacturacion = periodo;
    const [todos, ...meses] = this.mesesFacturacionDisponibles;
    this.mesesFacturacionDisponibles = [todos, ...asegurarOpcionPeriodo(meses, periodo)];
  }

  /**
   * Los filtros van al backend, no al cliente: la tabla muestra una página del
   * resultado ya filtrado. Sin esto, entrar a la vista con filtros guardados
   * traía todos los registros.
   */
  private construirFiltrosParaBackend(): Partial<FiltroTransacciones> {
    return {
      modoBusqueda: this.modoBusqueda,
      modoFecha: this.filtros.modoFecha,
      periodo: this.filtros.periodo,
      fechaDesde: this.filtros.fechaDesde,
      fechaHasta: this.filtros.fechaHasta,
      mesFacturacion: this.filtros.mesFacturacion,
      tipo: this.filtros.tipo,
      cuentaId: this.filtros.cuentaId,
      categoriaId: this.filtros.categoriaId,
      busqueda: this.terminoBusqueda.trim() || null,
    };
  }

  private cargarDatosIniciales(): void {
    this.cargandoTransacciones = true;

    forkJoin({
      cuentas: this.cuentaService.obtenerCuentas().pipe(catchError(() => of([]))),
      categorias: this.categoriaService
        .obtenerCategorias()
        .pipe(catchError(() => of([]))),
      transacciones: this.transaccionService.obtenerTransacciones(0, this.registrosPorPagina, this.construirFiltrosParaBackend(), this.sortState ?? undefined),
    }).subscribe(({cuentas, categorias, transacciones}) => {
      this.cuentas = cuentas as Cuenta[];
      this.categorias = categorias as Categoria[];

      const paginaInicial = transacciones;
      this.transacciones = paginaInicial.transacciones;
      this.transaccionesFiltradas = paginaInicial.transacciones;
      this.totalPaginasBackend = paginaInicial.paginacion.totalPages;
      this.paginasEnCache.set(0, paginaInicial.transacciones);
      this.actualizarDataSource();

      this.cargandoTransacciones = false;
    }, () => {
      this.cargandoTransacciones = false;
    });
  }

  private actualizarDataSource(): void {
    this.dataSource.data = this.transaccionesFiltradas;
  }

  private crearFiltrosPorDefecto(): FiltroTransacciones {
    return {
      modoBusqueda: 'PERIODO_FACTURACION',
      modoFecha: 'PREDEFINIDO',
      periodo: 'MES_ACTUAL',
      fechaDesde: null,
      fechaHasta: null,
      mesFacturacion: 'TODOS',
      tipo: 'TODOS',
      cuentaId: null,
      categoriaId: null,
      busqueda: null,
    };
  }

  aplicarFiltros(): void {
    this.filtrando = true;

    // La búsqueda se guarda con los filtros para que siga ahí al volver a la vista.
    this.filtros.busqueda = this.terminoBusqueda.trim() || null;
    this.filtroService.guardarFiltros(this.filtros, this.modoBusqueda, this.sortState);

    // Reiniciar caché y paginación
    this.paginasEnCache.clear();
    this.paginaActual = 1;

    // Construir objeto de filtros para enviar al backend
    const filtrosParaBackend = this.construirFiltrosParaBackend();

    // Cargar primera página con filtros
    this.cargandoTransacciones = true;
    this.transaccionService.obtenerTransacciones(0, this.registrosPorPagina, filtrosParaBackend, this.sortState ?? undefined).subscribe({
      next: (respuesta) => {
        this.transacciones = respuesta.transacciones;
        this.totalPaginasBackend = respuesta.paginacion.totalPages;
        this.paginasEnCache.set(0, respuesta.transacciones);

        this.transaccionesFiltradas = this.transacciones;
        this.actualizarDataSource();
        this.cargandoTransacciones = false;
        this.filtrando = false;
      },
      error: () => {
        this.transacciones = [];
        this.transaccionesFiltradas = [];
        this.actualizarDataSource();
        this.cargandoTransacciones = false;
        this.filtrando = false;
      },
    });
  }

  cambiarPagina(nuevaPagina: number): void {
    if (nuevaPagina < 1 || nuevaPagina > this.totalPaginasBackend) {
      return;
    }

    // Convertir a índice de página (0 basado para el backend)
    const indicePagina = nuevaPagina - 1;

    // Si la página ya está en caché, usarla
    if (this.paginasEnCache.has(indicePagina)) {
      this.paginaActual = nuevaPagina;
      this.transaccionesFiltradas = (this.paginasEnCache.get(indicePagina) || []);
      this.actualizarDataSource();
      return;
    }

    // Si no está en caché, traerla del backend con los filtros actuales
    this.cargandoTransacciones = true;

    const filtrosParaBackend = this.construirFiltrosParaBackend();

    this.transaccionService.obtenerTransacciones(indicePagina, this.registrosPorPagina, filtrosParaBackend, this.sortState ?? undefined).subscribe({
      next: (respuesta) => {
        this.paginasEnCache.set(indicePagina, respuesta.transacciones);
        this.paginaActual = nuevaPagina;
        this.transaccionesFiltradas = respuesta.transacciones;
        this.totalPaginasBackend = respuesta.paginacion.totalPages;
        this.actualizarDataSource();
        this.cargandoTransacciones = false;
      },
      error: () => {
        this.cargandoTransacciones = false;
      },
    });
  }

  puedeIrAnterior(): boolean {
    return this.paginaActual > 1;
  }

  puedeIrSiguiente(): boolean {
    return this.paginaActual < this.totalPaginasBackend;
  }

  obtenerTotalPaginas(): number {
    return this.totalPaginasBackend;
  }

  obtenerPaginasVisibles(): (number | '...')[] {
    const total = this.totalPaginasBackend;
    const actual = this.paginaActual;

    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }

    const primera = new Set<number>([1, 2]);
    const ultima = new Set<number>([total - 1, total]);
    const medio = new Set<number>();

    for (let i = actual - 1; i <= actual + 1; i++) {
      if (i >= 1 && i <= total) {
        medio.add(i);
      }
    }

    const todos = [...new Set([...primera, ...medio, ...ultima])].sort((a, b) => a - b);

    const resultado: (number | '...')[] = [];
    let previo = 0;

    for (const num of todos) {
      if (num - previo > 1) {
        resultado.push('...');
      }
      resultado.push(num);
      previo = num;
    }

    return resultado;
  }

  cambiarRegistrosPorPagina(): void {
    this.paginaActual = 1;
    this.paginasEnCache.clear();
    this.aplicarFiltros();
  }

  /**
   * La búsqueda va al backend junto con los filtros activos: así encuentra coincidencias
   * en todas las páginas del resultado y no solo en la que está a la vista.
   */
  aplicarBusqueda(): void {
    this.busqueda$.next(this.terminoBusqueda.trim());
  }

  onModoFechaChange(): void {
    if (this.filtros.modoFecha === 'PREDEFINIDO') {
      this.filtros.fechaDesde = null;
      this.filtros.fechaHasta = null;
    }

    setTimeout(() => this.aplicarFiltros(), 0);
  }

  onModoBusquedaChange(): void {
    if (this.modoBusqueda === 'PERIODO_FACTURACION') {
      this.filtros.modoFecha = 'PREDEFINIDO';
      this.filtros.fechaDesde = null;
      this.filtros.fechaHasta = null;
    }

    this.aplicarFiltros();
  }

  limpiarFiltros(): void {
    this.filtroService.limpiarFiltros();
    this.modoBusqueda = 'PERIODO_FACTURACION';
    this.paginaActual = 1;
    this.terminoBusqueda = '';
    this.filtros = this.crearFiltrosPorDefecto();

    this.aplicarFiltros();
  }

  obtenerNombreCuenta(transaccion: Transaccion): string {
    if (transaccion.cuentaNombre) {
      return transaccion.cuentaNombre;
    }

    const cuenta = this.cuentas.find((item) => item.id === transaccion.cuentaId);
    return cuenta?.nombre ?? 'Sin cuenta';
  }

  obtenerNombreCategoria(transaccion: Transaccion): string {
    if (transaccion.categoriaNombre) {
      return transaccion.categoriaNombre;
    }

    const categoria = this.categorias.find((item) => item.id === transaccion.categoriaId);
    return categoria?.nombre ?? 'Sin categoria';
  }

  obtenerTextoPeriodo(periodo: PeriodoFiltro): string {
    if (periodo === 'HOY') return 'Hoy';
    if (periodo === 'ULTIMOS_7_DIAS') return 'Ultimos 7 dias';
    if (periodo === 'ULTIMOS_30_DIAS') return 'Ultimos 30 dias';
    return 'Mes actual';
  }

  obtenerMesPeriodoFacturacion(transaccion: Transaccion): string {
    if (transaccion.periodoFacturacion) {
      const [anioTexto, mesTexto] = transaccion.periodoFacturacion.split('-');
      const anio = Number(anioTexto);
      const mes = Number(mesTexto);

      if (!Number.isNaN(anio) && !Number.isNaN(mes) && mes >= 1 && mes <= 12) {
        return this.formatearNombreMes(mes - 1);
      }
    }

    return this.formatearNombreMes(this.normalizarFecha(transaccion.fecha).getMonth());
  }

  obtenerTextoCuotas(transaccion: Transaccion): string {
    const cuotaActual = transaccion.cuotaActual;
    const totalCuotas = transaccion.totalCuotas;

    if (cuotaActual == null && totalCuotas == null) {
      return '1/1';
    }

    return `${cuotaActual ?? 1}/${totalCuotas ?? 1}`;
  }

  editarTransaccion(transaccion: Transaccion): void {
    this.router.navigate(['/transaccion', transaccion.id], {
      state: {transaccion},
    });
  }

  eliminarTransaccion(transaccion: Transaccion): void {
    const confirmado = window.confirm(`¿Eliminar la transacción #${transaccion.id}?`);
    if (!confirmado) {
      return;
    }

    this.cargandoTransacciones = true;
    this.error = '';

    this.transaccionService.eliminarTransaccion(transaccion.id).subscribe({
      next: () => {
        this.transacciones = this.transacciones.filter((item) => item.id !== transaccion.id);
        this.aplicarFiltros();
        this.cargandoTransacciones = false;
      },
      error: (error: any) => {
        this.error = error?.error?.message ?? 'No se pudo eliminar la transacción.';
        this.cargandoTransacciones = false;
      },
    });
  }

  mostrarFiltroMesFacturacion(): boolean {
    return this.modoBusqueda === 'PERIODO_FACTURACION';
  }

  private normalizarFecha(fecha: string | Date): Date {
    let date: Date;

    if (typeof fecha === 'string') {
      date = fecha.includes('T') ? new Date(fecha) : new Date(`${fecha}T00:00:00`);
    } else {
      date = new Date(fecha);
    }

    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  private formatearNombreMes(indiceMes: number): string {
    const nombreMes = new Intl.DateTimeFormat('es-ES', {month: 'long'}).format(new Date(2026, indiceMes, 1));
    return nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
  }
}
