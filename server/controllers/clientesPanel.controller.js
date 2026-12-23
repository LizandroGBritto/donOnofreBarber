const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const Movimiento = require("../models/movimientoTarjeta.model");
const AgendaModel = require("../models/agenda.model");
const TarjetaService = require("../services/tarjeta.service");
const { responder } = require("./tarjeta.controller");

/**
 * Cuentas de cliente vistas desde el panel (sesión del panel, no la del
 * cliente). Admin y barberos: listar, ver el detalle y cargar sellos. Solo
 * admin (requireAdmin en la ruta): resetear la contraseña (la nueva se
 * devuelve una sola vez), quitar sellos, suspender y reactivar.
 */
const MAX_RESULTADOS = 50;

const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Sin letras ni números que se confundan al dictarla (l/1, o/0).
const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";
const passwordProvisoria = () =>
  Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join("")
  ).join("-");

const cuerpo = (req) => (req.body && typeof req.body === "object" ? req.body : {});

const ULTIMOS_TURNOS = 15;
const ULTIMOS_MOVIMIENTOS = 40;

module.exports = {
  /**
   * GET /api/clientes/:id — la cuenta, su tarjeta al día (sin abrir una si no
   * tiene), las tarjetas anteriores, los últimos turnos y el historial.
   */
  detalle: async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Cliente no encontrado" });
      }
      const cliente = await Cliente.findById(req.params.id);
      if (!cliente) return res.status(404).json({ message: "Cliente no encontrado" });

      const [tarjeta, anteriores, turnos, movimientos] = await Promise.all([
        TarjetaService.estadoSinCrear(cliente._id, undefined, { paraPanel: true }),
        Tarjeta.find({ cliente: cliente._id, activa: false })
          .sort({ updatedAt: -1 })
          .limit(10)
          .select("estado sellos completadaEn canjeadaEn vencidaEn createdAt")
          .lean(),
        AgendaModel.find({ cliente: cliente._id })
          .sort({ fecha: -1, hora: -1 })
          .limit(ULTIMOS_TURNOS)
          .select("fecha hora estado nombreBarbero servicios.nombre costoTotal premio selladoEn")
          .lean(),
        Movimiento.find({ cliente: cliente._id })
          .sort({ fecha: -1 })
          .limit(ULTIMOS_MOVIMIENTOS)
          .populate("usuario", "userName")
          .lean(),
      ]);

      return res.status(200).json({
        cliente: {
          ...cliente.paraCliente(),
          creadoEl: cliente.createdAt,
          tarjetaSuspendidaEn: cliente.tarjetaSuspendidaEn || null,
        },
        tarjeta,
        anteriores: anteriores.map((t) => ({
          _id: t._id,
          estado: t.estado,
          sellos: (t.sellos || []).length,
          abiertaEl: t.createdAt,
          completadaEn: t.completadaEn,
          canjeadaEn: t.canjeadaEn,
          vencidaEn: t.vencidaEn,
        })),
        turnos: turnos.map((t) => ({
          _id: t._id,
          fecha: t.fecha,
          hora: t.hora,
          estado: t.estado,
          barbero: t.nombreBarbero || "",
          servicios: (t.servicios || []).map((s) => s.nombre),
          costoTotal: t.costoTotal || 0,
          corteGratis: TarjetaService.esCorteGratis(t) ? t.premio?.origen || "tarjeta" : null,
          sellado: Boolean(t.selladoEn),
        })),
        movimientos: movimientos.map((m) => ({
          _id: m._id,
          tipo: m.tipo,
          cantidad: m.cantidad,
          descuento: m.descuento || 0,
          nota: m.nota || "",
          fecha: m.fecha,
          usuario: m.usuario?.userName || null,
          turno: m.turno || null,
        })),
      });
    } catch (error) {
      console.error("Error leyendo el detalle del cliente:", error);
      return res.status(500).json({ message: "No se pudo leer el cliente" });
    }
  },

  /** POST /api/clientes/:id/sellos — `{ cantidad, nota }`. */
  sumarSellos: responder(async (req) => {
    const { cantidad, nota } = cuerpo(req);
    return { tarjeta: await TarjetaService.sumarManual(req.params.id, cantidad, req.user, nota) };
  }, "No se pudieron cargar los sellos"),

  /** DELETE /api/clientes/:id/sellos/:selloId — `{ nota }` opcional. */
  quitarSello: responder(async (req) => ({
    tarjeta: await TarjetaService.quitarSello(
      req.params.id,
      req.params.selloId,
      req.user,
      cuerpo(req).nota
    ),
  }), "No se pudo quitar el sello"),

  /** POST /api/clientes/:id/suspender — `{ nota }` opcional. */
  suspender: responder(async (req) => ({
    tarjeta: await TarjetaService.suspender(req.params.id, req.user, cuerpo(req).nota),
  }), "No se pudo suspender la tarjeta"),

  /** POST /api/clientes/:id/reactivar — `{ nota }` opcional. */
  reactivar: responder(async (req) => ({
    tarjeta: await TarjetaService.reactivar(req.params.id, req.user, cuerpo(req).nota),
  }), "No se pudo reactivar la tarjeta"),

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
          tarjetaSuspendidaEn: c.tarjetaSuspendidaEn || null,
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
