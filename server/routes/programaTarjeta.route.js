const express = require("express");
const Programa = require("../controllers/programaTarjeta.controller");
const { authenticate, requireAdmin } = require("../middleware/auth.middleware");

/**
 * Interruptores de la tarjeta de sellos. Leerlos es público (la landing decide
 * qué mostrar); cambiarlos y ver los números, solo admin.
 */
const ProgramaRouter = express.Router();

ProgramaRouter.get("/", Programa.obtener);
ProgramaRouter.put("/", authenticate, requireAdmin, Programa.actualizar);
ProgramaRouter.get("/metricas", authenticate, requireAdmin, Programa.metricas);

module.exports = ProgramaRouter;
