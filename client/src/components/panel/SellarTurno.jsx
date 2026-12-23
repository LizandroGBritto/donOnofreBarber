import { useState } from "react";
import PropTypes from "prop-types";
import { Badge, Button } from "flowbite-react";
import axios from "axios";
import config from "../../config/api.config";
import ParaguayDateUtil from "../../utils/paraguayDate";

/**
 * Tarjeta de sellos en un turno del panel: la marca del corte gratis, o el
 * botón para sellar el turno de un cliente con cuenta. Las reglas las valida el
 * servidor (POST /api/agenda/:id/sello); acá solo se evita ofrecer lo que va a
 * rechazar.
 */
const esDeUnDiaFuturo = (fecha) =>
  ParaguayDateUtil.startOfDay(fecha).isAfter(ParaguayDateUtil.startOfDay());

const SellarTurno = ({ turno, onSellado }) => {
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState(null); // { ok, texto }

  if (turno.premio?.tarjeta) {
    return (
      <Badge color="purple" className="w-fit">
        Corte gratis
      </Badge>
    );
  }
  if (!turno.cliente) return null;
  if (turno.selladoEn) {
    return (
      <div className="flex flex-col gap-1">
        <Badge color="success" className="w-fit">
          Sellado ✓
        </Badge>
        {/* Recién sellado: cómo quedó la tarjeta. */}
        {mensaje?.ok && (
          <span className="text-xs text-green-700" role="status">
            {mensaje.texto}
          </span>
        )}
      </div>
    );
  }

  const futuro = esDeUnDiaFuturo(turno.fecha);
  const libre = turno.estado === "disponible";

  const sellar = async () => {
    setEnviando(true);
    setMensaje(null);
    try {
      const { data } = await axios.post(
        config.getApiUrl(`/api/agenda/${turno._id}/sello`),
        {},
        { withCredentials: true }
      );
      const t = data.tarjeta;
      setMensaje({
        ok: true,
        texto: t?.estado === "completa" ? "¡Tarjeta completa! Próximo corte gratis" : `Sellado: ${t?.sellos?.length ?? "?"} de ${t?.sellosParaPremio ?? 5}`,
      });
      onSellado({ ...turno, estado: "completado", selladoEn: new Date().toISOString() });
    } catch (error) {
      setMensaje({ ok: false, texto: error.response?.data?.message || "No se pudo sellar" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <Button
        size="sm"
        color="purple"
        onClick={sellar}
        disabled={enviando || futuro || libre}
        title={futuro ? "Se sella el día del turno o después" : "Suma un sello a la tarjeta del cliente"}
      >
        {enviando ? "Sellando…" : "Sellar"}
      </Button>
      {mensaje && (
        <span className={`text-xs ${mensaje.ok ? "text-green-700" : "text-red-700"}`} role="status">
          {mensaje.texto}
        </span>
      )}
    </div>
  );
};

SellarTurno.propTypes = {
  turno: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    fecha: PropTypes.string,
    estado: PropTypes.string,
    cliente: PropTypes.string,
    selladoEn: PropTypes.string,
    premio: PropTypes.shape({ tarjeta: PropTypes.string }),
  }).isRequired,
  onSellado: PropTypes.func.isRequired,
};

export default SellarTurno;
