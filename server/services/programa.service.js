const ProgramaTarjeta = require("../models/programaTarjeta.model");

/**
 * Lee y cambia los interruptores de la tarjeta de sellos. El documento se crea
 * con los valores por defecto (todo activo) la primera vez.
 */
const forma = (doc) => ({
  activo: doc.activo !== false,
  promociones: {
    amigo: doc.promociones?.amigo !== false,
    dosAmigos: doc.promociones?.dosAmigos !== false,
  },
});

const programa = async () => {
  const doc = await ProgramaTarjeta.findOneAndUpdate(
    { clave: "unico" },
    { $setOnInsert: { clave: "unico" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return forma(doc);
};

/**
 * Aplica solo las claves conocidas y booleanas: cualquier otra cosa del cuerpo
 * se ignora.
 */
const actualizar = async (cambios = {}, usuario = null) => {
  const set = {};
  if (typeof cambios.activo === "boolean") set.activo = cambios.activo;
  const promos = cambios.promociones;
  if (promos && typeof promos === "object") {
    if (typeof promos.amigo === "boolean") set["promociones.amigo"] = promos.amigo;
    if (typeof promos.dosAmigos === "boolean") set["promociones.dosAmigos"] = promos.dosAmigos;
  }
  set.actualizadoPor = usuario?._id || null;
  const doc = await ProgramaTarjeta.findOneAndUpdate(
    { clave: "unico" },
    { $set: set },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  return forma(doc);
};

module.exports = { programa, actualizar };
