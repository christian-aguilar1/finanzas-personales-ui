import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError, timer } from 'rxjs';
import { filter, map, switchMap, take, timeout } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import {
  AnalisisImportacion,
  CupoImportacion,
  EstadoAnalisis,
  ResultadoConfirmacion,
} from '../models/importacion.model';
import { TransaccionRequest } from '../models/transaccion.model';

/** Importación de movimientos desde un archivo analizado con IA en el backend. */
@Injectable({ providedIn: 'root' })
export class ImportacionService {
  static readonly INTERVALO_MS = 2000;
  static readonly MAX_ESPERA_MS = 4 * 60 * 1000;

  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  iniciarAnalisis(archivo: File): Observable<string> {
    const datos = new FormData();
    datos.append('archivo', archivo, archivo.name);
    return this.http
      .post<{ jobId: string }>(`${this.apiUrl}/importaciones/analisis`, datos)
      .pipe(map((respuesta) => respuesta.jobId));
  }

  obtenerCupo(): Observable<CupoImportacion> {
    return this.http.get<CupoImportacion>(`${this.apiUrl}/importaciones/cupo`);
  }

  estado(jobId: string): Observable<EstadoAnalisis> {
    return this.http.get<EstadoAnalisis>(`${this.apiUrl}/importaciones/analisis/${jobId}`);
  }

  /** Consulta el estado hasta que el análisis termina; emite el resultado o falla con el mensaje. */
  esperarResultado(jobId: string): Observable<AnalisisImportacion> {
    return timer(0, ImportacionService.INTERVALO_MS).pipe(
      switchMap(() => this.estado(jobId)),
      filter((estado) => estado.estado !== 'PENDIENTE'),
      take(1),
      timeout(ImportacionService.MAX_ESPERA_MS),
      switchMap((estado) =>
        estado.estado === 'LISTO' && estado.resultado
          ? [estado.resultado]
          : throwError(() => new Error(estado.error || 'No se pudo analizar el archivo'))
      )
    );
  }

  cancelar(jobId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/importaciones/analisis/${jobId}`);
  }

  confirmar(transacciones: TransaccionRequest[]): Observable<ResultadoConfirmacion> {
    return this.http.post<ResultadoConfirmacion>(`${this.apiUrl}/importaciones/confirmar`, {
      transacciones,
    });
  }
}
