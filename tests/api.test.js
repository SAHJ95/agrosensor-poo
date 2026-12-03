import { describe, test, expect, jest } from "@jest/globals";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { FabricaEventos } from "../src/modelo/eventos/FabricaEventos.js";
import { GestorEstrategias } from "../src/modelo/estrategias/GestorEstrategias.js";
import { ServicioProcesamiento } from "../src/servicios/ServicioProcesamiento.js";
import { ServicioConsulta } from "../src/servicios/ServicioConsulta.js";

process.env.NODE_ENV = "test";

function appDePrueba() {
  const repositorio = {
    ping: jest.fn(async () => [{ ok: 1 }]),
    guardarEvento: jest.fn(async () => ({ id: 10 })),
    guardarAlerta: jest.fn(async () => ({ id: 20 })),
    listarEventos: jest.fn(async () => [{ id: 10, tipo: "temperatura", valor: 25 }]),
    listarAlertas: jest.fn(async () => []),
    listarSensores: jest.fn(async () => []),
    buscarSensor: jest.fn(async (c) => (c === "CAC-TEMP-01" ? { codigo: c, tipo: "temperatura", cultivo: "cacao" } : null)),
    agregado: jest.fn(async () => [{ periodo: "2026-12-02 10:00", promedio: 26.1 }]),
  };
  const gestorEstrategias = new GestorEstrategias();
  const notificador = { canales: ["log"], notificar: jest.fn(async () => [{ canal: "log", ok: true }]) };
  const servicioProcesamiento = new ServicioProcesamiento({ gestorEstrategias, servicioNotificacion: notificador, repositorio });
  const app = crearApp({
    servicioConsulta: new ServicioConsulta(repositorio),
    servicioProcesamiento,
    servicioIngesta: null,
    gestorEstrategias,
    fabrica: new FabricaEventos(),
    repositorio,
  });
  return { app, repositorio, notificador };
}

describe("API REST", () => {
  test("GET /api/salud", async () => {
    const r = await request(appDePrueba().app).get("/api/salud");
    expect(r.status).toBe(200);
    expect(r.body.baseDatos).toBe("ok");
  });

  test("GET /api/eventos valida los parámetros (middleware)", async () => {
    const { app } = appDePrueba();
    expect((await request(app).get("/api/eventos?sensor=CAC-TEMP-01&limite=5")).status).toBe(200);
    const mal = await request(app).get("/api/eventos?desde=ayer&limite=9999");
    expect(mal.status).toBe(400);
    expect(mal.body.errores).toHaveLength(2);
  });

  test("POST /api/eventos procesa con la estrategia del cultivo y notifica", async () => {
    const { app, notificador } = appDePrueba();
    const r = await request(app).post("/api/eventos").send({ sensor: "CAC-TEMP-01", cultivo: "cacao", tipo: "temperatura", valor: 36.5 });
    expect(r.status).toBe(201);
    expect(r.body.veredicto.nivel).toBe("CRITICA");
    expect(notificador.notificar).toHaveBeenCalled();
  });

  test("POST /api/eventos con valor imposible → 422", async () => {
    const r = await request(appDePrueba().app).post("/api/eventos").send({ sensor: "CAC-HUM-01", cultivo: "cacao", tipo: "humedad", valor: 150 });
    expect(r.status).toBe(422);
    expect(r.body.error).toBe("ValidacionRangoFallida");
  });

  test("POST /api/eventos con JSON roto → 400", async () => {
    const r = await request(appDePrueba().app).post("/api/eventos").set("Content-Type", "application/json").send("{roto");
    expect(r.status).toBe(400);
  });

  test("GET /api/sensores/:codigo/agregado", async () => {
    const { app } = appDePrueba();
    expect((await request(app).get("/api/sensores/CAC-TEMP-01/agregado?ventana=1h")).status).toBe(200);
    expect((await request(app).get("/api/sensores/NO-EXISTE/agregado")).status).toBe(404);
    expect((await request(app).get("/api/sensores/CAC-TEMP-01/agregado?ventana=5m")).status).toBe(400);
  });

  test("PUT /api/cultivos/:cultivo/estrategia cambia la estrategia en caliente", async () => {
    const { app } = appDePrueba();
    const r = await request(app).put("/api/cultivos/cacao/estrategia").send({ estrategia: "vivero" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ anterior: "cacao", nueva: "vivero" });
    expect((await request(app).put("/api/cultivos/cacao/estrategia").send({ estrategia: "banano" })).status).toBe(400);
  });

  test("ruta inexistente → 404", async () => {
    expect((await request(appDePrueba().app).get("/api/nada")).status).toBe(404);
  });
});
