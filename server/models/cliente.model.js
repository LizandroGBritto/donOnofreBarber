const mongoose = require("mongoose");

/**
 * Cuenta de cliente de la landing (tarjeta de sellos). No es un usuario del
 * panel: vive en otra colección y tiene su propia sesión, así que ningún
 * chequeo de rol del panel la alcanza.
 *
 * Se entra con Google (`googleSub`) o con email y contraseña (`passwordHash`);
 * puede tener las dos. El email de una cuenta con contraseña no está
 * verificado (no mandamos emails): si después alguien prueba ese email con
 * Google, la cuenta pasa a ser suya y la contraseña se borra (ver
 * clientes.controller.js, `google`).
 */
const ClienteSchema = new mongoose.Schema(
  {
    nombre: {
      type: String,
      required: [true, "El nombre es requerido"],
      trim: true,
      maxlength: [80, "El nombre no puede exceder 80 caracteres"],
    },
    email: {
      type: String,
      required: [true, "El email es requerido"],
      trim: true,
      lowercase: true,
      maxlength: [254, "El email es demasiado largo"],
    },
    googleSub: {
      type: String,
      default: undefined,
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
    // Normalizado con utils/celular.js. Solo para precargar la reserva: no es
    // un identificador ni está verificado.
    celular: {
      type: String,
      default: "",
    },
    // Tarjeta suspendida por el admin desde que fecha. Mientras dure, la
    // tarjeta queda congelada (nada vence, no suma ni canjea); al reactivarla
    // los vencimientos se corren lo que duró (tarjeta.service.js).
    tarjetaSuspendidaEn: {
      type: Date,
      default: null,
    },
    // Reclamo de la reactivación en curso (evita correr las fechas dos veces).
    tarjetaReactivandoEn: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

ClienteSchema.index({ email: 1 }, { unique: true });
ClienteSchema.index(
  { googleSub: 1 },
  { unique: true, partialFilterExpression: { googleSub: { $type: "string" } } }
);

/** Lo que puede ver el propio cliente: nunca el hash ni el `googleSub`. */
ClienteSchema.methods.paraCliente = function () {
  return {
    _id: this._id,
    nombre: this.nombre,
    email: this.email,
    celular: this.celular || "",
    conGoogle: Boolean(this.googleSub),
  };
};

module.exports = mongoose.model("Cliente", ClienteSchema);
