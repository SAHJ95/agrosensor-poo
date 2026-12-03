import { describe, test, expect, jest, beforeEach } from "@jest/globals";
import { reintentar, calcularEspera } from "../src/utils/reintentos.js";
import { ServicioProcesamiento } from "../src/servicios/ServicioProcesamiento.js";
import { ServicioIngestaMQTT } from "../src/servicios/ServicioIngestaMQTT.js";
import { GestorEstrategias } from "../src/modelo/estrategias/GestorEstrategias.js";
import { FabricaEventos } from "../src/modelo/eventos/FabricaEventos.js";
import { EventoTemperatura } from "../src/modelo/eventos/EventoAmbiental.js";
import { PersistenciaFallida, ValidacionRangoFallida, BrokerDesconectado } from "../src/modelo/excepciones/index.js";

const sinDormir = () => Promise.resolve();
const silencioso = { alReintentar: () => {}, dormir: sinDormir };

describe("Reintentos con backoff exponencial", () => {
  test("la espera crece exponencialmente y respeta el máximo", () => {
    expect([1, 2, 3, 4, 5].map((n) => calcularEspera(n, { baseMs: 200 }))).toEqual([200, 400, 800, 1600, 3200]);
    expect(calcularEspera(10, { baseMs: 200, maxMs: 5000 })).toBe(5000);
  });

  test("reintenta hasta tener éxito", async () => {
    const op = jest.fn().mockRejectedValueOnce(new Error("a")).mockRejectedValueOnce(new Error("b")).mockResolvedValue("ok");
    const esperas = [];
    const r = await reintentar(op, { intentos: 5, alReintentar: ({ espera }) => esperas.push(espera), dormir: sinDormir });
    expect(r).toBe("ok");
    expect(op).toHaveBeenCalledTimes(3);
    expect(esperas).toEqual([200, 400]);
  });

  test("lanza el último error al agotar los intentos", async () => {
    const op = jest.fn().mockRejectedValue(new PersistenciaFallida("BD caída"));
    await expect(reintentar(op, { intentos: 4, ...silencioso })).rejects.toThrow("BD caída");
    expect(op).toHaveBeenCalledTimes(4);
  });

  test("no reintenta errores no reintentables", async () => {
    const op = jest.fn().mockRejectedValue(new ValidacionRangoFallida("x"));
    await expect(reintentar(op, { esReintentable: (e) => e.esReintentable, ...silencioso })).rejects.toBeInstanceOf(ValidacionRangoFallida);
    expect(op).toHaveBeenCalledTimes(1);
  });

  test("BrokerDesconectado y PersistenciaFallida son reintentables", () => {
    expect(new BrokerDesconectado().esReintentable).toBe(true);
    expect(new PersistenciaFallida().esReintentable).toBe(true);
    expect(new BrokerDesconectado().httpStatus).toBe(503);
  });
});

function crearProcesador(repo) {
  const notificador = { canales: ["log", "correo", "webhook"], notificar: jest.fn().mockResolvedValue([{ canal: "log", ok: true }]) };
  const proc = new ServicioProcesamiento({
    gestorEstrategias: new GestorEstrategias(),
    servicioNotificacion: notificador,
    repositorio: repo,
    opcionesReintento: { intentos: 3, ...silencioso },
  });
  return { proc, notificador };
}

const temp = (valor) => new EventoTemperatura({ sensorCodigo: "CAC-TEMP-01", cultivo: "cacao", valor });

describe("ServicioProcesamiento (flujo completo con repositorio falso)", () => {
  let repo;
  beforeEach(() => {
    let id = 0;
    repo = {
      guardarEvento: jest.fn(async () => ({ id: ++id })),
      guardarAlerta: jest.fn(async () => ({ id: 99 })),
    };
  });

  test("evento normal: se persiste y no notifica", async () => {
    const { proc, notificador } = crearProcesador(repo);
    const r = await proc.procesar(temp(25));
    expect(r.veredicto.estado).toBe("NORMAL");
    expect(repo.guardarEvento).toHaveBeenCalledWith(expect.any(EventoTemperatura), "NORMAL");
    expect(notificador.notificar).not.toHaveBeenCalled();
  });

  test("evento crítico: se persiste, se notifica a los observadores y se guarda la alerta", async () => {
    const { proc, notificador } = crearProcesador(repo);
    const r = await proc.procesar(temp(36.5));
    expect(r.veredicto.nivel).toBe("CRITICA");
    expect(notificador.notificar).toHaveBeenCalledTimes(1);
    expect(repo.guardarAlerta).toHaveBeenCalledWith(expect.objectContaining({ eventoId: 1, nivel: "CRITICA", canales: ["log", "correo", "webhook"] }));
    expect(proc.metricas.criticas).toBe(1);
  });

  test("lectura físicamente imposible → ValidacionRangoFallida y no se persiste", async () => {
    const { proc } = crearProcesador(repo);
    await expect(proc.procesar(temp(120))).rejects.toBeInstanceOf(ValidacionRangoFallida);
    expect(repo.guardarEvento).not.toHaveBeenCalled();
  });

  test("BD caída: reintenta, encola el evento crítico, igual notifica y luego lo recupera", async () => {
    repo.guardarEvento.mockRejectedValue(new PersistenciaFallida("ECONNREFUSED 3306"));
    const { proc, notificador } = crearProcesador(repo);

    await expect(proc.procesar(temp(36.5))).rejects.toBeInstanceOf(PersistenciaFallida);
    expect(repo.guardarEvento).toHaveBeenCalledTimes(3); // 3 intentos
    expect(proc.pendientes).toBe(1); // no se perdió
    expect(notificador.notificar).toHaveBeenCalledTimes(1); // la alerta salió igual

    repo.guardarEvento.mockResolvedValue({ id: 7 }); // la BD vuelve
    expect(await proc.reprocesarPendientes()).toEqual({ reprocesados: 1, pendientes: 0 });
    expect(repo.guardarAlerta).toHaveBeenCalledWith(expect.objectContaining({ eventoId: 7, nivel: "CRITICA" }));
  });
});

describe("ServicioIngestaMQTT (con cliente MQTT simulado)", () => {
  const silenciar = () => {
    for (const m of ["log", "warn", "error"]) jest.spyOn(console, m).mockImplementation(() => {});
  };

  test("procesa mensajes válidos y cuenta los malformados sin caerse", async () => {
    silenciar();
    const procesamiento = { pendientes: 0, procesar: jest.fn(async (e) => ({ id: 1, estrategia: "cacao", veredicto: { estado: "NORMAL" } })) };
    const ingesta = new ServicioIngestaMQTT({ url: "mqtt://x", topic: "agrosensor/+/+/+", fabrica: new FabricaEventos(), procesamiento });
    await ingesta.manejarMensaje("agrosensor/cacao/CAC-TEMP-01/temperatura", Buffer.from('{"valor":25}'));
    await ingesta.manejarMensaje("agrosensor/cacao/CAC-TEMP-01/temperatura", Buffer.from("{roto"));
    await ingesta.manejarMensaje("agrosensor/cacao/X/plasma", Buffer.from('{"valor":1}'));
    expect(ingesta.metricas).toMatchObject({ recibidos: 3, procesados: 1, malformados: 2 });
    jest.restoreAllMocks();
  });

  test("ante la caída del broker registra BrokerDesconectado y aplica backoff a la reconexión", () => {
    silenciar();
    const manejadores = {};
    const clienteFalso = { options: { reconnectPeriod: 1000 }, on: (ev, fn) => (manejadores[ev] = fn), subscribe: jest.fn() };
    const ingesta = new ServicioIngestaMQTT({
      url: "mqtt://x",
      topic: "t",
      fabrica: new FabricaEventos(),
      procesamiento: { pendientes: 0 },
      mqttLib: { connect: () => clienteFalso },
    }).iniciar();

    manejadores.connect();
    expect(ingesta.conectado).toBe(true);
    expect(clienteFalso.subscribe).toHaveBeenCalledWith("t", { qos: 1 });

    manejadores.offline();
    expect(ingesta.conectado).toBe(false);
    expect(ingesta.ultimoError).toBeInstanceOf(BrokerDesconectado);

    const periodos = [1, 2, 3, 4].map(() => (manejadores.reconnect(), clienteFalso.options.reconnectPeriod));
    expect(periodos).toEqual([1000, 2000, 4000, 8000]);
    jest.restoreAllMocks();
  });
});
