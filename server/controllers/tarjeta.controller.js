const Tarjeta = require("../services/tarjeta.service");

/**
 * Acciones de la tarjeta sobre un turno, desde el panel. La autorización sobre
 * el turno ya la hizo requireTurnoPropio (el barbero del turno o el admin).
 * Las reglas viven en tarjeta.service.js; acá solo se traduce el pedido.
 */
const responder = (accion, mensajeError) => async (req, res) => {
  try {
    return res.status(200).json(await accion(req));
  } catch (error) {
    if (error instanceof Tarjeta.ErrorTarjeta) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error(mensajeError, error);
    return res.status(500).json({ message: mensajeError });
  }
};

const cuerpo = (req) => (req.body && typeof req.body === "object" ? req.body : {});

/**
 * POST /api/agenda/:id/sello — suma el sello del turno. Con
 * `{ promo: "amigo", trajoA }`, la visita suma 2 sellos.
 */
const sellarTurno = responder(async (req) => {
  const { promo, trajoA } = cuerpo(req);
  const tarjeta = await Tarjeta.sellar(req.params.id, req.user, undefined, { promo, trajoA });
  return { tarjeta };
}, "No se pudo sellar el turno");

/** POST /api/agenda/:id/corte-dos-amigos — `{ vinoCon }`. */
const corteDosAmigos = responder(async (req) => {
  const resultado = await Tarjeta.corteDosAmigos(req.params.id, req.user, undefined, {
    vinoCon: cuerpo(req).vinoCon,
  });
  return resultado;
}, "No se pudo aplicar el corte gratis");

/** POST /api/agenda/:id/asociar-cliente — `{ clienteId }`. */
const asociarCliente = responder(
  (req) => Tarjeta.asociarCliente(req.params.id, cuerpo(req).clienteId, req.user),
  "No se pudo asociar la cuenta"
);

module.exports = { sellarTurno, corteDosAmigos, asociarCliente, responder };
