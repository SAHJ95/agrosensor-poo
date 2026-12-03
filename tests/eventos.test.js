import { describe, test, expect } from "@jest/globals";
import { EventoSensor } from "../src/modelo/eventos/EventoSensor.js";
import { EventoAmbiental, EventoTemperatura, EventoHumedad, EventoCO2 } from "../src/modelo/eventos/EventoAmbiental.js";
import { EventoSuelo, EventoPH, EventoHumedadSuelo, EventoConductividad } from "../src/modelo/eventos/EventoSuelo.js";
import { FabricaEventos } from "../src/modelo/eventos/FabricaEventos.js";
import { EventoMalFormado, ValidacionRangoFallida, AgroSensorError } from "../src/modelo/excepciones/index.js";

const base = { sensorCodigo: "CAC-TEMP-01", cultivo: "cacao", valor: 25 };

describe("Jerarquía EventoSensor (herencia multinivel y abstracción)", () => {
  test("las clases abstractas no se pueden instanciar", () => {
    expect(() => new EventoSensor(base)).toThrow(TypeError);
    expect(() => new EventoAmbiental(base)).toThrow(TypeError);
    expect(() => new EventoSuelo(base)).toThrow(TypeError);
  });

  test("una subclase concreta hereda de los tres niveles", () => {
    const e = new EventoPH({ ...base, valor: 6.1 });
    expect(e).toBeInstanceOf(EventoPH);
    expect(e).toBeInstanceOf(EventoSuelo);
    expect(e).toBeInstanceOf(EventoSensor);
    expect(e.categoria).toBe("SUELO");
  });

  test("despacho polimórfico: mismo mensaje, respuesta distinta por subclase", () => {
    const eventos = [
      new EventoTemperatura(base),
      new EventoHumedad(base),
      new EventoCO2({ ...base, valor: 800 }),
      new EventoHumedadSuelo(base),
      new EventoConductividad({ ...base, valor: 900 }),
    ];
    expect(eventos.map((e) => e.unidad)).toEqual(["°C", "%HR", "ppm", "%", "µS/cm"]);
    expect(eventos.map((e) => e.tipo)).toEqual(["temperatura", "humedad", "co2", "humedad_suelo", "conductividad"]);
    expect(eventos[3].describir()).toContain("cm"); // EventoSuelo sobrescribe describir()
  });

  test("encapsulamiento: los atributos privados no se pueden modificar", () => {
    const e = new EventoTemperatura(base);
    expect(() => {
      "use strict";
      e.valor = 99;
    }).toThrow(TypeError);
    expect(e.valor).toBe(25);
  });

  test("validar() usa el rango físico propio de cada subclase", () => {
    expect(new EventoHumedad({ ...base, valor: 100 }).validar()).toBe(true);
    expect(() => new EventoHumedad({ ...base, valor: 150 }).validar()).toThrow(ValidacionRangoFallida);
    expect(() => new EventoPH({ ...base, valor: 15 }).validar()).toThrow(ValidacionRangoFallida);
  });

  test("aDocumento() mapea el objeto a la fila de la tabla eventos", () => {
    const doc = new EventoTemperatura(base).aDocumento("NORMAL");
    expect(doc).toMatchObject({ tipo: "temperatura", valor: 25, unidad: "°C", cultivo: "cacao", estado: "NORMAL" });
  });
});

describe("FabricaEventos", () => {
  const fabrica = new FabricaEventos();

  test("instancia la clase correcta a partir del topic MQTT", () => {
    const e = fabrica.desdeMqtt("agrosensor/hortalizas/HOR-CO2-01/co2", Buffer.from('{"valor": 950}'));
    expect(e).toBeInstanceOf(EventoCO2);
    expect(e.cultivo).toBe("hortalizas");
    expect(e.sensorCodigo).toBe("HOR-CO2-01");
  });

  test.each([
    ["JSON roto", "agrosensor/cacao/CAC-TEMP-01/temperatura", "{valor: 2"],
    ["topic incompleto", "agrosensor/cacao/temperatura", '{"valor": 2}'],
    ["tipo desconocido", "agrosensor/cacao/X-01/radiacion_uv", '{"valor": 2}'],
    ["valor no numérico", "agrosensor/cacao/CAC-TEMP-01/temperatura", '{"valor": "abc"}'],
    ["payload no objeto", "agrosensor/cacao/CAC-TEMP-01/temperatura", "42"],
  ])("rechaza evento malformado: %s", (_, topic, payload) => {
    expect(() => fabrica.desdeMqtt(topic, payload)).toThrow(EventoMalFormado);
  });

  test("EventoMalFormado pertenece a la jerarquía AgroSensorError con status 400", () => {
    try {
      fabrica.desdeMqtt("x/y", "{}");
    } catch (e) {
      expect(e).toBeInstanceOf(AgroSensorError);
      expect(e.httpStatus).toBe(400);
      expect(e.esReintentable).toBe(false);
    }
  });

  test("es extensible sin modificar su código (principio Abierto/Cerrado)", () => {
    class EventoRadiacionUV extends EventoAmbiental {
      get tipo() { return "uv"; }
      get unidad() { return "índice UV"; }
      get rangoFisico() { return [0, 20]; }
    }
    const f = new FabricaEventos().registrar("uv", EventoRadiacionUV);
    expect(f.desdeMqtt("agrosensor/cacao/UV-01/uv", '{"valor": 7}')).toBeInstanceOf(EventoRadiacionUV);
  });
});
