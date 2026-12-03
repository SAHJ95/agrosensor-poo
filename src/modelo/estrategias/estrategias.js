// ─────────────────────────────────────────────────────────────
//  Patrón STRATEGY — reglas de validación por cultivo
//
//  EstrategiaValidacion (interfaz/abstracta)
//    ├── EstrategiaCacao
//    ├── EstrategiaHortalizas
//    └── EstrategiaVivero
//
//  Cada estrategia define umbrales {min, max, critMin, critMax} por
//  tipo de evento. Dentro de [min,max] → NORMAL; fuera pero dentro de
//  [critMin,critMax] → ADVERTENCIA; más allá → CRITICA.
//  Todas son sustituibles entre sí (principio de Liskov).
// ─────────────────────────────────────────────────────────────

export class EstrategiaValidacion {
  constructor() {
    if (new.target === EstrategiaValidacion) {
      throw new TypeError("EstrategiaValidacion es una interfaz; use una estrategia concreta");
    }
  }

  get nombre() { throw new Error("Debe implementar 'nombre'"); }
  /** @returns {Record<string,{min:number,max:number,critMin:number,critMax:number}>} */
  get umbrales() { throw new Error("Debe implementar 'umbrales'"); }

  /** Acción sugerida al operario; las subclases pueden especializarla. */
  accionRecomendada(tipo, direccion) {
    const acciones = {
      temperatura: { BAJO: "cerrar cortinas laterales", ALTO: "activar ventilación / nebulización" },
      humedad: { BAJO: "activar nebulizadores", ALTO: "ventilar el invernadero" },
      humedad_suelo: { BAJO: "activar riego por goteo", ALTO: "suspender riego y revisar drenaje" },
      ph: { BAJO: "aplicar enmienda calcárea", ALTO: "aplicar azufre / ácido en fertirriego" },
      luminosidad: { BAJO: "retirar polisombra", ALTO: "extender polisombra" },
      co2: { BAJO: "cerrar ventanas cenitales", ALTO: "ventilar de inmediato" },
      conductividad: { BAJO: "aumentar dosis de fertirriego", ALTO: "lavar sustrato con agua limpia" },
    };
    return acciones[tipo]?.[direccion] ?? "revisar el sensor";
  }

  /** Evalúa un EventoSensor y retorna el veredicto (no conoce la subclase concreta). */
  evaluar(evento) {
    const u = this.umbrales[evento.tipo];
    if (!u) {
      return { estado: "NORMAL", nivel: null, mensaje: `Sin reglas para ${evento.tipo} en ${this.nombre}` };
    }
    const v = evento.valor;
    if (v >= u.min && v <= u.max) {
      return { estado: "NORMAL", nivel: null, mensaje: `${evento.tipo} dentro del rango óptimo (${u.min}–${u.max} ${evento.unidad})` };
    }
    const direccion = v < u.min ? "BAJO" : "ALTO";
    const critico = v < u.critMin || v > u.critMax;
    const nivel = critico ? "CRITICA" : "ADVERTENCIA";
    const limite = direccion === "BAJO" ? u.min : u.max;
    return {
      estado: "ALERTA",
      nivel,
      direccion,
      mensaje:
        `${nivel} ${this.nombre}: ${evento.tipo} ${direccion.toLowerCase()} ` +
        `(${v} ${evento.unidad}; límite ${limite}) en ${evento.sensorCodigo}. ` +
        `Acción: ${this.accionRecomendada(evento.tipo, direccion)}`,
    };
  }
}

export class EstrategiaCacao extends EstrategiaValidacion {
  get nombre() { return "cacao"; }
  get umbrales() {
    return {
      temperatura: { min: 18, max: 32, critMin: 15, critMax: 35 },
      humedad: { min: 70, max: 90, critMin: 60, critMax: 95 },
      humedad_suelo: { min: 60, max: 80, critMin: 45, critMax: 90 },
      ph: { min: 5.5, max: 7.0, critMin: 5.0, critMax: 7.5 },
      luminosidad: { min: 10000, max: 40000, critMin: 5000, critMax: 60000 },
      co2: { min: 350, max: 1200, critMin: 300, critMax: 2000 },
      conductividad: { min: 200, max: 1500, critMin: 100, critMax: 2500 },
    };
  }
  accionRecomendada(tipo, direccion) {
    if (tipo === "humedad" && direccion === "ALTO") {
      return "ventilar y vigilar Monilia (Moniliophthora roreri)";
    }
    return super.accionRecomendada(tipo, direccion);
  }
}

export class EstrategiaHortalizas extends EstrategiaValidacion {
  get nombre() { return "hortalizas"; }
  get umbrales() {
    return {
      temperatura: { min: 15, max: 28, critMin: 10, critMax: 32 },
      humedad: { min: 60, max: 80, critMin: 50, critMax: 90 },
      humedad_suelo: { min: 50, max: 70, critMin: 35, critMax: 85 },
      ph: { min: 6.0, max: 7.0, critMin: 5.5, critMax: 7.5 },
      luminosidad: { min: 20000, max: 60000, critMin: 10000, critMax: 80000 },
      co2: { min: 400, max: 1500, critMin: 350, critMax: 2000 },
      conductividad: { min: 1000, max: 2500, critMin: 500, critMax: 3500 },
    };
  }
}

export class EstrategiaVivero extends EstrategiaValidacion {
  get nombre() { return "vivero"; }
  get umbrales() {
    return {
      temperatura: { min: 20, max: 30, critMin: 16, critMax: 34 },
      humedad: { min: 75, max: 95, critMin: 65, critMax: 98 },
      humedad_suelo: { min: 65, max: 85, critMin: 50, critMax: 95 },
      ph: { min: 5.5, max: 6.5, critMin: 5.0, critMax: 7.0 },
      luminosidad: { min: 5000, max: 25000, critMin: 2000, critMax: 40000 },
      co2: { min: 350, max: 1000, critMin: 300, critMax: 1800 },
      conductividad: { min: 300, max: 1200, critMin: 150, critMax: 2000 },
    };
  }
  accionRecomendada(tipo, direccion) {
    if (tipo === "humedad_suelo" && direccion === "BAJO") {
      return "riego por microaspersión en bandejas de germinación";
    }
    return super.accionRecomendada(tipo, direccion);
  }
}
