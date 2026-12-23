const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const Cliente = require("../models/cliente.model");
const AgendaModel = require("../models/agenda.model");
const { tokenDeTurnoValido } = require("../utils/tokenTurno");
const TarjetaService = require("../services/tarjeta.service");
const {
  abrirSesionCliente,
  cerrarSesionCliente,
} = require("../middleware/cliente.middleware");
const {
  verificarTokenGoogle,
  GoogleNoConfigurado,
  TokenGoogleInvalido,
} = require("../services/google.service");
const {
  celularValido,
  limpiarCelular,
  nombreValido,
} = require("../utils/celular");
const { textoPlano } = require("../utils/sanitizar");

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// bcrypt solo mira los primeros 72 bytes: más largo daría una falsa sensación
// de seguridad.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

// Respuesta única para cualquier login fallido: no dice si el email existe.
const LOGIN_FALLIDO = { message: "Email o contraseña incorrectos" };

// Hash fijo para comparar cuando el email no existe: así el login tarda lo
// mismo con un email inexistente que con una contraseña errónea.
const HASH_SEÑUELO = bcrypt.hashSync("señuelo-de-tiempo-constante", 10);

const normalizarEmail = (valor) =>
  typeof valor === "string" ? valor.trim().toLowerCase() : "";

const passwordValida = (valor) =>
  typeof valor === "string" &&
  valor.length >= PASSWORD_MIN &&
  valor.length <= PASSWORD_MAX;

const esDuplicado = (error) => error?.code === 11000;

/**
 * Ata a la cuenta el turno que se acaba de reservar desde este dispositivo.
 * La prueba es el editToken que guardó al reservar: sin él, o si el turno ya
 * es de otra cuenta o está libre, no se vincula. Los turnos viejos no se
 * vinculan nunca por celular ni por email, a propósito.
 */
const vincularTurno = async (cliente, { turnoId, editToken } = {}) => {
  if (!mongoose.isValidObjectId(turnoId) || typeof editToken !== "string") return false;
  const turno = await AgendaModel.findById(turnoId).select("editToken cliente estado").lean();
  if (!turno || turno.cliente || turno.estado === "disponible") return false;
  if (!tokenDeTurnoValido(turno.editToken, editToken)) return false;

  const resultado = await AgendaModel.updateOne(
    { _id: turno._id, cliente: null, editToken: turno.editToken },
    { $set: { cliente: cliente._id } }
  );
  return resultado.modifiedCount === 1;
};

/** Abre la sesión y, si vino `turno`, lo vincula. */
const respuestaDeSesion = async (req, res, cliente, status = 200) => {
  const turnoVinculado = req.body?.turno
    ? await vincularTurno(cliente, req.body.turno)
    : false;
  abrirSesionCliente(res, cliente);
  return res.status(status).json({ cliente: cliente.paraCliente(), turnoVinculado });
};

module.exports = {
  registro: async (req, res) => {
    try {
      const email = normalizarEmail(req.body?.email);
      const nombre = typeof req.body?.nombre === "string" ? req.body.nombre.trim() : "";
      const { password } = req.body || {};

      if (!EMAIL_VALIDO.test(email)) {
        return res.status(400).json({ message: "El email no es válido" });
      }
      if (!nombreValido(nombre)) {
        return res.status(400).json({
          message: "El nombre debe tener entre 3 y 60 letras",
        });
      }
      if (!passwordValida(password)) {
        return res.status(400).json({
          message: `La contraseña debe tener entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres`,
        });
      }

      const cliente = await Cliente.create({
        nombre,
        email,
        passwordHash: await bcrypt.hash(password, 10),
      });
      return respuestaDeSesion(req, res, cliente, 201);
    } catch (error) {
      if (esDuplicado(error)) {
        return res.status(409).json({
          message: "Ya hay una cuenta con ese email. Iniciá sesión.",
        });
      }
      console.error("Error en el registro de cliente:", error);
      return res.status(500).json({ message: "No se pudo crear la cuenta" });
    }
  },

  login: async (req, res) => {
    try {
      const email = normalizarEmail(req.body?.email);
      const { password } = req.body || {};
      if (!email || typeof password !== "string") {
        return res.status(400).json(LOGIN_FALLIDO);
      }

      const cliente = await Cliente.findOne({ email }).select("+passwordHash");
      const coincide = await bcrypt.compare(
        password,
        cliente?.passwordHash || HASH_SEÑUELO
      );
      if (!cliente?.passwordHash || !coincide) {
        return res.status(400).json(LOGIN_FALLIDO);
      }

      return respuestaDeSesion(req, res, cliente);
    } catch (error) {
      console.error("Error en el login de cliente:", error);
      return res.status(500).json({ message: "No se pudo iniciar sesión" });
    }
  },

  /**
   * Entrar (o crear la cuenta) con Google. Si ya existe una cuenta con ese
   * email y otra forma de entrar, pasa a ser de quien lo prueba con Google:
   * se le vincula el `googleSub` y se borra la contraseña. El email de una
   * cuenta con contraseña nunca estuvo verificado, así que sin esto alguien
   * podría ocupar el email de otro y quedarse con su tarjeta.
   */
  google: async (req, res) => {
    let datos;
    try {
      datos = await verificarTokenGoogle(req.body?.credential);
    } catch (error) {
      if (error instanceof GoogleNoConfigurado) {
        return res.status(503).json({ message: "El ingreso con Google no está disponible" });
      }
      if (error instanceof TokenGoogleInvalido) {
        return res.status(401).json({ message: "No pudimos confirmar tu cuenta de Google" });
      }
      console.error("Error verificando el token de Google:", error);
      return res.status(500).json({ message: "No se pudo iniciar sesión con Google" });
    }

    try {
      const porSub = await Cliente.findOne({ googleSub: datos.sub });
      if (porSub) return respuestaDeSesion(req, res, porSub);

      const porEmail = await Cliente.findOne({ email: datos.email });
      if (porEmail) {
        porEmail.googleSub = datos.sub;
        porEmail.passwordHash = null;
        await porEmail.save();
        return respuestaDeSesion(req, res, porEmail);
      }

      // El nombre viene de Google, pero igual es texto de afuera: se limpia.
      const nombre =
        textoPlano(datos.nombre, 80) || textoPlano(datos.email.split("@")[0], 80) || "Cliente";
      try {
        const nuevo = await Cliente.create({
          nombre,
          email: datos.email,
          googleSub: datos.sub,
        });
        return respuestaDeSesion(req, res, nuevo, 201);
      } catch (error) {
        // Dos pedidos simultáneos con la misma cuenta: el segundo choca con
        // el índice único y entra con la que creó el primero.
        if (!esDuplicado(error)) throw error;
        const existente = await Cliente.findOne({ googleSub: datos.sub });
        if (!existente) throw error;
        return respuestaDeSesion(req, res, existente);
      }
    } catch (error) {
      console.error("Error en el ingreso con Google:", error);
      return res.status(500).json({ message: "No se pudo iniciar sesión con Google" });
    }
  },

  /** Con la sesión ya abierta: vincular el turno recién reservado. */
  vincularTurno: async (req, res) => {
    try {
      const turnoVinculado = await vincularTurno(req.cliente, req.body || {});
      if (!turnoVinculado) {
        return res.status(409).json({ message: "No se pudo sumar ese turno a tu cuenta" });
      }
      return res.status(200).json({
        turnoVinculado,
        tarjeta: await TarjetaService.estadoDelCliente(req.cliente._id),
      });
    } catch (error) {
      console.error("Error vinculando el turno:", error);
      return res.status(500).json({ message: "No se pudo sumar el turno" });
    }
  },

  logout: (req, res) => {
    cerrarSesionCliente(res);
    return res.status(200).json({ message: "Sesión cerrada" });
  },

  me: async (req, res) => {
    try {
      return res.status(200).json({
        cliente: req.cliente.paraCliente(),
        tarjeta: await TarjetaService.estadoDelCliente(req.cliente._id),
      });
    } catch (error) {
      console.error("Error leyendo la cuenta del cliente:", error);
      return res.status(500).json({ message: "No se pudo leer tu cuenta" });
    }
  },

  /**
   * Nombre, celular y contraseña. Para cambiar una contraseña existente se pide
   * la actual; una cuenta solo de Google puede ponerse una sin eso.
   */
  actualizarMe: async (req, res) => {
    try {
      const cliente = await Cliente.findById(req.cliente._id).select("+passwordHash");
      const { nombre, celular, password, passwordActual } = req.body || {};

      if (nombre !== undefined) {
        if (!nombreValido(nombre)) {
          return res.status(400).json({ message: "El nombre debe tener entre 3 y 60 letras" });
        }
        cliente.nombre = String(nombre).trim();
      }

      if (celular !== undefined) {
        if (celular === "" || celular === null) {
          cliente.celular = "";
        } else if (!celularValido(celular)) {
          return res.status(400).json({ message: "El número de celular no es válido" });
        } else {
          cliente.celular = limpiarCelular(celular);
        }
      }

      if (password !== undefined) {
        if (!passwordValida(password)) {
          return res.status(400).json({
            message: `La contraseña debe tener entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres`,
          });
        }
        if (cliente.passwordHash) {
          const ok =
            typeof passwordActual === "string" &&
            (await bcrypt.compare(passwordActual, cliente.passwordHash));
          if (!ok) {
            return res.status(400).json({ message: "La contraseña actual no es correcta" });
          }
        }
        cliente.passwordHash = await bcrypt.hash(password, 10);
      }

      await cliente.save();
      return res.status(200).json({ cliente: cliente.paraCliente() });
    } catch (error) {
      console.error("Error actualizando la cuenta del cliente:", error);
      return res.status(500).json({ message: "No se pudo guardar" });
    }
  },
};
