const jwt = require("jsonwebtoken");
const config = require("../config/app.config");
const Cliente = require("../models/cliente.model");

// El mismo secreto que firma la sesión del panel (user.controller.js). Lo que
// separa las dos sesiones es la cookie, la colección y el claim `tipo`.
const secreto = () => process.env.JWT_SECRET || "secretKey";

/** Firma el token de la sesión de un cliente. */
const firmarSesionCliente = (cliente) =>
  jwt.sign({ _id: String(cliente._id), tipo: "cliente" }, secreto(), {
    expiresIn: Math.floor(config.clientes.sessionExpiry / 1000),
  });

const opcionesCookie = () => ({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: "lax",
});

/** Deja la cookie de sesión del cliente en la respuesta. */
const abrirSesionCliente = (res, cliente) =>
  res.cookie(config.clientes.cookie, firmarSesionCliente(cliente), {
    ...opcionesCookie(),
    expires: new Date(Date.now() + config.clientes.sessionExpiry),
  });

const cerrarSesionCliente = (res) =>
  res.clearCookie(config.clientes.cookie, opcionesCookie());

/**
 * Lee la sesión de cliente si la hay. Devuelve el documento o null; nunca
 * responde. Un token de otro tipo (el del panel puesto en esta cookie) no
 * vale, y un cliente borrado tampoco.
 */
const leerClienteDeSesion = async (req) => {
  const token = req.cookies?.[config.clientes.cookie];
  if (!token) return null;
  try {
    const datos = jwt.verify(token, secreto());
    if (datos.tipo !== "cliente") return null;
    return await Cliente.findById(datos._id);
  } catch {
    return null;
  }
};

/** Exige sesión de cliente. Deja el documento en `req.cliente`. */
const authenticateCliente = async (req, res, next) => {
  const cliente = await leerClienteDeSesion(req);
  if (!cliente) {
    return res.status(401).json({ message: "Iniciá sesión para continuar" });
  }
  req.cliente = cliente;
  next();
};

/** Como authenticateCliente, pero sin exigir: `req.cliente` queda en null. */
const clienteOpcional = async (req, res, next) => {
  req.cliente = await leerClienteDeSesion(req);
  next();
};

module.exports = {
  abrirSesionCliente,
  cerrarSesionCliente,
  authenticateCliente,
  clienteOpcional,
  leerClienteDeSesion,
};
