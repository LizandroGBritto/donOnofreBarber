import api from "../../hooks/useApi";
import config from "../../config/api.config";
import { PROGRAMA_POR_DEFECTO } from "../dominio/tarjeta";

/**
 * Cuenta de cliente de la landing (tarjeta de sellos).
 *
 * La sesión es la cookie httpOnly `clientetoken`: el navegador la manda sola
 * (axios va con `withCredentials`) y acá no se guarda nada. `turno` es el turno
 * recién reservado (`{ turnoId, editToken }`) para sumarlo a la cuenta al
 * entrar o registrarse.
 */
const rutas = config.api.clientes;

/** Cuenta y tarjeta de la sesión, o null si no hay sesión. */
export const obtenerCuenta = () =>
  api.get(rutas.me).then(
    (r) => ({ cliente: r.data.cliente, tarjeta: r.data.tarjeta }),
    (error) => {
      if (error?.response?.status === 401) return null;
      throw error;
    }
  );

export const registrarCuenta = ({ nombre, email, password, turno }) =>
  api.post(rutas.registro, { nombre, email, password, ...(turno ? { turno } : {}) }).then((r) => r.data);

export const ingresarConEmail = ({ email, password, turno }) =>
  api.post(rutas.login, { email, password, ...(turno ? { turno } : {}) }).then((r) => r.data);

export const ingresarConGoogle = ({ credencial, turno }) =>
  api.post(rutas.google, { credential: credencial, ...(turno ? { turno } : {}) }).then((r) => r.data);

export const salirDeCuenta = () => api.post(rutas.logout).then(() => null);

/** Guarda el celular en la cuenta, para precargarlo en la próxima reserva. */
export const guardarCelular = (celular) => api.put(rutas.me, { celular }).then((r) => r.data);

export const vincularTurno = (turno) => api.post(rutas.vincularTurno, turno).then((r) => r.data);

/**
 * Interruptores de la tarjeta (programa y promos). Si falla, se asume todo
 * activo: lo peor es mostrar una invitación de más, no esconder la tarjeta.
 */
export const obtenerPrograma = () =>
  api.get(config.api.programaTarjeta).then(
    (r) => r.data?.programa || PROGRAMA_POR_DEFECTO,
    () => PROGRAMA_POR_DEFECTO
  );

/** Client ID de Google. Sin él no se ofrece el botón (integración sin credenciales). */
export const googleClientId = () => import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
