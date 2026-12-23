const Programa = require("../services/programa.service");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const Movimiento = require("../models/movimientoTarjeta.model");
const AgendaModel = require("../models/agenda.model");
const { VIGENCIA_DIAS } = require("../services/tarjeta.service");
const ParaguayDateUtil = require("../utils/paraguayDate");

/**
 * Interruptores de la tarjeta de sellos y sus números. `GET /` es público (la
 * landing decide qué mostrar); cambiar y ver métricas es solo del admin.
 */
module.exports = {
  obtener: async (req, res) => {
    try {
      return res.status(200).json({ programa: await Programa.programa() });
    } catch (error) {
      console.error("Error leyendo el programa de la tarjeta:", error);
      return res.status(500).json({ message: "No se pudo leer la tarjeta de sellos" });
    }
  },

  actualizar: async (req, res) => {
    try {
      const programa = await Programa.actualizar(req.body || {}, req.user);
      return res.status(200).json({ programa });
    } catch (error) {
      console.error("Error actualizando el programa de la tarjeta:", error);
      return res.status(500).json({ message: "No se pudo guardar" });
    }
  },

  /**
   * Los números de la sección Sellos. Los cortes gratis se cuentan en los
   * turnos (la fuente de verdad del descuento): de la tarjeta, los que ya
   * pasaron sin liberarse; de "dos amigos", todos los aplicados. Las tarjetas
   * se ponen al día al leerlas, así que "completas sin canjear" y "vencidas"
   * se calculan por fecha y no por el estado guardado.
   */
  metricas: async (req, res) => {
    try {
      const ahora = ParaguayDateUtil.now();
      const inicioMes = ahora.clone().startOf("month").toDate();
      const limitePremio = ahora.clone().subtract(VIGENCIA_DIAS, "days").toDate();
      const hoy = ahora.clone().startOf("day").toDate();

      const corteGratis = {
        estado: { $ne: "disponible" },
        fecha: { $lte: hoy },
        $or: [{ "premio.tarjeta": { $ne: null } }, { "premio.origen": "dos_amigos" }],
      };

      const [
        cortes,
        cortesMes,
        completasVigentes,
        vencidasGuardadas,
        completasVencidas,
        sellosPorTipo,
        clientes,
        suspendidos,
      ] = await Promise.all([
        AgendaModel.aggregate([
          { $match: corteGratis },
          {
            $group: {
              _id: { $ifNull: ["$premio.origen", "tarjeta"] },
              cantidad: { $sum: 1 },
              descuento: { $sum: "$premio.descuento" },
            },
          },
        ]),
        AgendaModel.aggregate([
          { $match: { ...corteGratis, fecha: { $gte: inicioMes, $lte: hoy } } },
          { $group: { _id: { $ifNull: ["$premio.origen", "tarjeta"] }, cantidad: { $sum: 1 } } },
        ]),
        Tarjeta.countDocuments({
          activa: true,
          estado: "completa",
          $or: [{ completadaEn: { $gt: limitePremio } }, { canjeTurno: { $ne: null } }],
        }),
        Tarjeta.countDocuments({ estado: "vencida" }),
        Tarjeta.countDocuments({
          activa: true,
          estado: "completa",
          canjeTurno: null,
          completadaEn: { $lte: limitePremio },
        }),
        Movimiento.aggregate([
          {
            $match: {
              tipo: { $in: ["sello", "promo_amigo", "sello_manual", "sello_quitado", "promo_dos_amigos"] },
            },
          },
          {
            $group: {
              _id: "$tipo",
              veces: { $sum: 1 },
              sellos: { $sum: "$cantidad" },
              veces30: {
                $sum: { $cond: [{ $gte: ["$fecha", inicioMes] }, 1, 0] },
              },
            },
          },
        ]),
        Cliente.countDocuments(),
        Cliente.countDocuments({ tarjetaSuspendidaEn: { $ne: null } }),
      ]);

      const de = (lista, clave) => lista.find((x) => x._id === clave) || {};
      const mov = (tipo) => de(sellosPorTipo, tipo);

      return res.status(200).json({
        cortesGratis: {
          tarjeta: { total: de(cortes, "tarjeta").cantidad || 0, mes: de(cortesMes, "tarjeta").cantidad || 0 },
          dosAmigos: {
            total: de(cortes, "dos_amigos").cantidad || 0,
            mes: de(cortesMes, "dos_amigos").cantidad || 0,
          },
          descuentoTotal: cortes.reduce((t, c) => t + (c.descuento || 0), 0),
        },
        tarjetas: {
          completasSinCanjear: completasVigentes,
          premiosVencidos: vencidasGuardadas + completasVencidas,
        },
        sellos: {
          porVisita: mov("sello").sellos || 0,
          porPromoAmigo: mov("promo_amigo").sellos || 0,
          manuales: mov("sello_manual").sellos || 0,
          quitados: Math.abs(mov("sello_quitado").sellos || 0),
        },
        promos: {
          amigo: { total: mov("promo_amigo").veces || 0, mes: mov("promo_amigo").veces30 || 0 },
          dosAmigos: { total: mov("promo_dos_amigos").veces || 0, mes: mov("promo_dos_amigos").veces30 || 0 },
        },
        clientes: { conCuenta: clientes, suspendidos },
      });
    } catch (error) {
      console.error("Error calculando las métricas de la tarjeta:", error);
      return res.status(500).json({ message: "No se pudieron calcular los números" });
    }
  },
};
