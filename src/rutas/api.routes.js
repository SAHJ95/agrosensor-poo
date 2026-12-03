import { Router } from "express";
import {
  validarConsultaEventos,
  validarConsultaAlertas,
  validarAgregado,
  validarIngesta,
  validarCambioEstrategia,
} from "../middleware/validaciones.js";

// Envuelve controladores async para delegar errores al middleware global (Express 4)
const manejar = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function crearRutas(c) {
  const router = Router();
  router.get("/salud", manejar(c.salud));
  router.get("/eventos", validarConsultaEventos, manejar(c.listarEventos));
  router.post("/eventos", validarIngesta, manejar(c.crearEvento));
  router.get("/alertas", validarConsultaAlertas, manejar(c.listarAlertas));
  router.get("/sensores", manejar(c.listarSensores));
  router.get("/sensores/:codigo/agregado", validarAgregado, manejar(c.agregado));
  router.get("/cultivos", manejar(c.listarCultivos));
  router.put("/cultivos/:cultivo/estrategia", validarCambioEstrategia, manejar(c.cambiarEstrategia));
  return router;
}
