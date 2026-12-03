import dotenv from "dotenv";
dotenv.config({ quiet: true });

const env = process.env;

export const config = {
  puerto: Number(env.PORT ?? 3000),
  entorno: env.NODE_ENV ?? "development",
  db: {
    host: env.DB_HOST ?? "localhost",
    port: Number(env.DB_PORT ?? 3306),
    user: env.DB_USER ?? "root",
    password: env.DB_PASSWORD ?? "",
    database: env.DB_NAME ?? "agrosensor",
  },
  mqtt: {
    brokerEmbebido: (env.BROKER_EMBEBIDO ?? "true") === "true",
    puertoBroker: Number(env.MQTT_PUERTO_BROKER ?? 1883),
    url: env.MQTT_URL ?? "mqtt://localhost:1883",
    topic: env.MQTT_TOPIC ?? "agrosensor/+/+/+",
  },
  notificaciones: {
    webhookUrl: env.WEBHOOK_URL ?? "",
    correoDestino: env.CORREO_DESTINO ?? "agronomo@cooperativa.co",
  },
  reintentos: {
    intentos: Number(env.REINTENTOS_MAX ?? 5),
    baseMs: Number(env.REINTENTO_BASE_MS ?? 200),
  },
};
