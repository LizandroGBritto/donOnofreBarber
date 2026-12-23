const cron = require("node-cron");
const WhatsappService = require("./whatsapp.service");
const Recordatorios = require("./recordatorios.service");

/**
 * Cada minuto: recordatorio por WhatsApp una hora antes del turno y los avisos
 * push que pidieron los clientes desde la landing. La lógica (qué turno toca,
 * cuándo, qué se descarta) vive en recordatorios.service.js, que tiene tests.
 *
 * Cada día a las 03:10 (Paraguay): extiende la agenda para que siempre haya
 * 3 meses de turnos por delante (agendaGenerator.extenderHorizonte).
 */
class CronService {
  init() {
    console.log("⏰ Iniciando servicio de Cron Jobs...");
    cron.schedule("* * * * *", async () => {
      await this.enviarRecordatorios();
    });
    cron.schedule(
      "10 3 * * *",
      async () => {
        await this.extenderAgenda();
      },
      { timezone: "America/Asuncion" }
    );
  }

  async extenderAgenda() {
    try {
      // Se carga acá para no sumar dependencias al require del cron.
      const AgendaGenerator = require("./agendaGenerator.service");
      const resultado = await AgendaGenerator.extenderHorizonte();
      if (resultado.turnosCreados) {
        console.log(
          `📅 Agenda extendida hasta ${resultado.hasta}: ${resultado.turnosCreados} turno(s)`
        );
      }
    } catch (error) {
      console.error("Error extendiendo la agenda:", error);
    }
  }

  async enviarRecordatorios() {
    try {
      const enviados = await Recordatorios.enviarRecordatoriosWhatsapp({
        enviar: (numero, mensaje) => WhatsappService.sendMessage(numero, mensaje),
      });
      if (enviados) console.log(`🔔 ${enviados} recordatorio(s) de WhatsApp`);
    } catch (error) {
      console.error("Error en cron de recordatorios de WhatsApp:", error);
    }

    try {
      // Se carga acá: webpush.config valida las claves VAPID al importarse.
      const { webpush } = require("../config/webpush.config");
      const enviados = await Recordatorios.enviarRecordatoriosPush({
        enviar: (suscripcion, payload) => webpush.sendNotification(suscripcion, payload),
      });
      if (enviados) console.log(`🔔 ${enviados} aviso(s) push de turno`);
    } catch (error) {
      console.error("Error en cron de avisos push:", error);
    }
  }
}

module.exports = new CronService();
