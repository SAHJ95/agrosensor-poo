// ─────────────────────────────────────────────────────────────
//  ServicioProcesamiento — corazón del flujo
//  evento → validar() → Strategy del cultivo → persistir (con reintentos)
//         → si hay ALERTA: Observer notifica a todos los canales → persistir alerta
//  Si la BD no responde tras los reintentos, el evento NO se pierde:
//  queda en la cola de pendientes y se reprocesa cuando la BD vuelve.
// ─────────────────────────────────────────────────────────────
import { reintentar } from "../utils/reintentos.js";
import { PersistenciaFallida, ValidacionRangoFallida } from "../modelo/excepciones/index.js";

export class ServicioProcesamiento {
  #cola = [];

  constructor({ gestorEstrategias, servicioNotificacion, repositorio, opcionesReintento = {}, maxCola = 5000 }) {
    this.gestor = gestorEstrategias;
    this.notificador = servicioNotificacion;
    this.repo = repositorio;
    this.opcionesReintento = { intentos: 5, baseMs: 200, ...opcionesReintento };
    this.maxCola = maxCola;
    this.metricas = { procesados: 0, normales: 0, alertas: 0, criticas: 0, fueraDeRango: 0, fallosPersistencia: 0, reprocesados: 0 };
  }

  get pendientes() {
    return this.#cola.length;
  }

  async #persistir(fn, etiqueta) {
    return reintentar(fn, {
      ...this.opcionesReintento,
      etiqueta,
      esReintentable: (e) => e.esReintentable ?? true,
    });
  }

  async procesar(evento) {
    // 1. Validación física (polimórfica: cada subclase conoce su rango)
    try {
      evento.validar();
    } catch (e) {
      if (e instanceof ValidacionRangoFallida) this.metricas.fueraDeRango++;
      throw e;
    }

    // 2. Strategy: la regla depende del cultivo activo, no de un if por tipo
    const estrategia = this.gestor.obtener(evento.cultivo);
    const veredicto = evento.evaluarCon(estrategia);

    // 3. Persistencia con backoff exponencial
    let fila = null;
    let errorPersistencia = null;
    let pendiente = null;
    try {
      fila = await this.#persistir(() => this.repo.guardarEvento(evento, veredicto.estado), "persistir evento");
    } catch (e) {
      errorPersistencia = e;
      this.metricas.fallosPersistencia++;
      pendiente = this.#encolar(evento, veredicto);
    }

    // 4. Observer: notificar alertas (aunque la BD esté caída: la alerta es prioritaria)
    let alerta = null;
    let canales = [];
    if (veredicto.estado === "ALERTA") {
      this.metricas.alertas++;
      if (veredicto.nivel === "CRITICA") this.metricas.criticas++;
      alerta = {
        eventoId: fila?.id ?? null,
        sensor: evento.sensorCodigo,
        tipo: evento.tipo,
        nivel: veredicto.nivel,
        mensaje: veredicto.mensaje,
        estrategia: estrategia.nombre,
        valor: evento.valor,
        unidad: evento.unidad,
        fecha: evento.fecha,
        canales: this.notificador.canales,
      };
      canales = await this.notificador.notificar(alerta);
      if (pendiente) pendiente.alerta = alerta; // se guardará cuando la BD vuelva
      if (fila) {
        try {
          const guardada = await this.#persistir(() => this.repo.guardarAlerta(alerta), "persistir alerta");
          alerta.id = guardada.id;
        } catch {
          this.metricas.fallosPersistencia++;
        }
      }
    } else {
      this.metricas.normales++;
    }

    this.metricas.procesados++;
    if (errorPersistencia) {
      throw new PersistenciaFallida(
        `Evento de ${evento.sensorCodigo} encolado (${this.pendientes} pendientes): ${errorPersistencia.message}`,
        { pendientes: this.pendientes },
        errorPersistencia,
      );
    }
    return { id: fila.id, evento: evento.toJSON(), estrategia: estrategia.nombre, veredicto, alerta, canales };
  }

  #encolar(evento, veredicto) {
    if (this.#cola.length >= this.maxCola) {
      // Se descarta primero un evento NORMAL para conservar los críticos
      const idx = this.#cola.findIndex((p) => p.veredicto.estado === "NORMAL");
      this.#cola.splice(idx >= 0 ? idx : 0, 1);
    }
    const pendiente = { evento, veredicto, alerta: null };
    this.#cola.push(pendiente);
    return pendiente;
  }

  /** Reintenta persistir lo que quedó en cola (al reconectar la BD o el broker). */
  async reprocesarPendientes() {
    let ok = 0;
    while (this.#cola.length) {
      const { evento, veredicto, alerta } = this.#cola[0];
      try {
        const fila = await this.repo.guardarEvento(evento, veredicto.estado);
        if (alerta) await this.repo.guardarAlerta({ ...alerta, eventoId: fila.id });
        this.#cola.shift();
        ok++;
      } catch {
        break;
      }
    }
    this.metricas.reprocesados += ok;
    return { reprocesados: ok, pendientes: this.#cola.length };
  }
}
