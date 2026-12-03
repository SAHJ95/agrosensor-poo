// ─────────────────────────────────────────────────────────────
//  ServicioIngestaMQTT — suscriptor del broker
//  · Se suscribe a agrosensor/+/+/+ con QoS 1 y sesión persistente
//    (clean:false) para que el broker guarde los mensajes mientras
//    el backend está desconectado.
//  · Reconexión con backoff exponencial (1s, 2s, 4s ... máx 30s).
//  · Cada mensaje pasa por la FabricaEventos y el ServicioProcesamiento.
// ─────────────────────────────────────────────────────────────
import mqtt from "mqtt";
import { BrokerDesconectado, EventoMalFormado, ValidacionRangoFallida, PersistenciaFallida } from "../modelo/excepciones/index.js";
import { calcularEspera } from "../utils/reintentos.js";

export class ServicioIngestaMQTT {
  constructor({ url, topic, fabrica, procesamiento, mqttLib = mqtt, clientId = "agrosensor-backend" }) {
    this.url = url;
    this.topic = topic;
    this.fabrica = fabrica;
    this.procesamiento = procesamiento;
    this.mqttLib = mqttLib;
    this.clientId = clientId;
    this.cliente = null;
    this.conectado = false;
    this.intentosReconexion = 0;
    this.metricas = { recibidos: 0, procesados: 0, malformados: 0, fueraDeRango: 0, errores: 0, desconexiones: 0 };
    this.ultimoError = null;
  }

  iniciar() {
    this.cliente = this.mqttLib.connect(this.url, {
      clientId: this.clientId,
      clean: false,
      reconnectPeriod: 1000,
      connectTimeout: 5000,
    });

    this.cliente.on("connect", () => {
      this.conectado = true;
      this.intentosReconexion = 0;
      this.cliente.options.reconnectPeriod = 1000;
      console.log(`📡 [MQTT] Conectado a ${this.url} · suscrito a '${this.topic}' (QoS 1)`);
      this.cliente.subscribe(this.topic, { qos: 1 });
      if (this.procesamiento.pendientes > 0) {
        this.procesamiento.reprocesarPendientes().then((r) => console.log("♻️  [MQTT] Pendientes reprocesados:", r));
      }
    });

    this.cliente.on("reconnect", () => {
      this.intentosReconexion++;
      const espera = calcularEspera(this.intentosReconexion, { baseMs: 1000, factor: 2, maxMs: 30000 });
      this.cliente.options.reconnectPeriod = espera; // backoff exponencial
      console.warn(`↻ [MQTT] Reintento de conexión #${this.intentosReconexion} (próximo en ${espera} ms)`);
    });

    const alCaer = () => {
      if (!this.conectado) return;
      this.conectado = false;
      this.metricas.desconexiones++;
      this.ultimoError = new BrokerDesconectado(`Se perdió la conexión con ${this.url}`);
      console.error(`⚠️  [MQTT] ${this.ultimoError.name}: ${this.ultimoError.message}`);
    };
    this.cliente.on("offline", alCaer);
    this.cliente.on("close", alCaer);
    this.cliente.on("error", (e) => {
      this.ultimoError = new BrokerDesconectado(e.message);
    });

    this.cliente.on("message", (topic, payload) => this.manejarMensaje(topic, payload));
    return this;
  }

  async manejarMensaje(topic, payload) {
    this.metricas.recibidos++;
    try {
      const evento = this.fabrica.desdeMqtt(topic, payload);
      const r = await this.procesamiento.procesar(evento);
      this.metricas.procesados++;
      const icono = r.veredicto.estado === "ALERTA" ? (r.veredicto.nivel === "CRITICA" ? "🔴" : "🟡") : "🟢";
      console.log(`${icono} [EVENTO #${r.id}] ${evento.describir()} → ${r.veredicto.estado} (estrategia ${r.estrategia})`);
      return r;
    } catch (e) {
      if (e instanceof EventoMalFormado) {
        this.metricas.malformados++;
        console.warn(`✖ [${e.name}] ${e.message} · topic=${topic}`);
      } else if (e instanceof ValidacionRangoFallida) {
        this.metricas.fueraDeRango++;
        console.warn(`✖ [${e.name}] ${e.message}`);
      } else if (e instanceof PersistenciaFallida) {
        this.metricas.errores++;
        console.error(`✖ [${e.name}] ${e.message}`);
      } else {
        this.metricas.errores++;
        console.error("✖ [ERROR NO CONTROLADO]", e);
      }
      return null;
    }
  }

  estado() {
    return { url: this.url, topic: this.topic, conectado: this.conectado, intentosReconexion: this.intentosReconexion, metricas: this.metricas };
  }

  async detener() {
    if (this.cliente) await this.cliente.endAsync();
  }
}
