// ─────────────────────────────────────────────────────────────
//  Política de reintentos con BACKOFF EXPONENCIAL
//  espera(n) = min(baseMs · factor^(n-1), maxMs)
//  Con baseMs=200 y factor=2: 200, 400, 800, 1600 ms ...
// ─────────────────────────────────────────────────────────────
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export function calcularEspera(intento, { baseMs = 200, factor = 2, maxMs = 5000 } = {}) {
  return Math.min(baseMs * factor ** (intento - 1), maxMs);
}

/**
 * Ejecuta `operacion` y la reintenta si falla.
 * @param {() => Promise<any>} operacion
 * @param {object} opciones
 * @param {number} [opciones.intentos=5]       intentos totales
 * @param {number} [opciones.baseMs=200]
 * @param {number} [opciones.factor=2]
 * @param {number} [opciones.maxMs=5000]
 * @param {(e:Error)=>boolean} [opciones.esReintentable] decide si vale la pena reintentar
 * @param {(info)=>void} [opciones.alReintentar] callback de trazabilidad
 * @param {(ms:number)=>Promise} [opciones.dormir] inyectable para pruebas
 */
export async function reintentar(operacion, opciones = {}) {
  const {
    intentos = 5,
    baseMs = 200,
    factor = 2,
    maxMs = 5000,
    etiqueta = "operación",
    esReintentable = () => true,
    alReintentar = ({ intento, espera, error }) =>
      console.warn(`↻ [REINTENTO] ${etiqueta}: intento ${intento} falló (${error.message}); nuevo intento en ${espera} ms`),
    dormir = esperar,
  } = opciones;

  let ultimoError;
  for (let intento = 1; intento <= intentos; intento++) {
    try {
      return await operacion(intento);
    } catch (error) {
      ultimoError = error;
      if (intento === intentos || !esReintentable(error)) break;
      const espera = calcularEspera(intento, { baseMs, factor, maxMs });
      alReintentar({ intento, espera, error });
      await dormir(espera);
    }
  }
  throw ultimoError;
}
