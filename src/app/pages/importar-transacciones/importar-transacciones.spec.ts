import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';

import { ImportarTransaccionesComponent } from './importar-transacciones';
import { ImportacionService } from '../../services/importacion.service';
import { CuentaService } from '../../services/cuenta.service';
import { CategoriaService } from '../../services/categoria.service';
import { CambiosFinancierosService } from '../../services/cambios-financieros.service';
import { AnalisisImportacion } from '../../models/importacion.model';
import { Categoria } from '../../models/categoria.model';

describe('ImportarTransaccionesComponent', () => {
  let fixture: ComponentFixture<ImportarTransaccionesComponent>;
  let component: ImportarTransaccionesComponent;
  let importacion: jasmine.SpyObj<ImportacionService>;

  const categorias: Categoria[] = [
    { id: 1, nombre: 'Alimentación', tipo: 'EGRESO' },
    { id: 2, nombre: 'Supermercado', tipo: 'EGRESO', parentId: 1 },
    { id: 3, nombre: 'Sueldo', tipo: 'INGRESO' },
    { id: 4, nombre: 'Préstamo', tipo: 'EGRESO', codigoSistema: 'PRESTAMO_EGRESO' },
  ];

  const analisis: AnalisisImportacion = {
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

  beforeEach(async () => {
    importacion = jasmine.createSpyObj('ImportacionService', ['iniciarAnalisis', 'esperarResultado', 'confirmar']);
    await TestBed.configureTestingModule({
      imports: [ImportarTransaccionesComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: ImportacionService, useValue: importacion },
        { provide: CuentaService, useValue: { obtenerCuentas: () => of([{ id: 10, nombre: 'Visa', tipo: 'CREDITO' }, { id: 11, nombre: 'Corriente', tipo: 'CORRIENTE' }]) } },
        { provide: CategoriaService, useValue: { obtenerCategorias: () => of(categorias) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ImportarTransaccionesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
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
    importacion.esperarResultado.and.returnValue(of(analisis));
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

  it('no ofrece categorías de préstamo y filtra por tipo', () => {
    expect(component.opcionesPara('EGRESO').map((o) => o.id)).toEqual([1, 2]);
    expect(component.opcionesPara('INGRESO').map((o) => o.id)).toEqual([3]);
  });

  it('arma los requests con categoría padre, subcategoría, cuotas y período', () => {
    component.cargarPropuesta(analisis);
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
    component.cargarPropuesta(analisis);
    component.cambiarTipo(component.filas[0], 'INGRESO');
    expect(component.filas[0].categoriaSel).toBeNull();
  });

  it('confirma solo las seleccionadas, avisa el cambio y vuelve a transacciones', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate');
    const cambios = TestBed.inject(CambiosFinancierosService);
    spyOn(cambios, 'notificar');
    importacion.confirmar.and.returnValue(of({ creadas: 2, ids: [1, 2] }));
    component.cargarPropuesta(analisis);

    component.confirmar();

    expect(importacion.confirmar.calls.mostRecent().args[0].length).toBe(2);
    expect(cambios.notificar).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/transacciones']);
  });

  it('muestra el error del backend y permite reintentar', () => {
    importacion.confirmar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { message: 'Fila 2: La cuenta no existe' },
    })));
    component.cargarPropuesta(analisis);
    component.confirmar();
    expect(component.paso).toBe('REVISAR');
    expect(component.error).toBe('Fila 2: La cuenta no existe');
  });
});
