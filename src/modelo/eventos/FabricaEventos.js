// ─────────────────────────────────────────────────────────────
//  FabricaEventos (patrón Factory + registro)
//  Traduce topic MQTT + payload → instancia del EventoSensor concreto.
//  Topic esperado: agrosensor/{cultivo}/{codigoSensor}/{tipo}
//  Payload JSON:   {"valor": 27.4, "timestamp": "2026-12-02T10:00:00Z"}
//  Abierto/Cerrado: para un sensor nuevo basta con registrar(tipo, Clase).
// ─────────────────────────────────────────────────────────────
import { EventoTemperatura, EventoHumedad, EventoLuminosidad, EventoCO2 } from "./EventoAmbiental.js";
import { EventoHumedadSuelo, EventoPH, EventoConductividad } from "./EventoSuelo.js";
import { EventoMalFormado } from "../excepciones/index.js";

export class FabricaEventos {
  #registro = new Map();

  constructor() {
    this.registrar("temperatura", EventoTemperatura);
    this.registrar("humedad", EventoHumedad);
    this.registrar("luminosidad", EventoLuminosidad);
    this.registrar("co2", EventoCO2);
    this.registrar("humedad_suelo", EventoHumedadSuelo);
    this.registrar("ph", EventoPH);
    this.registrar("conductividad", EventoConductividad);
  }

  registrar(tipo, Clase) {
    this.#registro.set(tipo, Clase);
    return this;
  }

  get tiposSoportados() {
    return [...this.#registro.keys()];
  }

  /** Crea un evento a partir de datos ya separados (usado por la ingesta HTTP). */
  crear({ tipo, sensorCodigo, cultivo, valor, fecha, origen, profundidadCm }) {
    const Clase = this.#registro.get(String(tipo ?? "").toLowerCase());
    if (!Clase) {
      throw new EventoMalFormado(`Tipo de sensor no soportado: '${tipo}'`, { soportados: this.tiposSoportados });
    }
    return new Clase({ sensorCodigo, cultivo, valor, fecha, origen, profundidadCm });
  }

  /** Crea un evento a partir de un mensaje MQTT crudo. */
  desdeMqtt(topic, payload) {
    const partes = String(topic).split("/");
    if (partes.length !== 4 || partes[0] !== "agrosensor") {
      throw new EventoMalFormado(`Topic inválido: '${topic}'`, { esperado: "agrosensor/{cultivo}/{sensor}/{tipo}" });
    }
    const [, cultivo, sensorCodigo, tipo] = partes;
    let datos;
    try {
      datos = JSON.parse(Buffer.isBuffer(payload) ? payload.toString("utf8") : String(payload));
    } catch {
      throw new EventoMalFormado("El payload no es JSON válido", { topic, payload: String(payload).slice(0, 80) });
    }
    if (datos === null || typeof datos !== "object") {
      throw new EventoMalFormado("El payload debe ser un objeto JSON", { topic });
    }
    return this.crear({
      tipo,
      sensorCodigo,
      cultivo,
      valor: datos.valor,
      fecha: datos.timestamp ?? new Date(),
      origen: "MQTT",
      profundidadCm: datos.profundidadCm,
    });
  }
}
