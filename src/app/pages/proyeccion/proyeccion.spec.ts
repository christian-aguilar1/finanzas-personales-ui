import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Proyeccion } from '../../models/transaccion.model';
import { TransaccionService } from '../../services/transaccion.service';

import { ProyeccionComponent } from './proyeccion';

describe('ProyeccionComponent', () => {
  let component: ProyeccionComponent;
  let fixture: ComponentFixture<ProyeccionComponent>;
  let obtenerProyeccion: jasmine.Spy;
  let agregarTransaccion: jasmine.Spy;
  let omitirOcurrenciaRecurrente: jasmine.Spy;
  let restaurarOcurrenciaRecurrente: jasmine.Spy;

  const mockProyeccion: Proyeccion = {
    periodo: '2026-10',
    ingresoTotal: 100000,
    egresoTotal: 40000,
    total: 60000,
    ingresosPorCategoria: [{ categoriaPadreId: 75, categoriaNombre: 'Sueldo', total: 100000, cantidad: 1 }],
    egresosPorCategoria: [
      { categoriaPadreId: 1, categoriaNombre: 'Gastos Obligatorios', total: 30000, cantidad: 3 },
      { categoriaPadreId: null, categoriaNombre: 'Compras en cuotas', total: 10000, cantidad: 2 },
    ],
    transacciones: [
      {
        descripcion: 'Sueldo mensual',
        cuenta: 'Cuenta Corriente',
        categoria: 'Sueldo',
        cuota: null,
        fecha: '2026-09-30',
        monto: 100000,
        tipo: 'INGRESO',
        esRealizada: true,
      },
      {
        descripcion: 'BODEGA ACUENTA PANOTECA',
        cuenta: 'Visa Platinum',
        categoria: 'Compras en cuotas',
        cuota: '1/3',
        fecha: '2026-08-11',
        monto: 9573,
        tipo: 'EGRESO',
        esRealizada: false,
      },
      {
        descripcion: 'Arriendo',
        cuenta: 'Cuenta Corriente',
        categoria: 'Gastos Obligatorios',
        cuota: null,
        fecha: '2026-09-05',
        monto: 30000,
        tipo: 'EGRESO',
        esRealizada: true,
      },
    ],
  };

  beforeEach(async () => {
    obtenerProyeccion = jasmine.createSpy('obtenerProyeccion').and.returnValue(of(mockProyeccion));
    agregarTransaccion = jasmine.createSpy('agregarTransaccion').and.returnValue(of({}));
    omitirOcurrenciaRecurrente = jasmine.createSpy('omitirOcurrenciaRecurrente').and.returnValue(of(void 0));
    restaurarOcurrenciaRecurrente = jasmine.createSpy('restaurarOcurrenciaRecurrente').and.returnValue(of(void 0));

    await TestBed.configureTestingModule({
      imports: [ProyeccionComponent],
      providers: [
        {
          provide: TransaccionService,
          useValue: { obtenerProyeccion, agregarTransaccion, omitirOcurrenciaRecurrente, restaurarOcurrenciaRecurrente },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProyeccionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('carga la proyección del mes siguiente por defecto', () => {
    const ahora = new Date();
    const esperado = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1);
    const periodo = `${esperado.getFullYear()}-${String(esperado.getMonth() + 1).padStart(2, '0')}`;

    expect(component.mes).toBe(esperado.getMonth() + 1);
    expect(component.anio).toBe(esperado.getFullYear());
    expect(obtenerProyeccion).toHaveBeenCalledWith(periodo);
  });

  it('expone los totales y el detalle de la proyección', () => {
    expect(component.proyeccion).toEqual(mockProyeccion);
    expect(component.obtenerTotal()).toBe(60000);
    expect(component.obtenerIngresos().length).toBe(1);
    expect(component.obtenerEgresos().length).toBe(2);
  });

  it('expone el detalle de transacciones proyectadas en el mismo orden del backend', () => {
    const transacciones = component.obtenerTransacciones();

    expect(transacciones.length).toBe(3);
    expect(transacciones[0].tipo).toBe('INGRESO');
    expect(transacciones[1].cuota).toBe('1/3');
    expect(transacciones[1].categoria).toBe('Compras en cuotas');
  });

  it('renderiza una fila por transacción proyectada con sus columnas', () => {
    const filas = fixture.nativeElement.querySelectorAll('.tabla-detalle tbody tr');

    expect(filas.length).toBe(3);
    expect(filas[0].textContent).toContain('Sueldo mensual');
    expect(filas[0].textContent).toContain('Sueldo');
    expect(filas[1].textContent).toContain('BODEGA ACUENTA PANOTECA');
    expect(filas[1].textContent).toContain('Visa Platinum');
    expect(filas[1].textContent).toContain('1/3');
    expect(filas[1].textContent).toContain('11-08-2026');
    expect(filas[2].textContent).toContain('Arriendo');
  });

  it('muestra guion cuando la proyección no tiene cuota', () => {
    const filas = fixture.nativeElement.querySelectorAll('.tabla-detalle tbody tr');

    expect(component.formatearCuota(null)).toBe('-');
    expect(filas[0].textContent).toContain('-');
  });

  it('etiqueta cada transacción como realizada o proyectada', () => {
    const filas = fixture.nativeElement.querySelectorAll('.tabla-detalle tbody tr');

    expect(filas[0].textContent).toContain('Realizada');
    expect(filas[0].querySelector('.estado-transaccion.realizada')).toBeTruthy();
    expect(filas[1].textContent).toContain('Proyectada');
    expect(filas[1].querySelector('.estado-transaccion.proyectada')).toBeTruthy();
  });

  it('formatea las fechas de la proyección en formato dd-mm-aaaa', () => {
    expect(component.formatearFecha('2026-09-30')).toBe('30-09-2026');
    expect(component.formatearFecha('')).toBe('-');
  });

  it('ofrece los 12 meses y los años desde el actual hasta 10 años más', () => {
    const anioActual = new Date().getFullYear();
    expect(component.meses.length).toBe(12);
    expect(component.meses[0].valor).toBe(1);
    expect(component.anios.length).toBe(11);
    expect(component.anios[0]).toBe(anioActual);
    expect(component.anios[10]).toBe(anioActual + 10);
  });

  it('consulta la proyección del periodo actual', () => {
    obtenerProyeccion.calls.reset();
    const ahora = new Date();
    const periodo = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
    component.mes = ahora.getMonth() + 1;
    component.anio = ahora.getFullYear();

    component.cargarProyeccion();

    expect(component.esPeriodoDisponible()).toBeTrue();
    expect(obtenerProyeccion).toHaveBeenCalledWith(periodo);
    expect(component.proyeccion).toEqual(mockProyeccion);
  });

  it('no consulta ni muestra proyección para periodos pasados', () => {
    obtenerProyeccion.calls.reset();
    const ahora = new Date();
    const anterior = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
    component.mes = anterior.getMonth() + 1;
    component.anio = anterior.getFullYear();

    component.cargarProyeccion();

    expect(obtenerProyeccion).not.toHaveBeenCalled();
    expect(component.esPeriodoDisponible()).toBeFalse();
    expect(component.proyeccion).toBeNull();
  });

  it('distingue el periodo en curso de los futuros', () => {
    const enCurso = new Date();
    component.mes = enCurso.getMonth() + 1;
    component.anio = enCurso.getFullYear();

    expect(component.esPeriodoEnCurso()).toBeTrue();

    const futuro = new Date(enCurso.getFullYear(), enCurso.getMonth() + 1, 1);
    component.mes = futuro.getMonth() + 1;
    component.anio = futuro.getFullYear();
    expect(component.esPeriodoEnCurso()).toBeFalse();
  });

  it('menciona los movimientos ya registrados solo en el mes en curso', () => {
    const enCurso = new Date();
    component.mes = enCurso.getMonth() + 1;
    component.anio = enCurso.getFullYear();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.header p').textContent).toContain('ya registraste este mes');

    const futuro = new Date(enCurso.getFullYear(), enCurso.getMonth() + 1, 1);
    component.mes = futuro.getMonth() + 1;
    component.anio = futuro.getFullYear();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.header p').textContent).not.toContain('ya registraste este mes');
  });

  it('vuelve a consultar al cambiar el mes o el año', () => {
    obtenerProyeccion.calls.reset();
    component.anio = new Date().getFullYear() + 5;
    component.cargarProyeccion();
    component.mes = 6;
    component.cargarProyeccion();

    expect(obtenerProyeccion).toHaveBeenCalledTimes(2);
  });

  it('muestra un mensaje de error si la proyección falla', () => {
    obtenerProyeccion.and.returnValue(throwError(() => new Error('fallo')));
    spyOn(console, 'error');

    component.cargarProyeccion();

    expect(component.error).toContain('No se pudo calcular la proyección');
    expect(component.cargando).toBeFalse();
  });

  it('distribuye el monto en cuotas y ajusta el redondeo en la última', () => {
    component.montoSimulado = 100000;
    component.cuotasSimuladas = 3;

    expect(component.obtenerCuotaSimulada(0)).toBe(33333.33);
    expect(component.obtenerCuotaSimulada(1)).toBe(33333.33);
    expect(component.obtenerCuotaSimulada(2)).toBe(33333.34);
    expect([0, 1, 2].reduce((total, indice) => total + component.obtenerCuotaSimulada(indice), 0)).toBe(100000);
  });

  it('calcula el escenario para el mes seleccionado y los 11 siguientes', () => {
    component.montoSimulado = 100000;
    component.cuotasSimuladas = 3;

    component.simularCompra();

    expect(component.mesesSimulados.length).toBe(12);
    expect(component.mesesSimulados[0].periodo).toBe(`${component.anio}-${String(component.mes).padStart(2, '0')}`);
    expect(component.mesesSimulados[0].cuota).toBe(33333.33);
    expect(component.mesesSimulados[1].cuota).toBe(33333.33);
    expect(component.mesesSimulados[2].cuota).toBe(33333.34);
    expect(component.mesesSimulados[3].cuota).toBe(0);
  });

  it('registra una transacción proyectada con fecha actual conservando datos de origen', () => {
    const proyectada = {
      ...mockProyeccion.transacciones[1], cuentaId: 7, categoriaId: 8, subcategoriaId: 9,
      comercioId: 10, medio: 'CREDITO', totalCuotas: 3, cuotaActual: 2,
      esRecurrente: true, nombreRecurrente: 'Compra mensual', frecuenciaRecurrencia: 'MENSUAL' as const,
    };

    component.registrarProyectada(proyectada);

    expect(agregarTransaccion).toHaveBeenCalledWith(jasmine.objectContaining({
      cuentaId: 7, categoriaId: 8, subcategoriaId: 9, comercioId: 10, medio: 'CREDITO',
      periodoFacturacion: jasmine.any(String), fecha: jasmine.any(String), totalCuotas: 3,
      esRecurrente: true, nombreRecurrente: 'Compra mensual', incluirEnTotales: true,
    }));
  });

  it('registra la cuota y el período del mes proyectado, no los de la última cuota registrada', () => {
    component.mes = 12;
    component.anio = 2026;
    const proyectada = {
      ...mockProyeccion.transacciones[1], cuentaId: 7, medio: 'CREDITO',
      cuota: '6/6', totalCuotas: 6, cuotaActual: 5,
    };

    component.registrarProyectada(proyectada);

    expect(agregarTransaccion).toHaveBeenCalledWith(jasmine.objectContaining({
      periodoFacturacion: '2026-12', cuotaActual: 6, totalCuotas: 6,
    }));
  });

  it('suma al saldo lo marcado fuera de los totales', () => {
    const proyeccion = { ...mockProyeccion, saldoInicio: 100, ingresoTotal: 50, egresoTotal: 20, netoFueraDeTotales: -30 };

    expect(component.obtenerBalanceBase(proyeccion)).toBe(100);
  });

  it('omite y puede reintegrar una ocurrencia recurrente del periodo seleccionado', () => {
    const recurrente = {
      ...mockProyeccion.transacciones[2], esRecurrente: true, transaccionId: 93,
    };
    component.mes = 11;
    component.anio = 2026;

    component.omitirOcurrencia(recurrente);
    expect(omitirOcurrenciaRecurrente).toHaveBeenCalledWith(93, '2026-11');
    expect(component.avisoOcurrencia).toContain('se omitió');

    component.restaurarOcurrencia(recurrente);
    expect(restaurarOcurrenciaRecurrente).toHaveBeenCalledWith(93, '2026-11');
    expect(component.avisoOcurrencia).toContain('volvió a la proyección');
  });
});
