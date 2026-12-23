const crypto = require("crypto");

/**
 * Compara el editToken guardado en un turno con el que trae un pedido, en
 * tiempo constante. Sin token guardado (turno libre o viejo) nunca es válido.
 */
const tokenDeTurnoValido = (guardado, recibido) => {
  if (typeof guardado !== "string" || typeof recibido !== "string") return false;
  if (!guardado || guardado.length !== recibido.length) return false;
  return crypto.timingSafeEqual(Buffer.from(guardado), Buffer.from(recibido));
};

module.exports = { tokenDeTurnoValido };
