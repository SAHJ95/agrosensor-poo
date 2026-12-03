// ServicioConsulta — casos de uso de lectura para la API REST
export class ServicioConsulta {
  constructor(repositorio) {
    this.repo = repositorio;
  }

  eventos(filtros) {
    return this.repo.listarEventos(filtros);
  }

  alertas(filtros) {
    return this.repo.listarAlertas(filtros);
  }

  sensores() {
    return this.repo.listarSensores();
  }

  /** Devuelve null si el sensor no existe (el controlador responde 404). */
  async agregado(codigo, ventana, rango) {
    const sensor = await this.repo.buscarSensor(codigo);
    if (!sensor) return null;
    const serie = await this.repo.agregado(codigo, ventana, rango);
    return { sensor: sensor.codigo, tipo: sensor.tipo, cultivo: sensor.cultivo, ventana, serie };
  }
}
