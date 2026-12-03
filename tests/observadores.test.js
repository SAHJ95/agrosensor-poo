import { describe, test, expect, jest } from "@jest/globals";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  SujetoAlertas,
  ObservadorAlerta,
  ObservadorLog,
  ObservadorCorreo,
  ObservadorWebhook,
} from "../src/modelo/observadores/observadores.js";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agro-"));
const alerta = { sensor: "CAC-TEMP-01", tipo: "temperatura", nivel: "CRITICA", mensaje: "CRITICA cacao: temperatura alto", fecha: new Date() };

class ObservadorEspia extends ObservadorAlerta {
  constructor(canal) {
    super();
    this._canal = canal;
    this.recibidas = [];
  }
  get canal() { return this._canal; }
  async actualizar(a) { this.recibidas.push(a); }
}

class ObservadorRoto extends ObservadorAlerta {
  get canal() { return "roto"; }
  async actualizar() { throw new Error("SMTP caído"); }
}

describe("Patrón Observer", () => {
  test("todos los observadores suscritos reciben la alerta", async () => {
    const sujeto = new SujetoAlertas();
    const a = new ObservadorEspia("a");
    const b = new ObservadorEspia("b");
    sujeto.suscribir(a);
    sujeto.suscribir(b);
    const r = await sujeto.notificar(alerta);
    expect(a.recibidas).toEqual([alerta]);
    expect(b.recibidas).toEqual([alerta]);
    expect(r.every((x) => x.ok)).toBe(true);
  });

  test("un observador que falla no impide notificar a los demás", async () => {
    const sujeto = new SujetoAlertas();
    const espia = new ObservadorEspia("log");
    sujeto.suscribir(new ObservadorRoto());
    sujeto.suscribir(espia);
    const r = await sujeto.notificar(alerta);
    expect(espia.recibidas).toHaveLength(1);
    expect(r.find((x) => x.canal === "roto")).toMatchObject({ ok: false, error: "SMTP caído" });
  });

  test("desuscribir deja de notificar", async () => {
    const sujeto = new SujetoAlertas();
    const espia = new ObservadorEspia("x");
    const cancelar = sujeto.suscribir(espia);
    cancelar();
    await sujeto.notificar(alerta);
    expect(espia.recibidas).toHaveLength(0);
  });

  test("solo acepta objetos que implementan ObservadorAlerta", () => {
    expect(() => new SujetoAlertas().suscribir({ actualizar() {} })).toThrow(TypeError);
  });

  test("ObservadorLog escribe un log estructurado JSON", async () => {
    const archivo = path.join(tmp, "alertas.log");
    await new ObservadorLog({ archivo, consola: false }).actualizar(alerta);
    const linea = JSON.parse(fs.readFileSync(archivo, "utf8").trim());
    expect(linea).toMatchObject({ canal: "log", nivel: "CRITICA", sensor: "CAC-TEMP-01" });
  });

  test("ObservadorCorreo genera el correo simulado", async () => {
    const archivo = path.join(tmp, "correos.log");
    const obs = new ObservadorCorreo({ destino: "agro@test.co", archivo });
    await obs.actualizar(alerta);
    expect(fs.readFileSync(archivo, "utf8")).toContain("Asunto: [AgroSensor] Alerta CRITICA");
    expect(obs.enviados).toBe(1);
  });

  test("ObservadorWebhook hace POST y reintenta si el servidor falla", async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 502 })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    const obs = new ObservadorWebhook({ url: "https://discord.example/webhook", fetchFn, reintentos: 3 });
    const silencio = jest.spyOn(console, "warn").mockImplementation(() => {});
    const r = await obs.actualizar(alerta);
    silencio.mockRestore();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(r).toEqual({ status: 204 });
    expect(JSON.parse(fetchFn.mock.calls[0][1].body).content).toContain("CRITICA");
  });
});
