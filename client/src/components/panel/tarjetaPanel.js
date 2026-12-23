import axios from "axios";
import config from "../../config/api.config";

/**
 * Lo compartido de la tarjeta de sellos en el panel: textos de cada origen y
 * movimiento, y el programa (interruptores), que se pide una vez y se
 * comparte entre todas las filas de Turnos.
 */
export const ORIGEN_SELLO = {
  turno: "Visita",
  promo_amigo: "Trajo un amigo",
  manual: "Cargado a mano",
};

export const TIPO_MOVIMIENTO = {
  sello: "Sello por visita",
  promo_amigo: "Promo: trajo un amigo",
  promo_dos_amigos: "Promo: vino con dos amigos (corte gratis)",
  sello_manual: "Sellos cargados a mano",
  sello_quitado: "Sello quitado",
  suspendida: "Tarjeta suspendida",
  reactivada: "Tarjeta reactivada",
  asociar_cuenta: "Turno asociado a la cuenta",
};

export const PROGRAMA_POR_DEFECTO = {
  activo: true,
  promociones: { amigo: true, dosAmigos: true },
};

let pedido = null;

/** El programa, pedido una sola vez por carga del panel. */
export const leerPrograma = () => {
  if (!pedido) {
    pedido = axios
      .get(config.getApiUrl("/api/programa-tarjeta"), { withCredentials: true })
      .then((r) => r.data?.programa || PROGRAMA_POR_DEFECTO)
      .catch(() => {
        pedido = null;
        return PROGRAMA_POR_DEFECTO;
      });
  }
  return pedido;
};

/** Después de cambiar los interruptores, la próxima lectura vuelve a pedirlo. */
export const olvidarPrograma = () => {
  pedido = null;
};

export const fechaCorta = (fecha) =>
  fecha
    ? new Date(fecha).toLocaleDateString("es-PY", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "America/Asuncion",
      })
    : "—";

export const guaranies = (n) => `Gs. ${Number(n || 0).toLocaleString("es-PY")}`;

export const mensajeDeError = (error, porDefecto) =>
  error?.response?.data?.message || porDefecto;
