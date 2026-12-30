export interface OpcionPeriodo {
  etiqueta: string;
  valor: string;
}

function crearOpcion(fecha: Date): OpcionPeriodo {
  const mes = new Intl.DateTimeFormat('es-ES', { month: 'long' }).format(fecha);

  return {
    etiqueta: `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${fecha.getFullYear()}`,
    valor: `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`,
  };
}

/**
 * Un año hacia atrás y uno hacia adelante: una compra de fines de diciembre se factura en enero
 * del año siguiente, y en enero todavía se consultan y registran movimientos de diciembre.
 */
export function crearOpcionesPeriodo(): OpcionPeriodo[] {
  const hoy = new Date();

  return Array.from({ length: 25 }, (_, indice) =>
    crearOpcion(new Date(hoy.getFullYear(), hoy.getMonth() - 12 + indice, 1)));
}

/** Un período ya elegido tiene que seguir siendo una opción aunque quede fuera del rango. */
export function asegurarOpcionPeriodo(opciones: OpcionPeriodo[], periodo: string): OpcionPeriodo[] {
  if (opciones.some(opcion => opcion.valor === periodo)) return opciones;

  const [anio, mes] = periodo.split('-').map(Number);
  return [...opciones, crearOpcion(new Date(anio, mes - 1, 1))]
    .sort((a, b) => a.valor.localeCompare(b.valor));
}
