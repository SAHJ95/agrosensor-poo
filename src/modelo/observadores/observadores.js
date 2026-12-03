// ─────────────────────────────────────────────────────────────
//  Patrón OBSERVER — notificación desacoplada de alertas
//
//  SujetoAlertas (Subject)  ──notifica──►  ObservadorAlerta (interfaz)
//                                            ├── ObservadorLog      (log estructurado JSON)
//                                            ├── ObservadorCorreo   (correo simulado)
//                                            └── ObservadorWebhook  (Slack/Discord o simulado)
//
//  El productor (ServicioProcesamiento) solo conoce al Sujeto, nunca a
//  los canales concretos. Un observador que falla no detiene a los demás.
// ─────────────────────────────────────────────────────────────
import fs from "node:fs";
import path from "node:path";
import { reintentar } from "../../utils/reintentos.js";

export class ObservadorAlerta {
  constructor() {
    if (new.target === ObservadorAlerta) {
      throw new TypeError("ObservadorAlerta es una interfaz");
    }
  }
  get canal() { throw new Error("Debe implementar 'canal'"); }
  // eslint-disable-next-line no-unused-vars
  async actualizar(alerta) { throw new Error("Debe implementar 'actualizar(alerta)'"); }
}

export class SujetoAlertas {
  #observadores = new Set();

  suscribir(observador) {
    if (!(observador instanceof ObservadorAlerta)) {
      throw new TypeError("Solo se pueden suscribir instancias de ObservadorAlerta");
    }
    this.#observadores.add(observador);
    return () => this.desuscribir(observador);
  }

  desuscribir(observador) {
    this.#observadores.delete(observador);
  }

  get canales() {
    return [...this.#observadores].map((o) => o.canal);
  }

  /** Notifica a TODOS los observadores en paralelo; devuelve el resultado por canal. */
  async notificar(alerta) {
    const lista = [...this.#observadores];
    const resultados = await Promise.allSettled(lista.map((o) => o.actualizar(alerta)));
    return resultados.map((r, i) => ({
      canal: lista[i].canal,
      ok: r.status === "fulfilled",
      error: r.status === "rejected" ? r.reason?.message : undefined,
    }));
  }
}

function asegurarCarpeta(archivo) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
}

export class ObservadorLog extends ObservadorAlerta {
  constructor({ archivo = "logs/alertas.log", consola = true } = {}) {
    super();
    this.archivo = archivo;
    this.consola = consola;
  }
  get canal() { return "log"; }
  async actualizar(alerta) {
    const linea = JSON.stringify({ nivel: alerta.nivel, canal: "log", ...alerta, fecha: new Date(alerta.fecha).toISOString() });
    asegurarCarpeta(this.archivo);
    await fs.promises.appendFile(this.archivo, linea + "\n", "utf8");
    if (this.consola) console.log(`🚨 [ALERTA ${alerta.nivel}] ${alerta.mensaje}`);
    return linea;
  }
}

export class ObservadorCorreo extends ObservadorAlerta {
  constructor({ destino = "agronomo@cooperativa.co", archivo = "logs/correos.log" } = {}) {
    super();
    this.destino = destino;
    this.archivo = archivo;
    this.enviados = 0;
  }
  get canal() { return "correo"; }
  async actualizar(alerta) {
    const correo = [
      "────────────────────────────────────────",
      `Para: ${this.destino}`,
      `Asunto: [AgroSensor] Alerta ${alerta.nivel} - ${alerta.tipo} en ${alerta.sensor}`,
      `Fecha: ${new Date(alerta.fecha).toISOString()}`,
      "",
      alerta.mensaje,
      "",
    ].join("\n");
    asegurarCarpeta(this.archivo);
    await fs.promises.appendFile(this.archivo, correo + "\n", "utf8");
    this.enviados++;
    return correo;
  }
}

export class ObservadorWebhook extends ObservadorAlerta {
  constructor({ url = "", archivo = "logs/webhook.log", fetchFn = globalThis.fetch, reintentos = 3 } = {}) {
    super();
    this.url = url;
    this.archivo = archivo;
    this.fetchFn = fetchFn;
    this.reintentos = reintentos;
  }
  get canal() { return "webhook"; }
  async actualizar(alerta) {
    // Formato compatible con Discord ("content") y Slack ("text")
    const cuerpo = { content: `🚨 ${alerta.mensaje}`, text: `🚨 ${alerta.mensaje}`, alerta };
    if (!this.url) {
      asegurarCarpeta(this.archivo);
      await fs.promises.appendFile(this.archivo, `SIMULADO POST ${JSON.stringify(cuerpo)}\n`, "utf8");
      return { simulado: true };
    }
    return reintentar(
      async () => {
        const r = await this.fetchFn(this.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(5000),
        });
        if (!r.ok) throw new Error(`Webhook respondió ${r.status}`);
        return { status: r.status };
      },
      { intentos: this.reintentos, baseMs: 300, etiqueta: "webhook" },
    );
  }
}
