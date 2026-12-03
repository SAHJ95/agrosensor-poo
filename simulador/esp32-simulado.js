// ─────────────────────────────────────────────────────────────
//  Simulador de nodos ESP32 — publica lecturas por MQTT
//  Uso:  npm run simulador                 (lecturas normales con picos)
//        npm run simulador:fallas          (incluye eventos malformados)
//  Opciones: --intervalo=2000  --ciclos=0 (0 = infinito)  --url=mqtt://localhost:1883
//  Topic:  agrosensor/{cultivo}/{codigoSensor}/{tipo}
//  Payload {"valor": 27.4, "timestamp": "..."}
// ─────────────────────────────────────────────────────────────
import mqtt from "mqtt";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  }),
);
const URL = args.url ?? process.env.MQTT_URL ?? "mqtt://localhost:1883";
const INTERVALO = Number(args.intervalo ?? 2000);
const CICLOS = Number(args.ciclos ?? 0);
const MALFORMADOS = args.malformados === "true";
const PROB_PICO = Number(args.pico ?? 0.15);

// Nodos ESP32 virtuales: [cultivo, sensor, tipo, valorBase, ruido, valorPico]
const SENSORES = [
  ["cacao", "CAC-TEMP-01", "temperatura", 26, 1.2, 36.5],
  ["cacao", "CAC-HUM-01", "humedad", 80, 3, 96],
  ["cacao", "CAC-SUELO-01", "humedad_suelo", 70, 3, 42],
  ["cacao", "CAC-PH-01", "ph", 6.2, 0.15, 7.3],
  ["hortalizas", "HOR-TEMP-01", "temperatura", 22, 1.5, 30],
  ["hortalizas", "HOR-LUZ-01", "luminosidad", 38000, 4000, 85000],
  ["hortalizas", "HOR-CO2-01", "co2", 700, 80, 1700],
  ["hortalizas", "HOR-CE-01", "conductividad", 1800, 120, 3700],
  ["vivero", "VIV-HUM-01", "humedad", 86, 3, 70],
  ["vivero", "VIV-SUELO-01", "humedad_suelo", 75, 3, 48],
];

const redondear = (v, tipo) => (tipo === "ph" ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10);

const cliente = mqtt.connect(URL, { clientId: `esp32-sim-${process.pid}`, reconnectPeriod: 2000 });
let ciclo = 0;
let temporizador = null;
let terminado = false;

cliente.on("connect", () => {
  console.log(`📶 ESP32 simulados conectados a ${URL} · ${SENSORES.length} sensores · cada ${INTERVALO} ms`);
  const tick = () => {
    ciclo++;
    for (const [cultivo, sensor, tipo, base, ruido, pico] of SENSORES) {
      const esPico = Math.random() < PROB_PICO;
      const valor = redondear(esPico ? pico + (Math.random() - 0.5) * ruido : base + (Math.random() - 0.5) * 2 * ruido, tipo);
      const topic = `agrosensor/${cultivo}/${sensor}/${tipo}`;
      cliente.publish(topic, JSON.stringify({ valor, timestamp: new Date().toISOString() }), { qos: 1 });
      console.log(`  → ${topic.padEnd(42)} ${String(valor).padStart(8)}${esPico ? "  ⚡ pico" : ""}`);
    }
    if (MALFORMADOS) {
      cliente.publish("agrosensor/cacao/CAC-TEMP-01/temperatura", "{valor: veintisiete", { qos: 1 });
      cliente.publish("agrosensor/cacao/CAC-XX-01/radiacion_uv", JSON.stringify({ valor: 5 }), { qos: 1 });
      cliente.publish("agrosensor/cacao/CAC-HUM-01/humedad", JSON.stringify({ valor: 150 }), { qos: 1 });
      console.log("  ✖ publicados 3 eventos defectuosos (JSON roto, tipo desconocido, humedad 150 %)");
    }
    console.log(`— ciclo ${ciclo} publicado —`);
    if (CICLOS && ciclo >= CICLOS) {
      terminado = true;
      if (temporizador) clearInterval(temporizador);
      setTimeout(() => cliente.end(), 500);
    }
  };
  if (temporizador) return; // reconexión: el temporizador ya existe
  tick();
  if (!terminado) temporizador = setInterval(tick, INTERVALO);
});

cliente.on("error", (e) => console.error("Error MQTT del simulador:", e.message));
cliente.on("offline", () => console.warn("⚠️  Simulador sin conexión con el broker, reintentando..."));
