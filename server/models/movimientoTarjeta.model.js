const mongoose = require("mongoose");

/**
 * Historial de la tarjeta de un cliente: cada sello, promo o ajuste del panel,
 * con quién lo hizo. No decide nada (el estado lo decide tarjeta.service.js);
 * es el registro que ve el panel en el detalle del cliente y la base de las
 * métricas de promos.
 */
const TIPOS = [
  "sello",
  "promo_amigo",
  "promo_dos_amigos",
  "sello_manual",
  "sello_quitado",
  "suspendida",
  "reactivada",
  "asociar_cuenta",
];

const MovimientoTarjetaSchema = new mongoose.Schema(
  {
    cliente: { type: mongoose.Schema.Types.ObjectId, ref: "Cliente", required: true },
    tarjeta: { type: mongoose.Schema.Types.ObjectId, ref: "Tarjeta", default: null },
    turno: { type: mongoose.Schema.Types.ObjectId, ref: "Agenda", default: null },
    tipo: { type: String, enum: TIPOS, required: true },
    cantidad: { type: Number, default: 0 },
    // Descuento en Gs. del corte gratis por "dos amigos".
    descuento: { type: Number, default: 0 },
    usuario: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    nota: { type: String, default: "", maxlength: 120 },
    fecha: { type: Date, required: true },
  },
  { timestamps: false }
);

MovimientoTarjetaSchema.index({ cliente: 1, fecha: -1 });
MovimientoTarjetaSchema.index({ tipo: 1, fecha: -1 });

module.exports = mongoose.model("MovimientoTarjeta", MovimientoTarjetaSchema);
module.exports.TIPOS = TIPOS;
