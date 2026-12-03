// ─────────────────────────────────────────────────────────────
//  GestorEstrategias — CONTEXTO del patrón Strategy
//  Asocia cada cultivo con una estrategia y permite cambiarla
//  "en caliente" (sin reiniciar ni modificar el procesador).
// ─────────────────────────────────────────────────────────────
import { EstrategiaCacao, EstrategiaHortalizas, EstrategiaVivero, EstrategiaValidacion } from "./estrategias.js";

export class GestorEstrategias {
  #catalogo = new Map();
  #asignaciones = new Map();
  #historial = [];

  constructor() {
    for (const e of [new EstrategiaCacao(), new EstrategiaHortalizas(), new EstrategiaVivero()]) {
      this.#catalogo.set(e.nombre, e);
      this.#asignaciones.set(e.nombre, e);
    }
  }

  get catalogo() {
    return [...this.#catalogo.keys()];
  }

  get historial() {
    return [...this.#historial];
  }

  registrarEstrategia(estrategia) {
    if (!(estrategia instanceof EstrategiaValidacion)) {
      throw new TypeError("La estrategia debe extender EstrategiaValidacion");
    }
    this.#catalogo.set(estrategia.nombre, estrategia);
    return this;
  }

  /** Estrategia vigente para el cultivo (por defecto la homónima o 'hortalizas'). */
  obtener(cultivo) {
    return this.#asignaciones.get(cultivo) ?? this.#catalogo.get(cultivo) ?? this.#catalogo.get("hortalizas");
  }

  /** Intercambio en caliente: el cultivo pasa a usar otra estrategia. */
  cambiarEstrategia(cultivo, nombreEstrategia) {
    const nueva = this.#catalogo.get(nombreEstrategia);
    if (!nueva) {
      throw new RangeError(`Estrategia desconocida '${nombreEstrategia}'. Disponibles: ${this.catalogo.join(", ")}`);
    }
    const anterior = this.obtener(cultivo)?.nombre;
    this.#asignaciones.set(cultivo, nueva);
    this.#historial.push({ cultivo, anterior, nueva: nueva.nombre, fecha: new Date() });
    return { cultivo, anterior, nueva: nueva.nombre };
  }

  resumen() {
    return [...this.#asignaciones.entries()].map(([cultivo, e]) => ({ cultivo, estrategia: e.nombre, umbrales: e.umbrales }));
  }
}
