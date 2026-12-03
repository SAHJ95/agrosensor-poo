// Nivel 2 de la jerarquía: eventos del aire del invernadero (abstracta)
import { EventoSensor } from "./EventoSensor.js";

export class EventoAmbiental extends EventoSensor {
  constructor(datos) {
    super(datos);
    if (new.target === EventoAmbiental) {
      throw new TypeError("EventoAmbiental es abstracta");
    }
  }
  get categoria() { return "AMBIENTAL"; }
}

export class EventoTemperatura extends EventoAmbiental {
  get tipo() { return "temperatura"; }
  get unidad() { return "°C"; }
  get rangoFisico() { return [-40, 80]; }
  describir() {
    return `${super.describir()} · sensación térmica del invernadero`;
  }
}

export class EventoHumedad extends EventoAmbiental {
  get tipo() { return "humedad"; }
  get unidad() { return "%HR"; }
  get rangoFisico() { return [0, 100]; }
}

export class EventoLuminosidad extends EventoAmbiental {
  get tipo() { return "luminosidad"; }
  get unidad() { return "lux"; }
  get rangoFisico() { return [0, 150000]; }
}

export class EventoCO2 extends EventoAmbiental {
  get tipo() { return "co2"; }
  get unidad() { return "ppm"; }
  get rangoFisico() { return [0, 10000]; }
}
