// ─────────────────────────────────────────────────────────────
//  app.js — composición de Express (Vista = API REST del MVC)
//  Recibe sus dependencias por parámetro para poder probarla con Jest.
// ─────────────────────────────────────────────────────────────
import express from "express";
import cors from "cors";
import fs from "node:fs";
import swaggerUi from "swagger-ui-express";
import { crearControladores } from "./controladores/controladores.js";
import { crearRutas } from "./rutas/api.routes.js";
import { AgroSensorError } from "./modelo/excepciones/index.js";

const openapi = JSON.parse(fs.readFileSync(new URL("./docs/openapi.json", import.meta.url), "utf8"));

export function crearApp(dependencias) {
  const app = express();

  // MIDDLEWARE de entrada
  app.use(cors({ origin: "*" }));
  app.use(express.json({ limit: "100kb" }));
  app.use((req, res, next) => {
    if (process.env.NODE_ENV !== "test") console.log(`➡️  [HTTP] ${req.method} ${req.originalUrl}`);
    next();
  });

  app.get("/", (req, res) => res.json({ servicio: "AgroSensor-POO", documentacion: "/api-docs", salud: "/api/salud" }));
  app.get("/openapi.json", (req, res) => res.json(openapi));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: "AgroSensor-POO API" }));
  app.use("/api", crearRutas(crearControladores(dependencias)));

  // 404 — ruta no registrada
  app.use((req, res) => {
    res.status(404).json({ success: false, message: `Ruta no encontrada: ${req.method} ${req.path}` });
  });

  // Middleware global de errores: traduce la jerarquía de excepciones a HTTP
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof AgroSensorError) {
      return res.status(err.httpStatus).json({ success: false, ...err.aJSON() });
    }
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ success: false, error: "EventoMalFormado", mensaje: "El cuerpo no es JSON válido" });
    }
    console.error("[APP] Error no controlado:", err);
    res.status(500).json({ success: false, message: "Error interno del servidor." });
  });

  return app;
}
