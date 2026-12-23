/**
 * Saca el índice único `un_sello_por_turno` de la colección de tarjetas.
 *
 * Era único sobre `sellos.turno`. Con los sellos manuales (sin turno), el
 * índice multikey indexa null por cada uno y la segunda tarjeta con un sello
 * manual choca (E11000). Un turno sigue sellando una sola vez por el reclamo
 * condicionado de `Agenda.selladoEn` (tarjeta.service.js).
 *
 * Idempotente: si el índice no está, no hace nada. Correrlo al desplegar la
 * gestión de sellos, antes de reiniciar el server.
 *
 * USO: node scripts/quitarIndiceSelloPorTurno.js
 */
require("dotenv").config();
const mongoose = require("mongoose");

const NOMBRE = "un_sello_por_turno";

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const coleccion = mongoose.connection.db.collection("tarjetas");
    const indices = await coleccion.indexes().catch((error) => {
      // La colección todavía no existe: no hay índice que sacar.
      if (error?.codeName === "NamespaceNotFound") return [];
      throw error;
    });
    if (indices.some((i) => i.name === NOMBRE)) {
      await coleccion.dropIndex(NOMBRE);
      console.log(`Índice ${NOMBRE} eliminado.`);
    } else {
      console.log(`El índice ${NOMBRE} no está: nada que hacer.`);
    }
  } finally {
    await mongoose.disconnect();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
