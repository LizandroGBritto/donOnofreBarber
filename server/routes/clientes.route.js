const express = require("express");
const Clientes = require("../controllers/clientes.controller");
const { authenticateCliente } = require("../middleware/cliente.middleware");
const { clienteLimiter } = require("../middleware/rateLimit.middleware");
const { authenticate, requireAdmin } = require("../middleware/auth.middleware");
const ClientesPanel = require("../controllers/clientesPanel.controller");

/**
 * Cuentas de cliente de la landing (tarjeta de sellos). Sesión propia, con la
 * cookie `clientetoken`: nada de acá abre el panel, ni la sesión del panel
 * abre esto.
 */
const ClientesRouter = express.Router();

ClientesRouter.post("/registro", clienteLimiter, Clientes.registro);
ClientesRouter.post("/login", clienteLimiter, Clientes.login);
ClientesRouter.post("/google", clienteLimiter, Clientes.google);
ClientesRouter.post("/logout", Clientes.logout);

ClientesRouter.get("/me", authenticateCliente, Clientes.me);
ClientesRouter.put("/me", authenticateCliente, Clientes.actualizarMe);
ClientesRouter.post("/me/vincular-turno", authenticateCliente, Clientes.vincularTurno);

// Desde el panel (cookie `usertoken`). Admin y barberos: ver las cuentas, el
// detalle y cargar sellos. Solo admin: resetear la contraseña, quitar sellos,
// suspender y reactivar.
ClientesRouter.get("/", authenticate, ClientesPanel.listar);
ClientesRouter.get("/:id", authenticate, ClientesPanel.detalle);
ClientesRouter.post("/:id/sellos", authenticate, ClientesPanel.sumarSellos);
ClientesRouter.delete("/:id/sellos/:selloId", authenticate, requireAdmin, ClientesPanel.quitarSello);
ClientesRouter.post("/:id/suspender", authenticate, requireAdmin, ClientesPanel.suspender);
ClientesRouter.post("/:id/reactivar", authenticate, requireAdmin, ClientesPanel.reactivar);
ClientesRouter.post("/:id/resetear-password", authenticate, requireAdmin, ClientesPanel.resetearPassword);

module.exports = ClientesRouter;
