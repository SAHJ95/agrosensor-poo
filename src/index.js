// ─────────────────────────────────────────────────────────────
//  index.js — punto de entrada (composition root)
//  Construye todos los objetos e inyecta sus dependencias.
// ─────────────────────────────────────────────────────────────
import net from "node:net";
import { Aedes } from "aedes";
import { config } from "./config/index.js";
import { crearPrisma } from "./config/prisma.js";
import { crearApp } from "./app.js";
import { FabricaEventos } from "./modelo/eventos/FabricaEventos.js";
import { GestorEstrategias } from "./modelo/estrategias/GestorEstrategias.js";
import { RepositorioPrisma } from "./repositorios/RepositorioPrisma.js";
import { ServicioNotificacion } from "./servicios/ServicioNotificacion.js";
import { ServicioProcesamiento } from "./servicios/ServicioProcesamiento.js";
import { ServicioIngestaMQTT } from "./servicios/ServicioIngestaMQTT.js";
import { ServicioConsulta } from "./servicios/ServicioConsulta.js";

async function iniciarBrokerEmbebido(puerto) {
  const broker = await Aedes.createBroker();
  const servidor = net.createServer(broker.handle);
  await new Promise((ok, falla) => servidor.once("error", falla).listen(puerto, ok));
  broker.on("client", (c) => console.log(`🔌 [BROKER] Cliente conectado: ${c.id}`));
  broker.on("clientDisconnect", (c) => console.log(`🔌 [BROKER] Cliente desconectado: ${c.id}`));
  console.log(`🛰️  [BROKER] Aedes MQTT escuchando en mqtt://0.0.0.0:${puerto}`);
  return { broker, servidor };
}

async function main() {
  console.log("🌱 AgroSensor-POO · iniciando...");

  const prisma = crearPrisma();
  const repositorio = new RepositorioPrisma(prisma);
  try {
    await repositorio.ping();
    console.log(`🗄️  [MySQL] Conectado a ${config.db.host}:${config.db.port}/${config.db.database}`);
  } catch (e) {
    console.error(`⚠️  [MySQL] Sin conexión (${e.message}). ¿Está encendido MySQL en XAMPP? Los eventos se encolarán.`);
  }

  if (config.mqtt.brokerEmbebido) await iniciarBrokerEmbebido(config.mqtt.puertoBroker);

  const fabrica = new FabricaEventos();
  const gestorEstrategias = new GestorEstrategias();
  const servicioNotificacion = ServicioNotificacion.desdeConfig(config.notificaciones);
  const servicioProcesamiento = new ServicioProcesamiento({
    gestorEstrategias,
    servicioNotificacion,
    repositorio,
    opcionesReintento: config.reintentos,
  });
  const servicioIngesta = new ServicioIngestaMQTT({
    url: config.mqtt.url,
    topic: config.mqtt.topic,
    fabrica,
    procesamiento: servicioProcesamiento,
  }).iniciar();
  const servicioConsulta = new ServicioConsulta(repositorio);

  // Recuperación automática: cada 10 s intenta guardar los eventos encolados
  setInterval(async () => {
    if (servicioProcesamiento.pendientes === 0) return;
    const r = await servicioProcesamiento.reprocesarPendientes();
    if (r.reprocesados > 0) console.log(`♻️  [COLA] ${r.reprocesados} eventos recuperados y guardados en MySQL (pendientes: ${r.pendientes})`);
  }, 10000).unref();

  const app = crearApp({ servicioConsulta, servicioProcesamiento, servicioIngesta, gestorEstrategias, fabrica, repositorio });
  app.listen(config.puerto, () => {
    console.log(`🚀 [HTTP] API REST en http://localhost:${config.puerto}  ·  Swagger: http://localhost:${config.puerto}/api-docs`);
  });

  const apagar = async () => {
    console.log("\n👋 Cerrando AgroSensor-POO...");
    await servicioIngesta.detener();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", apagar);
  process.on("SIGTERM", apagar);
}

main().catch((e) => {
  console.error("Fallo al iniciar:", e);
  process.exit(1);
});
