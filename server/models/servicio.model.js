const mongoose = require("mongoose");

const ServicioSchema = new mongoose.Schema(
  {
    nombre: {
      type: String,
      required: [true, "El nombre del servicio es requerido"],
      trim: true,
    },
    descripcion: {
      type: String,
      trim: true,
    },
    precio: {
      type: Number,
      required: [true, "El precio es requerido"],
      min: [0, "El precio no puede ser negativo"],
    },
    imagenes: [
      {
        type: String, // URLs de las imágenes
      },
    ],
    activo: {
      type: Boolean,
      default: true,
    },
    // Tarjeta de sellos. `esCortePremio`: el corte que se regala con la tarjeta
    // completa (uno solo; servicio.controller.js desmarca los demás). Su precio
    // con el barbero elegido es el descuento. `incluyeCorte`: la reserva que lo
    // trae usa el premio (el corte y los combos con corte); sin ninguno, el
    // premio queda guardado.
    esCortePremio: {
      type: Boolean,
      default: false,
    },
    incluyeCorte: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Índices para optimizar consultas
ServicioSchema.index({ activo: 1 });

module.exports = mongoose.model("Servicio", ServicioSchema);
