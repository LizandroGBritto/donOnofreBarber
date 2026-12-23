/**
 * Aviso que invita a crear la cuenta (tarjeta de sellos) en la landing.
 *
 * Poco invasivo a propósito: aparece unos segundos después de entrar, solo a
 * quien no tiene sesión y mientras no está reservando (desde el paso 2 la
 * barra de acción ocupa el borde de abajo, y el ticket ya trae su propia
 * invitación). Si lo cierran, no vuelve en este dispositivo por DIAS_SIN_MOSTRAR.
 */
export const DEMORA_MS = 6000;
export const DIAS_SIN_MOSTRAR = 14;
const CLAVE = "invitacionCuenta:descartada";
const DIA_MS = 24 * 60 * 60 * 1000;

/** Si corresponde mostrar el aviso ahora. `ahora` en milisegundos. */
export const debeInvitar = ({ cargando, cliente, paso, confirmado, descartadaEn, ahora, programaActivo = true }) => {
  // Con la tarjeta pausada desde el panel no se invita a nadie.
  if (!programaActivo) return false;
  if (cargando || cliente) return false;
  if (paso !== 1 || confirmado) return false;
  if (descartadaEn && ahora - descartadaEn < DIAS_SIN_MOSTRAR * DIA_MS) return false;
  return true;
};

const almacenamiento = () => {
  try {
    return window.localStorage;
  } catch {
    return null; // modo privado o almacenamiento bloqueado
  }
};

/** Cuándo se cerró el aviso por última vez en este dispositivo, o null. */
export const leerDescarte = () => {
  try {
    const valor = Number(almacenamiento()?.getItem(CLAVE));
    return Number.isFinite(valor) && valor > 0 ? valor : null;
  } catch {
    return null;
  }
};

export const guardarDescarte = (ahora) => {
  try {
    almacenamiento()?.setItem(CLAVE, String(ahora));
  } catch {
    // Sin almacenamiento el aviso vuelve en la próxima visita: no es grave.
  }
};
