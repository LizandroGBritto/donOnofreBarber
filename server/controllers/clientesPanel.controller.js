const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const Cliente = require("../models/cliente.model");
const TarjetaService = require("../services/tarjeta.service");

/**
 * Cuentas de cliente vistas desde el panel (sesión del panel, no la del
 * cliente). Listar: admin y barberos, para ver la tarjeta de quien atienden.
 * Resetear la contraseña: solo admin; la nueva se devuelve una sola vez.
 */
const MAX_RESULTADOS = 50;

const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Sin letras ni números que se confundan al dictarla (l/1, o/0).
const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";
const passwordProvisoria = () =>
  Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join("")
  ).join("-");

module.exports = {
  listar: async (req, res) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : "";
      const filtro = {};
      if (q) {
        const patron = new RegExp(escaparRegex(q), "i");
        const digitos = q.replace(/\D/g, "");
        filtro.$or = [{ nombre: patron }, { email: patron }];
        if (digitos.length >= 3) filtro.$or.push({ celular: new RegExp(escaparRegex(digitos)) });
      }
      const clientes = await Cliente.find(filtro)
        .sort({ updatedAt: -1 })
        .limit(MAX_RESULTADOS);

      const resultado = await Promise.all(
        clientes.map(async (c) => ({
          ...c.paraCliente(),
          creadoEl: c.createdAt,
          tarjeta: await TarjetaService.estadoSinCrear(c._id),
        }))
      );
      return res.status(200).json({ clientes: resultado, limite: MAX_RESULTADOS });
    } catch (error) {
      console.error("Error listando clientes:", error);
      return res.status(500).json({ message: "No se pudieron listar los clientes" });
    }
  },

  resetearPassword: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Cliente no encontrado" });
      }
      const password = passwordProvisoria();
      const cliente = await Cliente.findByIdAndUpdate(
        req.params.id,
        { $set: { passwordHash: await bcrypt.hash(password, 10) } },
        { new: true }
      );
      if (!cliente) return res.status(404).json({ message: "Cliente no encontrado" });
      // Se muestra una sola vez: no se guarda en claro en ningún lado.
      return res.status(200).json({ password, cliente: cliente.paraCliente() });
    } catch (error) {
      console.error("Error reseteando la contraseña del cliente:", error);
      return res.status(500).json({ message: "No se pudo resetear la contraseña" });
    }
  },
};
