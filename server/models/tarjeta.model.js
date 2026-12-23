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
 *
 * `arrastre`: sellos ganados que no entraron (la promo de amigo con 4 sellos,
 * o una visita con la tarjeta ya completa). Pasan a la tarjeta siguiente
 * cuando se abre.
 *
 * Concurrencia: toda escritura incrementa `__v` y las que reescriben los
 * arreglos van condicionadas al `__v` que se leyó (ver tarjeta.service.js).
 */
const SelloSchema = new mongoose.Schema({
  // turno: la visita que lo dio (sello normal o promo de amigo). Los sellos
  // manuales no tienen turno.
  origen: {
    type: String,
    enum: ["turno", "promo_amigo", "manual"],
    default: "turno",
  },
  turno: { type: mongoose.Schema.Types.ObjectId, ref: "Agenda", default: null },
  barbero: { type: mongoose.Schema.Types.ObjectId, ref: "Barbero", default: null },
  fecha: { type: Date, required: true },
  otorgadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  nota: { type: String, default: "", maxlength: 120 },
});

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
    arrastre: { type: [SelloSchema], default: [] },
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

// Ya NO hay índice único sobre `sellos.turno` ("un_sello_por_turno"). Con
// sellos sin turno (manuales), el índice multikey indexa null por cada uno y
// la segunda tarjeta con un sello manual chocaba. Un turno sella una sola vez
// por el reclamo condicionado de `Agenda.selladoEn`. En una base vieja se saca
// con `node scripts/quitarIndiceSelloPorTurno.js` (sin índice nuevo sobre la
// misma clave: chocaría con el viejo hasta que se saque).

module.exports = mongoose.model("Tarjeta", TarjetaSchema);
