// ─────────────────────────────────────────────────────────────
//  Repositorio de persistencia (capa de acceso a datos con Prisma ORM)
//  Traduce objetos de dominio ⇄ filas MySQL. Los servicios dependen de
//  esta abstracción y no de Prisma directamente (Inversión de Dependencias),
//  lo que permite sustituirla por un repositorio falso en las pruebas Jest.
// ─────────────────────────────────────────────────────────────
import { PersistenciaFallida } from "../modelo/excepciones/index.js";

const FORMATOS_VENTANA = {
  "1h": "%Y-%m-%d %H:00",
  "1d": "%Y-%m-%d",
  "1w": "%x-S%v",
};

export class RepositorioPrisma {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async #ejecutar(operacion, descripcion) {
    try {
      return await operacion();
    } catch (e) {
      const detalle = /Message: `([^\n`]+)/.exec(e.message ?? "")?.[1] ?? (e.message ?? "").trim().split("\n").pop();
      throw new PersistenciaFallida(`Falló ${descripcion}: ${detalle}`, { operacion: descripcion, codigo: e.code }, e);
    }
  }

  async ping() {
    return this.#ejecutar(() => this.prisma.$queryRaw`SELECT 1 AS ok`, "ping a MySQL");
  }

  /** Persiste un EventoSensor (registrando el sensor si es nuevo). */
  async guardarEvento(evento, estado) {
    return this.#ejecutar(async () => {
      const sensor = await this.prisma.sensor.upsert({
        where: { codigo: evento.sensorCodigo },
        update: {},
        create: evento.aSensor(),
      });
      return this.prisma.evento.create({ data: { ...evento.aDocumento(estado), sensorId: sensor.id } });
    }, "guardar evento");
  }

  async guardarAlerta(alerta) {
    return this.#ejecutar(
      () =>
        this.prisma.alerta.create({
          data: {
            eventoId: alerta.eventoId,
            sensor: alerta.sensor,
            tipo: alerta.tipo,
            nivel: alerta.nivel,
            mensaje: alerta.mensaje.slice(0, 255),
            canales: alerta.canales.join(","),
            fecha: alerta.fecha,
          },
        }),
      "guardar alerta",
    );
  }

  async listarEventos({ sensor, tipo, cultivo, estado, desde, hasta, limite = 50 } = {}) {
    return this.#ejecutar(
      () =>
        this.prisma.evento.findMany({
          where: {
            ...(sensor && { sensor: { codigo: sensor } }),
            ...(tipo && { tipo }),
            ...(cultivo && { cultivo }),
            ...(estado && { estado }),
            ...((desde || hasta) && { fecha: { ...(desde && { gte: new Date(desde) }), ...(hasta && { lte: new Date(hasta) }) } }),
          },
          include: { sensor: { select: { codigo: true, ubicacion: true } } },
          orderBy: { fecha: "desc" },
          take: Number(limite),
        }),
      "consultar eventos",
    );
  }

  async listarAlertas({ nivel, sensor, desde, hasta, limite = 50 } = {}) {
    return this.#ejecutar(
      () =>
        this.prisma.alerta.findMany({
          where: {
            ...(nivel && { nivel }),
            ...(sensor && { sensor }),
            ...((desde || hasta) && { fecha: { ...(desde && { gte: new Date(desde) }), ...(hasta && { lte: new Date(hasta) }) } }),
          },
          orderBy: { fecha: "desc" },
          take: Number(limite),
        }),
      "consultar alertas",
    );
  }

  async listarSensores() {
    return this.#ejecutar(
      () =>
        this.prisma.sensor.findMany({
          orderBy: { codigo: "asc" },
          include: { _count: { select: { eventos: true } } },
        }),
      "consultar sensores",
    );
  }

  async buscarSensor(codigo) {
    return this.#ejecutar(() => this.prisma.sensor.findUnique({ where: { codigo } }), "buscar sensor");
  }

  /** Agregación temporal (promedio/mín/máx/cantidad) por hora, día o semana. */
  async agregado(codigo, ventana = "1h", { desde, hasta } = {}) {
    const formato = FORMATOS_VENTANA[ventana];
    if (!formato) throw new RangeError(`Ventana no soportada: ${ventana}`);
    const d = desde ? new Date(desde) : new Date("2000-01-01");
    const h = hasta ? new Date(hasta) : new Date("2100-01-01");
    // Prisma guarda en UTC; se desplaza a la hora local del servidor (Colombia: -300 min)
    const offsetMin = Math.trunc(-new Date().getTimezoneOffset());
    // El formato y el desfase NO vienen del usuario (lista blanca / número) → sin inyección SQL
    const sql = `
      SELECT DATE_FORMAT(DATE_ADD(e.fecha, INTERVAL ${offsetMin} MINUTE), '${formato}') AS periodo,
             ROUND(AVG(e.valor), 2) AS promedio,
             MIN(e.valor) AS minimo,
             MAX(e.valor) AS maximo,
             COUNT(*) AS cantidad,
             SUM(e.estado = 'ALERTA') AS alertas
        FROM eventos e
        JOIN sensores s ON s.id = e.sensor_id
       WHERE s.codigo = ? AND e.fecha BETWEEN ? AND ?
       GROUP BY periodo
       ORDER BY periodo`;
    const filas = await this.#ejecutar(() => this.prisma.$queryRawUnsafe(sql, codigo, d, h), "agregación temporal");
    return filas.map((f) => ({
      periodo: f.periodo,
      promedio: Number(f.promedio),
      minimo: Number(f.minimo),
      maximo: Number(f.maximo),
      cantidad: Number(f.cantidad),
      alertas: Number(f.alertas),
    }));
  }
}
