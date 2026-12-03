// ─────────────────────────────────────────────────────────────
//  EventoSensor — clase base ABSTRACTA de la jerarquía de eventos
//
//  EventoSensor (abstracta)
//   ├── EventoAmbiental (abstracta)
//   │     ├── EventoTemperatura   °C
//   │     ├── EventoHumedad       %HR
//   │     ├── EventoLuminosidad   lux
//   │     └── EventoCO2           ppm
//   └── EventoSuelo (abstracta)
//         ├── EventoHumedadSuelo  %
//         ├── EventoPH            pH
//         └── EventoConductividad µS/cm
//
//  Cada subclase concreta define su tipo, unidad y rango físico.
//  El procesador nunca pregunta "¿qué tipo eres?": invoca métodos
//  polimórficos (validar, describir, aDocumento, evaluarCon).
// ─────────────────────────────────────────────────────────────
import { EventoMalFormado, ValidacionRangoFallida } from "../excepciones/index.js";

export class EventoSensor {
  #sensorCodigo;
  #cultivo;
  #valor;
  #fecha;
  #origen;

  constructor({ sensorCodigo, cultivo, valor, fecha = new Date(), origen = "MQTT" } = {}) {
    if (new.target === EventoSensor) {
      throw new TypeError("EventoSensor es abstracta y no puede instanciarse directamente");
    }
    if (!sensorCodigo || typeof sensorCodigo !== "string") {
      throw new EventoMalFormado("El código del sensor es obligatorio", { sensorCodigo });
    }
    if (!cultivo || typeof cultivo !== "string") {
      throw new EventoMalFormado("El cultivo es obligatorio", { cultivo });
    }
    const numero = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
    if (typeof numero !== "number" || !Number.isFinite(numero)) {
      throw new EventoMalFormado("El valor del evento debe ser numérico", { valor });
    }
    const instante = fecha instanceof Date ? fecha : new Date(fecha);
    if (Number.isNaN(instante.getTime())) {
      throw new EventoMalFormado("La fecha del evento no es válida", { fecha });
    }
    this.#sensorCodigo = sensorCodigo;
    this.#cultivo = cultivo.toLowerCase();
    this.#valor = numero;
    this.#fecha = instante;
    this.#origen = origen;
  }

  // ── Encapsulamiento: solo lectura ─────────────────────────
  get sensorCodigo() { return this.#sensorCodigo; }
  get cultivo() { return this.#cultivo; }
  get valor() { return this.#valor; }
  get fecha() { return this.#fecha; }
  get origen() { return this.#origen; }

  // ── Contrato abstracto (lo implementan las subclases) ─────
  get tipo() { throw new Error(`${this.constructor.name} debe implementar 'tipo'`); }
  get unidad() { throw new Error(`${this.constructor.name} debe implementar 'unidad'`); }
  get categoria() { throw new Error(`${this.constructor.name} debe implementar 'categoria'`); }
  /** Rango físico que el sensor es capaz de medir [min, max]. */
  get rangoFisico() { throw new Error(`${this.constructor.name} debe implementar 'rangoFisico'`); }

  // ── Comportamiento común (Template Method) ────────────────
  /** Lanza ValidacionRangoFallida si la lectura es físicamente imposible. */
  validar() {
    const [min, max] = this.rangoFisico;
    if (this.valor < min || this.valor > max) {
      throw new ValidacionRangoFallida(
        `Lectura imposible para ${this.tipo}: ${this.valor} ${this.unidad} (rango físico ${min}–${max})`,
        { sensor: this.sensorCodigo, valor: this.valor, rango: [min, max] },
      );
    }
    return true;
  }

  /** Doble despacho: la estrategia del cultivo decide si hay alerta. */
  evaluarCon(estrategia) {
    return estrategia.evaluar(this);
  }

  describir() {
    return `[${this.categoria}] ${this.tipo} = ${this.valor} ${this.unidad} (${this.sensorCodigo}, ${this.cultivo})`;
  }

  /** Mapeo objeto → fila de la tabla `eventos`. */
  aDocumento(estado) {
    return {
      tipo: this.tipo,
      valor: this.valor,
      unidad: this.unidad,
      cultivo: this.cultivo,
      estado,
      origen: this.origen,
      fecha: this.fecha,
    };
  }

  /** Datos del sensor para registrarlo si aún no existe (upsert). */
  aSensor() {
    return { codigo: this.sensorCodigo, tipo: this.tipo, categoria: this.categoria, cultivo: this.cultivo };
  }

  toJSON() {
    return { sensor: this.sensorCodigo, ...this.aDocumento(undefined), categoria: this.categoria };
  }
}
