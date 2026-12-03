// ─────────────────────────────────────────────────────────────
//  Controladores HTTP — solo traducen petición ⇄ respuesta.
//  La lógica vive en los servicios (separación de responsabilidades).
//  Los errores se delegan al middleware global mediante manejar() en las rutas.
// ─────────────────────────────────────────────────────────────
export function crearControladores({ servicioConsulta, servicioProcesamiento, servicioIngesta, gestorEstrategias, fabrica, repositorio }) {
  return {
    async salud(req, res) {
      let db = "ok";
      try {
        await repositorio.ping();
      } catch (e) {
        db = `caída: ${e.message}`;
      }
      res.json({
        success: true,
        servicio: "AgroSensor-POO",
        fecha: new Date().toISOString(),
        baseDatos: db,
        mqtt: servicioIngesta?.estado() ?? { conectado: false },
        procesamiento: { ...servicioProcesamiento.metricas, pendientesEnCola: servicioProcesamiento.pendientes },
      });
    },

    async listarEventos(req, res) {
      const data = await servicioConsulta.eventos(req.query);
      res.json({ success: true, total: data.length, data });
    },

    async crearEvento(req, res) {
      const { sensor, cultivo, tipo, valor, fecha } = req.body;
      const evento = fabrica.crear({ tipo, sensorCodigo: sensor, cultivo, valor, fecha, origen: "HTTP" });
      const resultado = await servicioProcesamiento.procesar(evento);
      res.status(201).json({ success: true, message: "Evento procesado", ...resultado });
    },

    async listarAlertas(req, res) {
      const data = await servicioConsulta.alertas(req.query);
      res.json({ success: true, total: data.length, data });
    },

    async listarSensores(req, res) {
      const data = await servicioConsulta.sensores();
      res.json({ success: true, total: data.length, data });
    },

    async agregado(req, res) {
      const { ventana = "1h", desde, hasta } = req.query;
      const data = await servicioConsulta.agregado(req.params.codigo, ventana, { desde, hasta });
      if (!data) {
        return res.status(404).json({ success: false, message: `No existe el sensor ${req.params.codigo}` });
      }
      res.json({ success: true, ...data });
    },

    listarCultivos(req, res) {
      res.json({ success: true, catalogo: gestorEstrategias.catalogo, asignaciones: gestorEstrategias.resumen(), historial: gestorEstrategias.historial });
    },

    cambiarEstrategia(req, res) {
      try {
        const cambio = gestorEstrategias.cambiarEstrategia(req.params.cultivo, req.body.estrategia);
        res.json({ success: true, message: `Estrategia de '${cambio.cultivo}' cambiada en caliente`, ...cambio });
      } catch (e) {
        if (e instanceof RangeError) return res.status(400).json({ success: false, message: e.message });
        throw e;
      }
    },
  };
}
