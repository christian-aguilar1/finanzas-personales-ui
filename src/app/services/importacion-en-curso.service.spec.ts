import { TestBed } from '@angular/core/testing';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { MessageService } from 'primeng/api';

import { ImportacionEnCursoService } from './importacion-en-curso.service';
import { ImportacionService } from './importacion.service';
import { AnalisisImportacion } from '../models/importacion.model';

describe('ImportacionEnCursoService', () => {
  let importacion: jasmine.SpyObj<ImportacionService>;
  let mensajes: jasmine.SpyObj<MessageService>;

  const analisis = {
    archivo: 'visa.pdf', cuentaId: 10, cuentaNombre: 'Visa', periodoFacturacion: '2026-11', medio: 'CREDITO',
    observaciones: '', resumen: {} as AnalisisImportacion['resumen'],
    movimientos: [{ fecha: '2026-11-02', descripcion: 'Lider', monto: 1000, tipo: 'EGRESO', categoriaId: 1,
      subcategoriaId: null, cuotaActual: null, totalCuotas: null, posibleDuplicado: false, advertencias: [] }],
  } as AnalisisImportacion;

  const crear = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ImportacionService, useValue: importacion },
        { provide: MessageService, useValue: mensajes },
      ],
    });
    return TestBed.inject(ImportacionEnCursoService);
  };

  beforeEach(() => {
    localStorage.removeItem(ImportacionEnCursoService.CLAVE);
    importacion = jasmine.createSpyObj('ImportacionService', ['iniciarAnalisis', 'esperarResultado', 'cancelar']);
    importacion.cancelar.and.returnValue(of(void 0));
    mensajes = jasmine.createSpyObj('MessageService', ['add']);
  });

  afterEach(() => localStorage.removeItem(ImportacionEnCursoService.CLAVE));

  it('avisa con un toast cuando el análisis termina fuera de la página', () => {
    const resultado = new Subject<AnalisisImportacion>();
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(resultado);
    const servicio = crear();

    servicio.iniciar(new File(['%PDF'], 'visa.pdf'));
    resultado.next(analisis);

    expect(servicio.paso()).toBe('REVISAR');
    expect(mensajes.add).toHaveBeenCalledWith(jasmine.objectContaining({ summary: 'Análisis listo' }));
  });

  it('retoma un análisis en curso después de recargar la página', () => {
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(NEVER);
    crear().iniciar(new File(['%PDF'], 'visa.pdf'));

    importacion.esperarResultado.calls.reset();
    importacion.esperarResultado.and.returnValue(of(analisis));
    const recargado = crear();

    expect(importacion.esperarResultado).toHaveBeenCalledWith('job');
    expect(recargado.paso()).toBe('REVISAR');
    expect(recargado.nombreArchivo()).toBe('visa.pdf');
  });

  it('si el análisis ya no existe vuelve al inicio con el error', () => {
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(throwError(() => new Error('El análisis no existe o venció')));
    const servicio = crear();
    servicio.paginaAbierta = true;

    servicio.iniciar(new File(['%PDF'], 'visa.pdf'));

    expect(servicio.paso()).toBe('SUBIR');
    expect(servicio.error).toBe('El análisis no existe o venció');
    expect(mensajes.add).not.toHaveBeenCalled();
    expect(localStorage.getItem(ImportacionEnCursoService.CLAVE)).toBeNull();
  });

  it('cancelar descarta el estado guardado y no reaparece al recargar', () => {
    importacion.iniciarAnalisis.and.returnValue(of('job'));
    importacion.esperarResultado.and.returnValue(NEVER);
    const servicio = crear();
    servicio.iniciar(new File(['%PDF'], 'visa.pdf'));

    servicio.cancelar();

    expect(importacion.cancelar).toHaveBeenCalledWith('job');
    expect(crear().paso()).toBe('SUBIR');
  });
});
