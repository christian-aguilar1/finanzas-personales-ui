import {By} from '@angular/platform-browser';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter } from '@angular/router';
import { TransaccionService } from '../../services/transaccion.service';
import { CuentaService } from '../../services/cuenta.service';
import { CategoriaService } from '../../services/categoria.service';
import { Transaccion, FiltroTransacciones } from '../../models/transaccion.model';
import { MatSort } from '@angular/material/sort';
import { FiltroService } from '../../services/filtro.service';
import { CambiosFinancierosService } from '../../services/cambios-financieros.service';

import { TransaccionesComponent } from './transacciones';

describe('TransaccionesComponent', () => {
  it('recarga tras guardar en el chat, reinicia la página y conserva filtros y orden', () => {
    component.paginaActual = 3;
    component.filtros.tipo = 'EGRESO';
    component.sortState = 'monto,desc';
    transaccionServiceSpy.obtenerTransacciones.calls.reset();
    TestBed.inject(CambiosFinancierosService).notificar();
    expect(component.paginaActual).toBe(1);
    expect(transaccionServiceSpy.obtenerTransacciones).toHaveBeenCalledWith(
      0, 10, jasmine.objectContaining({ tipo: 'EGRESO' }), 'monto,desc',
    );
  });
  let component: TransaccionesComponent;
  let fixture: ComponentFixture<TransaccionesComponent>;
  let transaccionServiceSpy: jasmine.SpyObj<TransaccionService>;

  const crearPaginaMock = (transacciones: Transaccion[], pageNumber: number = 0, totalPages: number = 1) => ({
    transacciones,
    paginacion: {
      totalPages,
      totalElements: transacciones.length * totalPages,
      currentPage: pageNumber,
      pageSize: 10,
    },
  });

  const configurarMockFiltros = (transaccionesMock: Transaccion[]) => {
    transaccionServiceSpy.obtenerTransacciones.and.callFake((page, size, filtros, sort) => {
      let resultado = transaccionesMock;
      if (filtros) {
        if (filtros.tipo && filtros.tipo !== 'TODOS') {
          resultado = resultado.filter(t => t.tipo === filtros.tipo);
        }
        if (filtros.mesFacturacion && filtros.mesFacturacion !== 'TODOS') {
          resultado = resultado.filter(t => t.periodoFacturacion === filtros.mesFacturacion);
        }
        if (filtros.modoFecha === 'RANGO' && filtros.fechaDesde && filtros.fechaHasta) {
          resultado = resultado.filter(t => t.fecha >= filtros.fechaDesde! && t.fecha <= filtros.fechaHasta!);
        }
      }
      return of(crearPaginaMock(resultado));
    });
  };

  beforeEach(async () => {
    transaccionServiceSpy = jasmine.createSpyObj<TransaccionService>('TransaccionService', ['obtenerTransacciones']);
    transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));

    await TestBed.configureTestingModule({
      imports: [TransaccionesComponent],
      providers: [
        { provide: TransaccionService, useValue: transaccionServiceSpy },
        { provide: CuentaService, useValue: { obtenerCuentas: () => of([]) } },
        { provide: CategoriaService, useValue: { obtenerCategorias: () => of([]) } },
        provideRouter([]),
        { provide: FiltroService, useValue: { obtenerFiltros: () => null, guardarFiltros: () => {}, limpiarFiltros: () => {} } },
      ]
    })
      .compileComponents();

    fixture = TestBed.createComponent(TransaccionesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('envía ambas direcciones al servidor y conserva el orden al limpiar filtros', () => {
    component.cambiarOrden({active: 'monto', direction: 'asc'});
    expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[3]).toBe('monto,asc');
    component.cambiarOrden({active: 'monto', direction: 'desc'});
    fixture.detectChanges();
    expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[3]).toBe('monto,desc');
    expect(component.direccionOrden).toBe('desc');
    expect(component.dataSource.sort).toBeFalsy();
    component.limpiarFiltros();
    expect(component.sortState).toBe('monto,desc');
    component.cambiarOrden({active: 'monto', direction: ''});
    expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[3]).toBeUndefined();
  });

  it('restaura el encabezado al reconstruir la tabla y continúa con descendente', () => {
    transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([
      {id: 1, monto: 100, tipo: 'EGRESO', fecha: '2026-10-01'}
    ])));
    component.ngOnInit();
    fixture.detectChanges();
    let sort = fixture.debugElement.query(By.directive(MatSort)).injector.get(MatSort);
    sort.sort(sort.sortables.get('monto')!);
    component.cargandoTransacciones = true;
    fixture.detectChanges();
    component.cargandoTransacciones = false;
    fixture.detectChanges();
    sort = fixture.debugElement.query(By.directive(MatSort)).injector.get(MatSort);
    expect(sort.active).toBe('monto');
    expect(sort.direction).toBe('asc');
    sort.sort(sort.sortables.get('monto')!);
    expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[3]).toBe('monto,desc');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('filtros guardados en localStorage', () => {
    const reiniciarConFiltro = async (guardado: { filtros: Partial<FiltroTransacciones>; modoBusqueda: string } | null) => {
      TestBed.resetTestingModule();

      await TestBed.configureTestingModule({
        imports: [TransaccionesComponent],
        providers: [
          { provide: TransaccionService, useValue: transaccionServiceSpy },
          { provide: CuentaService, useValue: { obtenerCuentas: () => of([]) } },
          { provide: CategoriaService, useValue: { obtenerCategorias: () => of([]) } },
          provideRouter([]),
          {
            provide: FiltroService,
            useValue: {
              obtenerFiltros: () => guardado,
              guardarFiltros: () => {},
              limpiarFiltros: () => {},
            },
          },
        ],
      }).compileComponents();

      fixture = TestBed.createComponent(TransaccionesComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    it('pide al backend los filtros guardados en vez de todos los registros', async () => {
      transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));

      await reiniciarConFiltro({
        filtros: { tipo: 'EGRESO', mesFacturacion: '2026-03' },
        modoBusqueda: 'PERIODO_FACTURACION',
      });

      const filtrosEnviados = transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2];

      expect(filtrosEnviados).toBeTruthy();
      expect(filtrosEnviados?.tipo).toBe('EGRESO');
      expect(filtrosEnviados?.mesFacturacion).toBe('2026-03');
    });

    describe('mes de facturación con año', () => {
      afterEach(() => jasmine.clock().uninstall());

      const entrarEn = async (fecha: Date, mesFacturacion: string) => {
        transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));
        jasmine.clock().install();
        jasmine.clock().mockDate(fecha);
        await reiniciarConFiltro({ filtros: { mesFacturacion }, modoBusqueda: 'PERIODO_FACTURACION' });
        return transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2]?.mesFacturacion;
      };
      const opciones = () => component.mesesFacturacionDisponibles.map(m => m.valor);

      it('en enero lee un diciembre guardado sin año como el del año anterior', async () => {
        expect(await entrarEn(new Date(2027, 0, 5), '12')).toBe('2026-12');
        expect(opciones()).toContain('2026-12');
      });

      it('en diciembre ofrece enero del año actual y del siguiente por separado', async () => {
        expect(await entrarEn(new Date(2026, 11, 30), '2027-01')).toBe('2027-01');
        expect(opciones()[0]).toBe('TODOS');
        expect(opciones()).toContain('2026-01');
        expect(component.mesesFacturacionDisponibles.find(m => m.valor === '2027-01')?.etiqueta).toBe('Enero 2027');
      });

      it('mantiene seleccionable un período guardado fuera del rango', async () => {
        expect(await entrarEn(new Date(2026, 11, 30), '2024-03')).toBe('2024-03');
        expect(opciones().slice(0, 2)).toEqual(['TODOS', '2024-03']);
      });

      it('descarta un mes guardado inválido', async () => {
        expect(await entrarEn(new Date(2026, 11, 30), 'xx')).toBe('TODOS');
      });
    });

    it('muestra la tabla ya filtrada al entrar a la vista', async () => {
      const transaccionesMock: Transaccion[] = [
        { id: 1, fecha: '2026-03-01', periodoFacturacion: '2026-03', monto: 1000, tipo: 'INGRESO' },
        { id: 2, fecha: '2026-03-10', periodoFacturacion: '2026-03', monto: 2000, tipo: 'EGRESO' },
      ];

      configurarMockFiltros(transaccionesMock);
      await reiniciarConFiltro({ filtros: { tipo: 'EGRESO' }, modoBusqueda: 'PERIODO_FACTURACION' });

      expect(component.transaccionesFiltradas.length).toBe(1);
      expect(component.transaccionesFiltradas[0].id).toBe(2);
    });

    it('restaura la búsqueda guardada en el buscador y la manda al backend', async () => {
      transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));

      await reiniciarConFiltro({ filtros: { busqueda: 'sup' }, modoBusqueda: 'PERIODO_FACTURACION' });

      expect(component.terminoBusqueda).toBe('sup');
      expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2]?.busqueda).toBe('sup');
    });

    it('respeta el modo de búsqueda guardado', async () => {
      transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));

      await reiniciarConFiltro({
        filtros: { modoFecha: 'RANGO', fechaDesde: '2026-03-01', fechaHasta: '2026-03-31' },
        modoBusqueda: 'FECHA_TRANSACCION',
      });

      const filtrosEnviados = transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2];

      expect(component.modoBusqueda).toBe('FECHA_TRANSACCION');
      expect(filtrosEnviados?.modoBusqueda).toBe('FECHA_TRANSACCION');
      expect(filtrosEnviados?.fechaDesde).toBe('2026-03-01');
      expect(filtrosEnviados?.fechaHasta).toBe('2026-03-31');
    });

    it('completa con los valores por defecto un filtro guardado incompleto', async () => {
      transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));

      await reiniciarConFiltro({ filtros: { tipo: 'INGRESO' }, modoBusqueda: 'PERIODO_FACTURACION' });

      expect(component.filtros.periodo).toBe('MES_ACTUAL');
      expect(component.filtros.mesFacturacion).toBe('TODOS');
      expect(component.filtros.cuentaId).toBeNull();
    });

    it('envía los filtros por defecto cuando no hay nada guardado', async () => {
      transaccionServiceSpy.obtenerTransacciones.and.returnValue(of(crearPaginaMock([])));

      await reiniciarConFiltro(null);

      const filtrosEnviados = transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2];

      expect(filtrosEnviados?.tipo).toBe('TODOS');
      expect(filtrosEnviados?.mesFacturacion).toBe('TODOS');
    });
  });

  it('busca en el backend dentro de los filtros aplicados, desde la primera página', fakeAsync(() => {
    component.filtros.cuentaId = 34;
    component.paginaActual = 3;
    transaccionServiceSpy.obtenerTransacciones.calls.reset();

    component.terminoBusqueda = 'ag';
    component.aplicarBusqueda();
    component.terminoBusqueda = 'agua';
    component.aplicarBusqueda();
    tick(400);

    expect(transaccionServiceSpy.obtenerTransacciones).toHaveBeenCalledTimes(1);
    expect(transaccionServiceSpy.obtenerTransacciones).toHaveBeenCalledWith(
      0, 10, jasmine.objectContaining({ cuentaId: 34, busqueda: 'agua' }), undefined,
    );
    expect(component.paginaActual).toBe(1);
  }));

  it('guarda la búsqueda con los filtros para conservarla al cambiar de vista', fakeAsync(() => {
    const filtroService = TestBed.inject(FiltroService);
    spyOn(filtroService, 'guardarFiltros');

    component.terminoBusqueda = ' sup ';
    component.aplicarBusqueda();
    tick(400);

    expect(filtroService.guardarFiltros).toHaveBeenCalledWith(
      jasmine.objectContaining({ busqueda: 'sup' }), jasmine.anything(), null,
    );
  }));

  it('mantiene la búsqueda al cambiar de página y la borra al limpiar filtros', () => {
    component.terminoBusqueda = 'agua';
    component.totalPaginasBackend = 2;
    component.cambiarPagina(2);
    expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2]?.busqueda).toBe('agua');

    component.limpiarFiltros();
    expect(component.terminoBusqueda).toBe('');
    expect(transaccionServiceSpy.obtenerTransacciones.calls.mostRecent().args[2]?.busqueda).toBeNull();
  });

  it('debe filtrar por tipo desde la primera página', () => {
    const transaccionesMock: Transaccion[] = Array.from({ length: 10 }, (_, index): Transaccion => ({
      id: index + 1,
      fecha: new Date().toISOString(),
      monto: 1000 + index,
      tipo: index % 2 === 0 ? 'EGRESO' : 'INGRESO',
      periodoFacturacion: '2026-03',
    }));

    configurarMockFiltros(transaccionesMock);

    component.ngOnInit();
    component.filtros.tipo = 'EGRESO';
    component.aplicarFiltros();

    expect(component.transaccionesFiltradas.length).toBe(5);
    expect(component.transaccionesFiltradas.every((item) => item.tipo === 'EGRESO')).toBeTrue();
  });

  it('debe filtrar por mes de facturacion', () => {
    const transaccionesMock: Transaccion[] = [
      { id: 1, fecha: '2026-01-10', periodoFacturacion: '2026-01', monto: 1000, tipo: 'INGRESO' },
      { id: 2, fecha: '2026-02-15', periodoFacturacion: '2026-02', monto: 2000, tipo: 'EGRESO' },
    ];

    configurarMockFiltros(transaccionesMock);

    component.ngOnInit();
    component.modoBusqueda = 'PERIODO_FACTURACION';
    component.filtros.mesFacturacion = '2026-01';
    component.aplicarFiltros();

    expect(component.transaccionesFiltradas.length).toBe(1);
    expect(component.transaccionesFiltradas[0].id).toBe(1);
  });

  it('debe filtrar por fecha de transaccion cuando el modo es fecha', () => {
    const transaccionesMock: Transaccion[] = [
      { id: 1, fecha: '2026-03-01', periodoFacturacion: '2026-01', monto: 1000, tipo: 'INGRESO' },
      { id: 2, fecha: '2026-03-10', periodoFacturacion: '2026-02', monto: 1500, tipo: 'EGRESO' },
      { id: 3, fecha: '2026-03-20', periodoFacturacion: '2026-03', monto: 1800, tipo: 'EGRESO' },
    ];

    configurarMockFiltros(transaccionesMock);

    component.ngOnInit();
    component.modoBusqueda = 'FECHA_TRANSACCION';
    component.filtros.modoFecha = 'RANGO';
    component.filtros.fechaDesde = '2026-03-05';
    component.filtros.fechaHasta = '2026-03-15';
    component.aplicarFiltros();

    expect(component.transaccionesFiltradas.length).toBe(1);
    expect(component.transaccionesFiltradas[0].id).toBe(2);
  });

  it('debe filtrar por rango exacto de fechas', () => {
    const transaccionesMock: Transaccion[] = [
      { id: 1, fecha: '2026-03-01', monto: 1000, tipo: 'INGRESO' },
      { id: 2, fecha: '2026-03-10', monto: 1500, tipo: 'EGRESO' },
      { id: 3, fecha: '2026-03-20', monto: 1800, tipo: 'EGRESO' },
    ];

    configurarMockFiltros(transaccionesMock);

    component.ngOnInit();
    component.filtros.modoFecha = 'RANGO';
    component.filtros.fechaDesde = '2026-03-05';
    component.filtros.fechaHasta = '2026-03-15';
    component.aplicarFiltros();

    expect(component.transaccionesFiltradas.length).toBe(1);
    expect(component.transaccionesFiltradas[0].id).toBe(2);
  });

  it('debe ordenar datos usando dataSource', () => {
    const transaccionesMock: Transaccion[] = [
      { id: 1, fecha: '2026-03-01', monto: 100, tipo: 'INGRESO' },
      { id: 2, fecha: '2026-03-02', monto: 500, tipo: 'EGRESO' },
    ];
    component.dataSource.data = transaccionesMock;
    const sort = new MatSort();
    sort.active = 'monto';
    sort.direction = 'asc';
    component.dataSource.sort = sort;
    component.dataSource.sortData(component.dataSource.data, sort);

    expect(component.dataSource.connect().value[0].monto).toBe(100);

    sort.direction = 'desc';
    component.dataSource.sortData(component.dataSource.data, sort);
    expect(component.dataSource.connect().value[0].monto).toBe(500);
  });

  describe('eliminación de transacciones', () => {
    const transaccion: Transaccion = { id: 7, fecha: '2026-09-05', monto: 1000, tipo: 'EGRESO' };

    beforeEach(() => {
      transaccionServiceSpy.eliminarTransaccion = jasmine.createSpy('eliminarTransaccion');
      transaccionServiceSpy.eliminarTransaccion.and.returnValue(of(void 0));
      spyOn(window, 'confirm').and.returnValue(true);
    });

    it('envía solo el id de la transacción', () => {
      component.eliminarTransaccion(transaccion);

      expect(transaccionServiceSpy.eliminarTransaccion).toHaveBeenCalledWith(7);
    });

    it('no llama al servicio si el usuario cancela la confirmación', () => {
      (window.confirm as jasmine.Spy).and.returnValue(false);

      component.eliminarTransaccion(transaccion);

      expect(transaccionServiceSpy.eliminarTransaccion).not.toHaveBeenCalled();
    });

    it('muestra el mensaje del backend cuando rechaza el borrado', () => {
      transaccionServiceSpy.eliminarTransaccion.and.returnValue(
        throwError(() => ({ error: { message: 'No tienes permiso para eliminar esta transacción' } }))
      );

      component.eliminarTransaccion(transaccion);

      expect(component.error).toContain('No tienes permiso');
      expect(component.cargandoTransacciones).toBeFalse();
    });
  });
});

