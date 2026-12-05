import { LOCALE_ID } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';

import { ImportarTransaccionesComponent } from './importar-transacciones';
import { ImportacionService } from '../../services/importacion.service';
import { ImportacionEnCursoService } from '../../services/importacion-en-curso.service';
import { CuentaService } from '../../services/cuenta.service';
import { CategoriaService } from '../../services/categoria.service';
import { CambiosFinancierosService } from '../../services/cambios-financieros.service';
import { AnalisisImportacion } from '../../models/importacion.model';
import { Categoria } from '../../models/categoria.model';

const ANALISIS_PRUEBA: AnalisisImportacion = {
  archivo: 'visa.pdf',
  cuentaId: 10,
  cuentaNombre: 'Visa',
  periodoFacturacion: '2026-11',
  medio: 'CREDITO',
  observaciones: 'Estado de cuenta Visa',
  resumen: {
    cantidad: 3, totalEgresos: 15990, totalIngresos: 500000, fechaDesde: '2026-11-02',
    fechaHasta: '2026-11-05', sinCategoria: 1, posiblesDuplicados: 1, porCategoria: [],
  },
  movimientos: [
    { fecha: '2026-11-02', descripcion: 'Lider', monto: 12990, tipo: 'EGRESO', categoriaId: 1,
      subcategoriaId: 2, cuotaActual: 3, totalCuotas: 12, posibleDuplicado: false, advertencias: [] },
    { fecha: '2026-11-03', descripcion: 'Copec', monto: 3000, tipo: 'EGRESO', categoriaId: null,
      subcategoriaId: null, cuotaActual: null, totalCuotas: null, posibleDuplicado: true, advertencias: ['dup'] },
    { fecha: '2026-11-05', descripcion: 'Sueldo', monto: 500000, tipo: 'INGRESO', categoriaId: 3,
      subcategoriaId: null, cuotaActual: null, totalCuotas: null, posibleDuplicado: false, advertencias: [] },
  ],
};

registerLocaleData(localeEs);

const CUPO = { limite: 5, usados: 2, restantes: 3, renuevaEl: '2026-12-07' };

describe('ImportarTransaccionesComponent', () => {
  let fixture: ComponentFixture<ImportarTransaccionesComponent>;
  let component: ImportarTransaccionesComponent;
  let importacion: jasmine.SpyObj<ImportacionService>;
  let estado: ImportacionEnCursoService;

  const categorias: Categoria[] = [
    { id: 1, nombre: 'Alimentación', tipo: 'EGRESO' },
    { id: 2, nombre: 'Supermercado', tipo: 'EGRESO', parentId: 1 },
    { id: 3, nombre: 'Sueldo', tipo: 'INGRESO' },
    { id: 4, nombre: 'Préstamo', tipo: 'EGRESO', codigoSistema: 'PRESTAMO_EGRESO' },
  ];

  const crear = () => {
    fixture = TestBed.createComponent(ImportarTransaccionesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.removeItem(ImportacionEnCursoService.CLAVE);
    importacion = jasmine.createSpyObj('ImportacionService',
      ['iniciarAnalisis', 'esperarResultado', 'confirmar', 'cancelar', 'obtenerCupo']);
    importacion.obtenerCupo.and.returnValue(of(CUPO));
    importacion.cancelar.and.returnValue(of(void 0));
    await TestBed.configureTestingModule({
      imports: [ImportarTransaccionesComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: LOCALE_ID, useValue: 'es' },
        { provide: ImportacionService, useValue: importacion },
        { provide: CuentaService, useValue: { obtenerCuentas: () => of([{ id: 10, nombre: 'Visa', tipo: 'CREDITO' }, { id: 11, nombre: 'Corriente', tipo: 'CORRIENTE' }]) } },
        { provide: CategoriaService, useValue: { obtenerCategorias: () => of(categorias) } },
      ],
    }).compileComponents();
    estado = TestBed.inject(ImportacionEnCursoService);
    crear();
  });

  afterEach(() => localStorage.removeItem(ImportacionEnCursoService.CLAVE));

  it('muestra los análisis que quedan y descuenta al iniciar uno', () => {
    const texto = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto()).toContain('Te quedan 3 de 5 análisis esta semana');
    expect(texto()).toContain('lunes 7 de diciembre');

    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(NEVER);
    component.elegir(new File(['%PDF'], 'visa.pdf'));
    component.analizar();
    fixture.detectChanges();
    expect(component.cupo()?.restantes).toBe(2);

    component.cancelar();
    fixture.detectChanges();
    expect(importacion.obtenerCupo).toHaveBeenCalledTimes(2);
  });

  it('sin análisis disponibles bloquea el botón', () => {
    importacion.obtenerCupo.and.returnValue(of({ ...CUPO, usados: 5, restantes: 0 }));
    estado.reiniciar();
    fixture.detectChanges();
    estado.paso.set('ANALIZANDO');
    fixture.detectChanges();
    estado.paso.set('SUBIR');
    fixture.detectChanges();

    component.elegir(new File(['%PDF'], 'visa.pdf'));
    fixture.detectChanges();
    const boton = (fixture.nativeElement as HTMLElement).querySelector('.acciones .btn-principal') as HTMLButtonElement;
    expect(boton.disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Usaste los 5 análisis de esta semana');
    component.analizar();
    expect(importacion.iniciarAnalisis).not.toHaveBeenCalled();
  });

  it('rechaza archivos de más de 10 MB sin llamar al backend', () => {
    const grande = new File(['x'], 'grande.pdf');
    Object.defineProperty(grande, 'size', { value: 11 * 1024 * 1024 });
    component.elegir(grande);
    expect(component.archivo).toBeNull();
    expect(component.error).toContain('10 MB');
    expect(importacion.iniciarAnalisis).not.toHaveBeenCalled();
  });

  it('analiza el archivo y muestra la propuesta con los duplicados desmarcados', () => {
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(of(ANALISIS_PRUEBA));
    component.elegir(new File(['%PDF'], 'visa.pdf'));
    component.analizar();
    fixture.detectChanges();

    expect(importacion.esperarResultado).toHaveBeenCalledWith('job');
    expect(component.paso).toBe('REVISAR');
    expect(component.seleccionadas.length).toBe(2);
    expect(component.totalEgresos).toBe(12990);
    expect(component.totalIngresos).toBe(500000);
    const texto = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(texto).toContain('Se agregarán 2 de 3 movimientos');
    expect(texto).toContain('Visa');
  });

  it('el análisis sigue al salir de la página y se retoma al volver', () => {
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(NEVER);
    component.elegir(new File(['%PDF'], 'visa.pdf'));
    component.analizar();
    fixture.destroy();

    expect(estado.paso()).toBe('ANALIZANDO');
    crear();
    expect(component.paso).toBe('ANALIZANDO');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('visa.pdf');
  });

  it('conserva las ediciones de la vista previa al salir y volver', () => {
    estado.cargarPropuesta(ANALISIS_PRUEBA, 'DEBITO');
    component.filas[0].descripcion = 'Lider editado';
    fixture.destroy();
    crear();
    expect(component.paso).toBe('REVISAR');
    expect(component.filas[0].descripcion).toBe('Lider editado');
  });

  it('cancelar el análisis avisa al backend y vuelve a subir archivo', () => {
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(NEVER);
    component.elegir(new File(['%PDF'], 'visa.pdf'));
    component.analizar();

    component.cancelar();

    expect(importacion.cancelar).toHaveBeenCalledWith('job');
    expect(component.paso).toBe('SUBIR');
    expect(localStorage.getItem(ImportacionEnCursoService.CLAVE)).toBeNull();
  });

  it('descartar la propuesta pide confirmación', () => {
    estado.cargarPropuesta(ANALISIS_PRUEBA, 'DEBITO');
    spyOn(window, 'confirm').and.returnValues(false, true);
    component.cancelar();
    expect(component.paso).toBe('REVISAR');
    component.cancelar();
    expect(component.paso).toBe('SUBIR');
    expect(importacion.cancelar).not.toHaveBeenCalled();
  });

  it('no ofrece categorías de préstamo y filtra por tipo', () => {
    expect(component.opcionesPara('EGRESO').map((o) => o.id)).toEqual([1, 2]);
    expect(component.opcionesPara('INGRESO').map((o) => o.id)).toEqual([3]);
  });

  it('arma los requests con categoría padre, subcategoría, cuotas y período', () => {
    estado.cargarPropuesta(ANALISIS_PRUEBA, 'DEBITO');
    const request = component.aRequest(component.filas[0], 10);
    expect(request).toEqual(jasmine.objectContaining({
      cuentaId: 10, categoriaId: 1, subcategoriaId: 2, medio: 'CREDITO', periodoFacturacion: '2026-11',
      cuotaActual: 3, totalCuotas: 12, monto: 12990, esRecurrente: false,
    }));

    component.cambiarCuenta(11);
    const debito = component.aRequest(component.filas[0], 11);
    expect(debito.medio).toBe('DEBITO');
    expect(debito.periodoFacturacion).toBeNull();
    expect(debito.cuotaActual).toBeNull();
  });

  it('al cambiar el tipo limpia una categoría que ya no corresponde', () => {
    estado.cargarPropuesta(ANALISIS_PRUEBA, 'DEBITO');
    component.cambiarTipo(component.filas[0], 'INGRESO');
    expect(component.filas[0].categoriaSel).toBeNull();
  });

  it('confirma solo las seleccionadas, limpia la importación y vuelve a transacciones', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate');
    const cambios = TestBed.inject(CambiosFinancierosService);
    spyOn(cambios, 'notificar');
    importacion.confirmar.and.returnValue(of({ creadas: 2, ids: [1, 2] }));
    estado.cargarPropuesta(ANALISIS_PRUEBA, 'DEBITO');

    component.confirmar();

    expect(importacion.confirmar.calls.mostRecent().args[0].length).toBe(2);
    expect(cambios.notificar).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/transacciones']);
    expect(estado.paso()).toBe('SUBIR');
  });

  it('muestra el error del backend y permite reintentar', () => {
    importacion.confirmar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { message: 'Fila 2: La cuenta no existe' },
    })));
    estado.cargarPropuesta(ANALISIS_PRUEBA, 'DEBITO');
    component.confirmar();
    expect(component.paso).toBe('REVISAR');
    expect(component.error).toBe('Fila 2: La cuenta no existe');
  });
});
