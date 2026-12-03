// ServicioNotificacion — arma el Sujeto con los observadores configurados
import { SujetoAlertas, ObservadorLog, ObservadorCorreo, ObservadorWebhook } from "../modelo/observadores/observadores.js";

export class ServicioNotificacion {
  constructor(sujeto = new SujetoAlertas()) {
    this.sujeto = sujeto;
    this.enviadas = 0;
  }

  static desdeConfig({ webhookUrl, correoDestino }) {
    const servicio = new ServicioNotificacion();
    servicio.sujeto.suscribir(new ObservadorLog());
    servicio.sujeto.suscribir(new ObservadorCorreo({ destino: correoDestino }));
    servicio.sujeto.suscribir(new ObservadorWebhook({ url: webhookUrl }));
    return servicio;
  }

  get canales() {
    return this.sujeto.canales;
  }

  async notificar(alerta) {
    this.enviadas++;
    return this.sujeto.notificar(alerta);
  }
}
