const mongoose = require("mongoose");

/**
 * Interruptores de la tarjeta de sellos. Un solo documento (`clave: "unico"`),
 * que se crea con todo activo la primera vez que se lee
 * (services/programa.service.js).
 *
 *   activo                 → con false no se dan sellos nuevos y la landing deja
 *                            de invitar a crear cuenta; los premios ganados se
 *                            respetan hasta que vencen.
 *   promociones.amigo      → "Trajo un amigo": la visita suma 2 sellos.
 *   promociones.dosAmigos  → "Vino con dos amigos": el corte de esa visita es gratis.
 */
const ProgramaTarjetaSchema = new mongoose.Schema(
  {
    clave: { type: String, default: "unico", unique: true },
    activo: { type: Boolean, default: true },
    promociones: {
      amigo: { type: Boolean, default: true },
      dosAmigos: { type: Boolean, default: true },
    },
    actualizadoPor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ProgramaTarjeta", ProgramaTarjetaSchema);
