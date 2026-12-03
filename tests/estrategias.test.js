import { describe, test, expect } from "@jest/globals";
import { EstrategiaValidacion, EstrategiaCacao, EstrategiaHortalizas, EstrategiaVivero } from "../src/modelo/estrategias/estrategias.js";
import { GestorEstrategias } from "../src/modelo/estrategias/GestorEstrategias.js";
import { EventoHumedadSuelo } from "../src/modelo/eventos/EventoSuelo.js";
import { EventoTemperatura } from "../src/modelo/eventos/EventoAmbiental.js";

const suelo = (valor, cultivo = "cacao") => new EventoHumedadSuelo({ sensorCodigo: "S-01", cultivo, valor });

describe("Patrón Strategy por cultivo", () => {
  test("la interfaz EstrategiaValidacion no se instancia", () => {
    expect(() => new EstrategiaValidacion()).toThrow(TypeError);
  });

  test("el mismo evento produce veredictos distintos según la estrategia", () => {
    const evento = suelo(55); // humedad del suelo 55 %
    expect(evento.evaluarCon(new EstrategiaCacao()).estado).toBe("ALERTA"); // óptimo 60–80
    expect(evento.evaluarCon(new EstrategiaHortalizas()).estado).toBe("NORMAL"); // óptimo 50–70
    expect(evento.evaluarCon(new EstrategiaVivero()).nivel).toBe("ADVERTENCIA"); // óptimo 65–85, crítico <50
  });

  test("clasifica ADVERTENCIA vs CRITICA según los umbrales críticos", () => {
    const cacao = new EstrategiaCacao();
    expect(cacao.evaluar(new EventoTemperatura({ sensorCodigo: "T", cultivo: "cacao", valor: 33 })).nivel).toBe("ADVERTENCIA");
    expect(cacao.evaluar(new EventoTemperatura({ sensorCodigo: "T", cultivo: "cacao", valor: 36.5 })).nivel).toBe("CRITICA");
  });

  test("sustitución de Liskov: toda estrategia responde el mismo contrato", () => {
    for (const e of [new EstrategiaCacao(), new EstrategiaHortalizas(), new EstrategiaVivero()]) {
      const r = e.evaluar(suelo(10));
      expect(r).toHaveProperty("estado", "ALERTA");
      expect(r).toHaveProperty("nivel", "CRITICA");
      expect(typeof r.mensaje).toBe("string");
    }
  });

  test("las subclases pueden especializar la acción recomendada", () => {
    expect(new EstrategiaVivero().evaluar(suelo(55, "vivero")).mensaje).toContain("microaspersión");
    expect(new EstrategiaHortalizas().evaluar(suelo(30, "hortalizas")).mensaje).toContain("riego por goteo");
  });

  test("cambio de estrategia en caliente sin tocar el evento ni el procesador", () => {
    const gestor = new GestorEstrategias();
    const evento = suelo(55);
    expect(gestor.obtener("cacao").nombre).toBe("cacao");
    expect(evento.evaluarCon(gestor.obtener("cacao")).estado).toBe("ALERTA");

    const cambio = gestor.cambiarEstrategia("cacao", "hortalizas");
    expect(cambio).toEqual({ cultivo: "cacao", anterior: "cacao", nueva: "hortalizas" });
    expect(evento.evaluarCon(gestor.obtener("cacao")).estado).toBe("NORMAL");
    expect(gestor.historial).toHaveLength(1);
  });

  test("rechaza estrategias inexistentes", () => {
    expect(() => new GestorEstrategias().cambiarEstrategia("cacao", "banano")).toThrow(RangeError);
  });
});
