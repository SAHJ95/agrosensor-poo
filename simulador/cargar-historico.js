// ─────────────────────────────────────────────────────────────
//  Carga de datos históricos (para probar las agregaciones 1h / 1d / 1w)
//  Envía lecturas horarias de los últimos N días por la API REST
//  (POST /api/eventos), es decir, por el mismo flujo de procesamiento.
//  Uso: node simulador/cargar-historico.js --dias=3 --api=http://localhost:3000
// ─────────────────────────────────────────────────────────────
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const API = args.api ?? "http://localhost:3000";
const DIAS = Number(args.dias ?? 3);

// [cultivo, sensor, tipo, base, amplitud diaria, ruido, pico]
const SENSORES = [
  ["cacao", "CAC-TEMP-01", "temperatura", 25, 5, 0.8, 36.4],
  ["cacao", "CAC-HUM-01", "humedad", 80, -8, 2, 96],
  ["cacao", "CAC-SUELO-01", "humedad_suelo", 70, -4, 2, 43],
  ["cacao", "CAC-PH-01", "ph", 6.2, 0, 0.1, 7.2],
  ["hortalizas", "HOR-TEMP-01", "temperatura", 21, 5, 0.8, 31],
  ["hortalizas", "HOR-LUZ-01", "luminosidad", 20000, 30000, 2000, 83000],
  ["hortalizas", "HOR-CO2-01", "co2", 750, -150, 40, 1650],
  ["hortalizas", "HOR-CE-01", "conductividad", 1800, 0, 100, 3600],
  ["vivero", "VIV-HUM-01", "humedad", 86, -6, 2, 72],
  ["vivero", "VIV-SUELO-01", "humedad_suelo", 75, -4, 2, 47],
];

const ahora = new Date();
ahora.setMinutes(0, 0, 0);
let enviados = 0;
let alertas = 0;

for (let h = DIAS * 24; h >= 1; h--) {
  const fecha = new Date(ahora.getTime() - h * 3600_000);
  const horaLocal = (fecha.getUTCHours() - 5 + 24) % 24; // Colombia UTC-5
  const ciclo = Math.max(0, Math.sin(((horaLocal - 6) / 12) * Math.PI)); // 0 de noche, 1 al mediodía
  for (const [cultivo, sensor, tipo, base, amp, ruido, pico] of SENSORES) {
    const esPico = Math.random() < 0.04;
    let valor = esPico ? pico : base + amp * ciclo + (Math.random() - 0.5) * 2 * ruido;
    valor = tipo === "ph" ? Math.round(valor * 100) / 100 : Math.round(valor * 10) / 10;
    const r = await fetch(`${API}/api/eventos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sensor, cultivo, tipo, valor, fecha: fecha.toISOString() }),
    });
    const cuerpo = await r.json();
    enviados++;
    if (cuerpo.veredicto?.estado === "ALERTA") alertas++;
  }
  if (h % 24 === 0) console.log(`  ${fecha.toISOString().slice(0, 10)} cargado`);
}
console.log(`✔ Histórico cargado: ${enviados} eventos de ${DIAS} días (${alertas} alertas)`);
