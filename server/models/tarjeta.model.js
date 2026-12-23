const mongoose = require("mongoose");

/**
 * Tarjeta de sellos de un cliente. Una tarjeta del local, sin importar el
 * barbero. El estado lo decide SOLO services/tarjeta.service.js, que además la
 * pone al día cada vez que se la lee (sellos vencidos, premio vencido, canje).
 *
 *   abierta  → junta sellos; cada sello vence a los 90 días.
 *   completa → 5 sellos vigentes: el próximo corte es gratis. Los sellos quedan
 *              fijos y el premio vence a los 90 días de `completadaEn`.
 *              `canjeTurno` es el turno reservado con el premio, mientras no pase.
 *   canjeada → el turno del premio ya pasó.
 *   vencida  → el premio venció sin canjearse.
 *
 * `activa` es true en abierta y completa: el índice único sobre `cliente` con
 * ese filtro garantiza una sola tarjeta en juego por cliente (sin depender de
 * `$in` en filtros parciales, que las versiones viejas de MongoDB no aceptan).
 */
const SelloSchema = new mongoose.Schema(
  {
    turno: { type: mongoose.Schema.Types.ObjectId, ref: "Agenda", required: true },
    barbero: { type: mongoose.Schema.Types.ObjectId, ref: "Barbero", default: null },
    fecha: { type: Date, required: true },
    otorgadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: false }
);

const TarjetaSchema = new mongoose.Schema(
  {
    cliente: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Cliente",
      required: true,
      index: true,
    },
    estado: {
      type: String,
      enum: ["abierta", "completa", "canjeada", "vencida"],
      default: "abierta",
    },
    activa: { type: Boolean, default: true },
    sellos: { type: [SelloSchema], default: [] },
    completadaEn: { type: Date, default: null },
    canjeTurno: { type: mongoose.Schema.Types.ObjectId, ref: "Agenda", default: null },
    canjeadaEn: { type: Date, default: null },
    vencidaEn: { type: Date, default: null },
  },
  { timestamps: true }
);

TarjetaSchema.index(
  { cliente: 1 },
  { unique: true, name: "una_tarjeta_activa", partialFilterExpression: { activa: true } }
);

// Un turno da un solo sello, en cualquier tarjeta. El filtro deja afuera las
// tarjetas sin sellos: sin él, todas las vacías chocarían entre sí.
TarjetaSchema.index(
  { "sellos.turno": 1 },
  {
    unique: true,
    name: "un_sello_por_turno",
    partialFilterExpression: { "sellos.turno": { $exists: true } },
  }
);

module.exports = mongoose.model("Tarjeta", TarjetaSchema);
