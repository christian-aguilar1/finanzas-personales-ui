import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../environments/environment';
import { AnalisisImportacion } from '../models/importacion.model';
import { ImportacionService } from './importacion.service';

describe('ImportacionService', () => {
  let service: ImportacionService;
  let httpMock: HttpTestingController;
  const url = `${environment.apiUrl}/importaciones`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ImportacionService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ImportacionService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('sube el archivo como multipart en el campo archivo', () => {
    let jobId = '';
    const archivo = new File(['%PDF'], 'cartola.pdf', { type: 'application/pdf' });
    service.iniciarAnalisis(archivo).subscribe((id) => (jobId = id));

    const req = httpMock.expectOne(`${url}/analisis`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body instanceof FormData).toBeTrue();
    expect(((req.request.body as FormData).get('archivo') as File).name).toBe('cartola.pdf');
    req.flush({ jobId: 'abc' });
    expect(jobId).toBe('abc');
  });

  it('consulta el estado hasta que el análisis termina', fakeAsync(() => {
    const resultado = { archivo: 'a.pdf', movimientos: [] } as unknown as AnalisisImportacion;
    const recibidos: AnalisisImportacion[] = [];
    service.esperarResultado('abc').subscribe((r) => recibidos.push(r));
    tick(0);

    httpMock.expectOne(`${url}/analisis/abc`).flush({ jobId: 'abc', estado: 'PENDIENTE', resultado: null, error: null });
    tick(ImportacionService.INTERVALO_MS);
    httpMock.expectOne(`${url}/analisis/abc`).flush({ jobId: 'abc', estado: 'LISTO', resultado, error: null });

    expect(recibidos).toEqual([resultado]);
    tick(ImportacionService.INTERVALO_MS);
    httpMock.expectNone(`${url}/analisis/abc`);
  }));

  it('propaga el mensaje cuando el análisis falla', fakeAsync(() => {
    let error = '';
    service.esperarResultado('abc').subscribe({ error: (e: Error) => (error = e.message) });
    tick(0);
    httpMock
      .expectOne(`${url}/analisis/abc`)
      .flush({ jobId: 'abc', estado: 'ERROR', resultado: null, error: 'La IA no respondió' });
    expect(error).toBe('La IA no respondió');
  }));

  it('consulta los análisis disponibles de la semana', () => {
    let restantes = -1;
    service.obtenerCupo().subscribe((cupo) => (restantes = cupo.restantes));
    const req = httpMock.expectOne(`${url}/cupo`);
    expect(req.request.method).toBe('GET');
    req.flush({ limite: 5, usados: 1, restantes: 4, renuevaEl: '2026-12-07' });
    expect(restantes).toBe(4);
  });

  it('confirma la lista revisada en un solo request', () => {
    service.confirmar([]).subscribe();
    const req = httpMock.expectOne(`${url}/confirmar`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ transacciones: [] });
    req.flush({ creadas: 0, ids: [] });
  });
});
