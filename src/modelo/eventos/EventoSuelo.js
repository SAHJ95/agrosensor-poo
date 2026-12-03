// Nivel 2 de la jerarquía: eventos medidos en el suelo / sustrato (abstracta)
import { EventoSensor } from "./EventoSensor.js";

export class EventoSuelo extends EventoSensor {
  #profundidadCm;

  constructor(datos) {
    super(datos);
    if (new.target === EventoSuelo) {
      throw new TypeError("EventoSuelo es abstracta");
    }
    this.#profundidadCm = Number(datos?.profundidadCm ?? 15);
  }
  get categoria() { return "SUELO"; }
  get profundidadCm() { return this.#profundidadCm; }

  describir() {
    return `${super.describir()} a ${this.profundidadCm} cm`;
  }
}

export class EventoHumedadSuelo extends EventoSuelo {
  get tipo() { return "humedad_suelo"; }
  get unidad() { return "%"; }
  get rangoFisico() { return [0, 100]; }
}

export class EventoPH extends EventoSuelo {
  get tipo() { return "ph"; }
  get unidad() { return "pH"; }
  get rangoFisico() { return [0, 14]; }
}

export class EventoConductividad extends EventoSuelo {
  get tipo() { return "conductividad"; }
  get unidad() { return "µS/cm"; }
  get rangoFisico() { return [0, 20000]; }
}
