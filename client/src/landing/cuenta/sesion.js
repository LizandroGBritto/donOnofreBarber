import { createContext, useContext } from "react";

/**
 * Sesión de la cuenta de cliente (tarjeta de sellos) en la landing.
 *
 * `cargando` mientras se pregunta al servidor; después `cliente` y `tarjeta`
 * son null si no hay sesión. La sesión real es la cookie httpOnly: esto es lo
 * que el servidor dijo la última vez.
 */
export const SesionCliente = createContext({
  cargando: false,
  cliente: null,
  tarjeta: null,
  refrescar: async () => {},
  actualizarTarjeta: () => {},
  salir: async () => {},
});

export const useSesionCliente = () => useContext(SesionCliente);
