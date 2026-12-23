const Tarjeta = require("../services/tarjeta.service");

/**
 * POST /api/agenda/:id/sello — el barbero del turno (o el admin) le pone el
 * sello. La autorización sobre el turno ya la hizo requireTurnoPropio.
 */
const sellarTurno = async (req, res) => {
  try {
    const tarjeta = await Tarjeta.sellar(req.params.id, req.user);
    return res.status(200).json({ tarjeta });
  } catch (error) {
    if (error instanceof Tarjeta.ErrorTarjeta) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("Error al sellar el turno:", error);
    return res.status(500).json({ message: "No se pudo sellar el turno" });
  }
};

module.exports = { sellarTurno };
