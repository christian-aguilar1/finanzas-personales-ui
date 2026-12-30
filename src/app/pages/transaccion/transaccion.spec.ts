import { ComercioService } from '../../services/comercio.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ActivatedRoute, provideRouter, Router, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import { CategoriaService } from '../../services/categoria.service';
import { CuentaService } from '../../services/cuenta.service';
import { TransaccionService } from '../../services/transaccion.service';
import { PrestamoService } from '../../services/prestamo.service';

import { TransaccionComponent } from './transaccion';

const crearSnapshot = () => ({
  paramMap: { get: () => null },
  params: {},
  queryParams: {},
  fragment: null,
  matrixParams: {},
  url: [],
});

describe('Transaccion', () => {
  let component: TransaccionComponent;
  let fixture: ComponentFixture<TransaccionComponent>;
  let agregarTransaccion: jasmine.Spy;

  const categorias = [{ id: 3, nombre: 'Mercadería', tipo: 'EGRESO', parentId: null }];
  const cuentas = [{ id: 1, nombre: 'Cuenta Corriente', tipo: 'DEBITO' }];

  const crearComponente = (cuentasRespuesta: unknown[], categoriasRespuesta: unknown[]) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TransaccionComponent],
      providers: [
        provideRouter([]),
        { provide: ComercioService, useValue: { obtenerComercios: () => of([]) } },
        { provide: ActivatedRoute, useValue: { snapshot: crearSnapshot() } },
        { provide: CategoriaService, useValue: { obtenerCategorias: () => of(categoriasRespuesta) } },
        { provide: CuentaService, useValue: { obtenerCuentas: () => of(cuentasRespuesta) } },
        { provide: TransaccionService, useValue: { agregarTransaccion, obtenerNombresRecurrentes: () => of([]) } },
        { provide: PrestamoService, useValue: { obtenerPrestamos: () => of([]) } },
        { provide: MessageService, useValue: { add: jasmine.createSpy('add') } },
      ],
    });

    fixture = TestBed.createComponent(TransaccionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    agregarTransaccion = jasmine.createSpy('agregarTransaccion').and.returnValue(of({}));

    await TestBed.configureTestingModule({
      imports: [TransaccionComponent],
      providers: [
        provideRouter([]),
        { provide: ComercioService, useValue: { obtenerComercios: () => of([]) } },
        { provide: ActivatedRoute, useValue: { snapshot: crearSnapshot() } },
        { provide: CategoriaService, useValue: { obtenerCategorias: () => of(categorias) } },
        { provide: CuentaService, useValue: { obtenerCuentas: () => of(cuentas) } },
        { provide: TransaccionService, useValue: { agregarTransaccion, obtenerNombresRecurrentes: () => of([]) } },
        { provide: PrestamoService, useValue: { obtenerPrestamos: () => of([]) } },
        { provide: MessageService, useValue: { add: jasmine.createSpy('add') } },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(TransaccionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('periodos de facturación', () => {
    afterEach(() => {
      jasmine.clock().uninstall();
      history.replaceState(null, '');
    });

    const crearEn = (fecha: Date) => {
      jasmine.clock().install();
      jasmine.clock().mockDate(fecha);
      crearComponente(cuentas, categorias);
      return component.periodosFacturacion.map(p => p.valor);
    };

    it('en diciembre permite elegir enero del año siguiente', () => {
      expect(crearEn(new Date(2026, 11, 30))).toContain('2027-01');
      expect(component.periodosFacturacion.find(p => p.valor === '2027-01')?.etiqueta).toBe('Enero 2027');
      expect(component.transaccionForm.get('periodoFacturacion')?.value).toBe('2026-12');
    });

    it('en enero permite elegir diciembre del año anterior', () => {
      expect(crearEn(new Date(2027, 0, 5))).toContain('2026-12');
    });

    it('agrega el período de la transacción editada si queda fuera del rango', () => {
      history.replaceState({ transaccion: { tipo: 'EGRESO', fecha: '2024-03-10', periodoFacturacion: '2024-03', monto: 1000 } }, '');
      expect(crearEn(new Date(2026, 11, 30))[0]).toBe('2024-03');
      expect(component.transaccionForm.get('periodoFacturacion')?.value).toBe('2024-03');
    });
  });

  it('exige nombre al marcar recurrente y acepta texto libre', () => {
    component.transaccionForm.patchValue({esRecurrente: true, nombreRecurrente: '   '});
    expect(component.transaccionForm.get('nombreRecurrente')?.invalid).toBeTrue();
    component.transaccionForm.patchValue({nombreRecurrente: 'Gasto común'});
    expect(component.transaccionForm.get('nombreRecurrente')?.valid).toBeTrue();
    component.transaccionForm.patchValue({nombreRecurrente: 'x'.repeat(101)});
    expect(component.transaccionForm.get('nombreRecurrente')?.invalid).toBeTrue();
    component.transaccionForm.patchValue({esRecurrente: false});
    expect(component.transaccionForm.get('nombreRecurrente')?.valid).toBeTrue();
  });

  it('pide persona y fecha al registrar un préstamo y ordena las categorías padre', () => {
    component.categorias = [
      { id: 9, nombre: 'Viajes', tipo: 'EGRESO', parentId: null },
      { id: 8, nombre: 'Préstamo', tipo: 'EGRESO', parentId: null, codigoSistema: 'PRESTAMO_EGRESO' },
      { id: 7, nombre: 'Abarrotes', tipo: 'EGRESO', parentId: 9 },
    ];
    expect(component.categoriasPadreFiltradas.map(c => c.nombre)).toEqual(['Préstamo', 'Viajes']);
    component.buscarCategoria = 'abarrotes';
    expect(component.categoriasPadreFiltradas.map(c => c.nombre)).toEqual(['Viajes']);
    component.seleccionarCategoria(component.categorias[1]);
    expect(component.transaccionForm.get('prestamoMontoDevuelto')?.valid).toBeTrue();
    expect(component.transaccionForm.get('prestamoPersona')?.invalid).toBeTrue();
    expect(component.transaccionForm.get('prestamoFechaDevolucion')?.invalid).toBeTrue();
    component.transaccionForm.patchValue({ prestamoPersona: 'Ana', prestamoFechaDevolucion: '2026-11-30' });
    expect(component.transaccionForm.get('prestamoPersona')?.valid).toBeTrue();
  });

  it('pide cuánto del préstamo se devuelve al pagarlo en cuotas y lo envía', () => {
    component.categorias = [
      { id: 8, nombre: 'Préstamo', tipo: 'EGRESO', parentId: null, codigoSistema: 'PRESTAMO_EGRESO' },
    ];
    component.prestamos = [{
      transaccionId: 50, tipo: 'RECIBIDO', persona: 'Juan', fechaPrestamo: '2026-10-01',
      fechaDevolucion: '2026-12-01', monto: 500000, devuelto: 0, pendiente: 500000,
    }];
    component.transaccionForm.patchValue({
      cuenta: 1, monto: 45000, categoria: 8, prestamoOrigenIds: [50],
      esCompraCuotas: true, cuotaActual: 1, totalCuotas: 12,
    });
    const montoDevuelto = component.transaccionForm.get('prestamoMontoDevuelto')!;
    expect(component.esDevolucionEnCuotas).toBeTrue();
    expect(component.totalPlanCuotas).toBe(540000);
    expect(montoDevuelto.hasError('required')).toBeTrue();
    montoDevuelto.setValue(520000);
    expect(montoDevuelto.hasError('superaPendiente')).toBeTrue();
    montoDevuelto.setValue(460000);
    expect(montoDevuelto.valid).toBeTrue();

    component.guardar();
    expect(agregarTransaccion.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      prestamoOrigenId: 50, prestamoOrigenIds: [50], totalCuotas: 12, prestamoMontoDevuelto: 460000,
    }));
  });

  it('reparte una devolución entre varios préstamos, del más antiguo al más nuevo', () => {
    component.categorias = [
      { id: 8, nombre: 'Préstamo', tipo: 'EGRESO', parentId: null, codigoSistema: 'PRESTAMO_EGRESO' },
    ];
    component.prestamos = [
      { transaccionId: 61, tipo: 'RECIBIDO', persona: 'Alan', fechaPrestamo: '2026-11-10',
        fechaDevolucion: null, monto: 50, devuelto: 0, pendiente: 50 },
      { transaccionId: 60, tipo: 'RECIBIDO', persona: 'Alan', fechaPrestamo: '2026-11-01',
        fechaDevolucion: null, monto: 100, devuelto: 0, pendiente: 100 },
    ];
    component.transaccionForm.patchValue({ cuenta: 1, monto: 120, categoria: 8 });
    expect(component.prestamosParaDevolver.map(p => p.transaccionId)).toEqual([60, 61]);
    component.alternarPrestamo(61, true);
    component.alternarPrestamo(60, true);
    expect(component.esPrestamoNuevo).toBeFalse();
    expect(component.repartoPrevisto.map(l => [l.abono, l.quedaPendiente])).toEqual([[100, 0], [20, 30]]);

    component.transaccionForm.patchValue({ monto: 151 });
    expect(component.transaccionForm.get('monto')?.hasError('superaPendiente')).toBeTrue();
    component.transaccionForm.patchValue({ monto: 120 });
    expect(component.transaccionForm.get('monto')?.valid).toBeTrue();

    component.guardar();
    expect(agregarTransaccion.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      prestamoOrigenId: 60, prestamoOrigenIds: [60, 61], prestamoPersona: null,
    }));

    component.alternarPrestamo(60, false);
    component.alternarPrestamo(61, false);
    expect(component.esPrestamoNuevo).toBeTrue();
  });

  it('sugiere por prefijo ignorando mayúsculas y tildes', () => {
    component.nombresRecurrentes = ['Gas', 'Gasto común', 'Luz'];
    component.transaccionForm.patchValue({nombreRecurrente: 'GÁ'});
    expect(component.sugerenciasRecurrentes).toEqual(['Gas', 'Gasto común']);
  });

  it('envía el nombre normalizado y null al desmarcar recurrente', () => {
    component.transaccionForm.patchValue({cuenta: 1, monto: 100, categoria: 3, esRecurrente: true, nombreRecurrente: ' Gasto   común '});
    component.guardar();
    expect(agregarTransaccion.calls.mostRecent().args[0].nombreRecurrente).toBe('Gasto común');
    component.transaccionForm.patchValue({esRecurrente: false});
    component.guardar();
    expect(agregarTransaccion.calls.mostRecent().args[0].nombreRecurrente).toBeNull();
  });

  it('envía la frecuencia seleccionada y mantiene mensual como predeterminado', () => {
    expect(component.transaccionForm.value.frecuenciaRecurrencia).toBe('MENSUAL');
    component.transaccionForm.patchValue({cuenta: 1, monto: 100, categoria: 3, esRecurrente: true, nombreRecurrente: 'Seguro', frecuenciaRecurrencia: 'ANUAL'});
    component.guardar();
    expect(agregarTransaccion.calls.mostRecent().args[0].frecuenciaRecurrencia).toBe('ANUAL');
    component.transaccionForm.patchValue({esRecurrente: false}); component.guardar();
    expect(agregarTransaccion.calls.mostRecent().args[0].frecuenciaRecurrencia).toBeNull();
  });

  it('vuelve a recurrentes al guardar o cancelar una edición iniciada allí', () => {
    Object.assign(TestBed.inject(ActivatedRoute).snapshot, {queryParamMap: convertToParamMap({volver: 'recurrentes'})});
    Object.assign(TestBed.inject(TransaccionService), {actualizarTransaccion: agregarTransaccion});
    const navegar = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.ngOnInit(); component.modoEdicion = true; component.transaccionId = 42;
    component.transaccionForm.patchValue({cuenta: 1, monto: 100, categoria: 3, esRecurrente: true, nombreRecurrente: 'Disney+'});
    component.cancelar();
    expect(navegar).toHaveBeenCalledWith(['/recurrentes']);
    navegar.calls.reset(); component.guardar();
    expect(navegar).toHaveBeenCalledWith(['/recurrentes']);
  });

  it('ignora signos en las sugerencias y rechaza nombres formados solo por símbolos', () => {
    component.nombresRecurrentes = ['Disney+', 'Gasto común'];
    component.transaccionForm.patchValue({nombreRecurrente: 'DÍS-NEY'});
    expect(component.sugerenciasRecurrentes).toEqual(['Disney+']);
    component.transaccionForm.patchValue({esRecurrente: true, nombreRecurrente: '***'});
    expect(component.transaccionForm.get('nombreRecurrente')?.invalid).toBeTrue();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('marca como recurrente una transacción recurrente al cargarla para editar', () => {
    (component as unknown as { cargarTransaccionEnFormulario: (t: unknown) => void })
      .cargarTransaccionEnFormulario({
        id: 5,
        tipo: 'EGRESO',
        fecha: '2026-10-01',
        monto: 1000,
        esRecurrente: true,
      });

    expect(component.transaccionForm.value.esRecurrente).toBeTrue();
  });

  it('deja desmarcada una transacción que no es recurrente', () => {
    (component as unknown as { cargarTransaccionEnFormulario: (t: unknown) => void })
      .cargarTransaccionEnFormulario({
        id: 6,
        tipo: 'EGRESO',
        fecha: '2026-10-01',
        monto: 1000,
        esRecurrente: false,
      });

    expect(component.transaccionForm.value.esRecurrente).toBeFalse();
  });

  it('acepta la cuota 0 en una compra en cuotas', () => {
    component.transaccionForm.patchValue({
      tipo: 'EGRESO',
      cuenta: 1,
      monto: 230033,
      categoria: 3,
      esCompraCuotas: true,
      cuotaActual: 0,
      totalCuotas: 12,
    });

    expect(component.transaccionForm.get('cuotaActual')?.valid).toBeTrue();
    expect(component.transaccionForm.get('totalCuotas')?.valid).toBeTrue();
    expect(component.transaccionForm.valid).toBeTrue();
  });

  it('rechaza un numero de cuotas negativo', () => {
    component.transaccionForm.patchValue({
      tipo: 'EGRESO',
      cuenta: 1,
      monto: 1000,
      categoria: 3,
      esCompraCuotas: true,
      cuotaActual: -1,
      totalCuotas: 12,
    });

    expect(component.transaccionForm.get('cuotaActual')?.valid).toBeFalse();
  });

  it('guarda la transaccion sin subcategoria', () => {
    component.transaccionForm.patchValue({
      tipo: 'EGRESO',
      cuenta: 1,
      monto: 1000,
      categoria: 3,
      descripcion: 'Compra',
    });

    component.guardar();

    expect(agregarTransaccion).toHaveBeenCalledTimes(1);
    expect(agregarTransaccion.calls.mostRecent().args[0].subcategoriaId).toBeNull();
  });

  it('no manda el userId porque el backend lo deduce del token', () => {
    component.transaccionForm.patchValue({
      tipo: 'EGRESO',
      cuenta: 1,
      monto: 1000,
      categoria: 3,
    });

    component.guardar();

    expect(agregarTransaccion.calls.mostRecent().args[0].userId).toBeUndefined();
  });

  it('bloquea el guardado mientras no exista ninguna cuenta', () => {
    crearComponente([], categorias);
    agregarTransaccion.calls.reset();

    component.transaccionForm.patchValue({
      tipo: 'EGRESO',
      cuenta: 1,
      monto: 1000,
      categoria: 3,
    });

    expect(component.bloqueoConfiguracionInicial).toBeTrue();
    component.guardar();

    expect(agregarTransaccion).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Todavía no tienes cuentas');
  });

  it('bloquea el guardado mientras no exista ninguna categoría', () => {
    crearComponente(cuentas, []);
    agregarTransaccion.calls.reset();

    expect(component.bloqueoConfiguracionInicial).toBeTrue();
    component.guardar();

    expect(agregarTransaccion).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Todavía no tienes categorías');
  });

  it('permite guardar cuando hay al menos una cuenta y una categoría', () => {
    expect(component.bloqueoConfiguracionInicial).toBeFalse();

    component.transaccionForm.patchValue({
      tipo: 'EGRESO',
      cuenta: 1,
      monto: 1000,
      categoria: 3,
    });

    component.guardar();

    expect(agregarTransaccion).toHaveBeenCalledTimes(1);
  });

  describe('medio de pago', () => {
    const guardarConCuenta = (cuentaId: number) => {
      component.transaccionForm.patchValue({
        tipo: 'EGRESO',
        cuenta: cuentaId,
        monto: 1000,
        categoria: 3,
      });

      component.guardar();

      return agregarTransaccion.calls.mostRecent().args[0].medio;
    };

    it('usa el tipo de la cuenta seleccionada', () => {
      crearComponente(
        [
          { id: 1, nombre: 'Cuenta Corriente', tipo: 'DEBITO' },
          { id: 2, nombre: 'Billetera', tipo: 'EFECTIVO' },
          { id: 3, nombre: 'Tarjeta', tipo: 'CREDITO' },
        ],
        categorias,
      );
      agregarTransaccion.calls.reset();

      expect(guardarConCuenta(1)).toBe('DEBITO');
      expect(guardarConCuenta(2)).toBe('EFECTIVO');
      expect(guardarConCuenta(3)).toBe('CREDITO');
    });

    it('imputa una cuenta de ahorro como DEBITO', () => {
      crearComponente([{ id: 7, nombre: 'Ahorro', tipo: 'AHORRO' }], categorias);
      agregarTransaccion.calls.reset();

      expect(guardarConCuenta(7)).toBe('DEBITO');
    });

    it('una compra en cuotas siempre va como CREDITO', () => {
      crearComponente([{ id: 2, nombre: 'Billetera', tipo: 'EFECTIVO' }], categorias);
      agregarTransaccion.calls.reset();

      component.transaccionForm.patchValue({
        tipo: 'EGRESO',
        cuenta: 2,
        monto: 120000,
        categoria: 3,
        esCompraCuotas: true,
        cuotaActual: 1,
        totalCuotas: 12,
      });

      component.guardar();

      const request = agregarTransaccion.calls.mostRecent().args[0];

      expect(request.medio).toBe('CREDITO');
      expect(request.cuotaActual).toBe(1);
      expect(request.totalCuotas).toBe(12);
    });

    it('cae a EFECTIVO si la cuenta ya no está en el catálogo', () => {
      expect(guardarConCuenta(99)).toBe('EFECTIVO');
    });
  });
});
