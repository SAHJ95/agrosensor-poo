// ─────────────────────────────────────────────────────────────
//  Middleware de validación / sanitización (express-validator)
//  Primera capa de seguridad del backend: nada llega al controlador
//  si no cumple el tipo y formato esperado.
// ─────────────────────────────────────────────────────────────
import { query, param, body, validationResult } from "express-validator";

const TIPOS = ["temperatura", "humedad", "luminosidad", "co2", "humedad_suelo", "ph", "conductividad"];
const CODIGO = /^[A-Z0-9-]{3,40}$/;

export const resultadoValidacion = (req, res, next) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({ success: false, message: "Datos de entrada inválidos", errores: errores.array() });
  }
  next();
};

const rangoFechas = [
  query("desde").optional().isISO8601().withMessage("'desde' debe ser fecha ISO 8601 (AAAA-MM-DD o AAAA-MM-DDTHH:mm)"),
  query("hasta").optional().isISO8601().withMessage("'hasta' debe ser fecha ISO 8601"),
  query("limite").optional().isInt({ min: 1, max: 500 }).withMessage("'limite' debe ser un entero entre 1 y 500").toInt(),
];

export const validarConsultaEventos = [
  query("sensor").optional().trim().toUpperCase().matches(CODIGO).withMessage("Código de sensor inválido (ej: CAC-TEMP-01)"),
  query("tipo").optional().isIn(TIPOS).withMessage(`'tipo' debe ser uno de: ${TIPOS.join(", ")}`),
  query("cultivo").optional().trim().toLowerCase().isAlpha().withMessage("'cultivo' solo admite letras"),
  query("estado").optional().toUpperCase().isIn(["NORMAL", "ALERTA"]).withMessage("'estado' debe ser NORMAL o ALERTA"),
  ...rangoFechas,
  resultadoValidacion,
];

export const validarConsultaAlertas = [
  query("nivel").optional().toUpperCase().isIn(["ADVERTENCIA", "CRITICA"]).withMessage("'nivel' debe ser ADVERTENCIA o CRITICA"),
  query("sensor").optional().trim().toUpperCase().matches(CODIGO).withMessage("Código de sensor inválido"),
  ...rangoFechas,
  resultadoValidacion,
];

export const validarAgregado = [
  param("codigo").trim().toUpperCase().matches(CODIGO).withMessage("Código de sensor inválido"),
  query("ventana").optional().isIn(["1h", "1d", "1w"]).withMessage("'ventana' debe ser 1h, 1d o 1w"),
  ...rangoFechas,
  resultadoValidacion,
];

export const validarIngesta = [
  body("sensor").exists().withMessage("'sensor' es obligatorio").bail().isString().trim().toUpperCase().matches(CODIGO).withMessage("Código de sensor inválido"),
  body("cultivo").exists().withMessage("'cultivo' es obligatorio").bail().isString().trim().toLowerCase().isAlpha().withMessage("'cultivo' solo admite letras"),
  body("tipo").exists().withMessage("'tipo' es obligatorio").bail().isIn(TIPOS).withMessage(`'tipo' debe ser uno de: ${TIPOS.join(", ")}`),
  body("valor").exists().withMessage("'valor' es obligatorio").bail().isFloat().withMessage("'valor' debe ser numérico").toFloat(),
  body("fecha").optional().isISO8601().withMessage("'fecha' debe ser ISO 8601"),
  resultadoValidacion,
];

export const validarCambioEstrategia = [
  param("cultivo").trim().toLowerCase().isAlpha().withMessage("'cultivo' solo admite letras"),
  body("estrategia").exists().withMessage("'estrategia' es obligatoria").bail().isString().trim().toLowerCase(),
  resultadoValidacion,
];
