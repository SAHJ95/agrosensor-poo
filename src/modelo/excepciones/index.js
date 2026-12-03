// ─────────────────────────────────────────────────────────────
//  Jerarquía de excepciones de dominio
//
//      Error
//        └── AgroSensorError (base, abstracta)
//              ├── EventoMalFormado        (400)  payload/topic inválido
//              ├── ValidacionRangoFallida  (422)  valor fuera del rango físico del sensor
//              ├── BrokerDesconectado      (503)  se perdió la conexión MQTT
//              └── PersistenciaFallida     (500)  la BD no respondió tras los reintentos
// ─────────────────────────────────────────────────────────────

export class AgroSensorError extends Error {
  constructor(mensaje, { codigo = "AGROSENSOR_ERROR", httpStatus = 500, detalles = null, causa = null } = {}) {
    super(mensaje);
    if (new.target === AgroSensorError) {
      throw new TypeError("AgroSensorError es abstracta: use una subclase concreta");
    }
    this.name = new.target.name;
    this.codigo = codigo;
    this.httpStatus = httpStatus;
    this.detalles = detalles;
    this.causa = causa;
    this.fecha = new Date();
  }

  /** Indica si la operación que la lanzó puede reintentarse. */
  get esReintentable() {
    return false;
  }

  aJSON() {
    return { error: this.name, codigo: this.codigo, mensaje: this.message, detalles: this.detalles };
  }
}

export class EventoMalFormado extends AgroSensorError {
  constructor(mensaje, detalles = null) {
    super(mensaje, { codigo: "EVENTO_MAL_FORMADO", httpStatus: 400, detalles });
  }
}

export class ValidacionRangoFallida extends AgroSensorError {
  constructor(mensaje, detalles = null) {
    super(mensaje, { codigo: "VALIDACION_RANGO_FALLIDA", httpStatus: 422, detalles });
  }
}

export class BrokerDesconectado extends AgroSensorError {
  constructor(mensaje = "Broker MQTT desconectado", detalles = null) {
    super(mensaje, { codigo: "BROKER_DESCONECTADO", httpStatus: 503, detalles });
  }
  get esReintentable() {
    return true;
  }
}

export class PersistenciaFallida extends AgroSensorError {
  constructor(mensaje = "No fue posible persistir en la base de datos", detalles = null, causa = null) {
    super(mensaje, { codigo: "PERSISTENCIA_FALLIDA", httpStatus: 500, detalles, causa });
  }
  get esReintentable() {
    return true;
  }
}
