/**
 * Lectura de la tarjeta de sellos tal como la devuelve el servidor
 * (`GET /api/clientes/me` y la reserva con sesión). Las reglas (cuándo vence,
 * cuándo se completa, cuánto se descuenta) las decide el servidor: acá solo se
 * arma lo que se muestra.
 */
import ParaguayDateUtil from "../../utils/paraguayDate";
import { MESES } from "./agenda";

export const SELLOS_POR_DEFECTO = 5;

/** Interruptores de la tarjeta mientras no responde el servidor. */
export const PROGRAMA_POR_DEFECTO = {
  activo: true,
  promociones: { amigo: true, dosAmigos: true },
};

/** De dónde salió un sello, en palabras del cliente. */
export const ORIGEN_SELLO = {
  turno: "Visita",
  promo_amigo: "Promo: trajiste un amigo",
  manual: "Sumado por el local",
};

/**
 * Las promociones que se muestran en «Mi tarjeta». Los textos son fijos; el
 * panel solo decide cuáles están activas. La regla base (un sello por visita)
 * se muestra siempre que la tarjeta esté activa.
 */
export const promocionesActivas = (programa = PROGRAMA_POR_DEFECTO) => {
  if (!programa?.activo) return [];
  const lista = [
    {
      clave: "visita",
      titulo: "Cada visita suma un sello",
      texto: "Con 5 sellos, tu próximo corte es gratis.",
    },
  ];
  if (programa.promociones?.amigo) {
    lista.push({
      clave: "amigo",
      titulo: "Traé un amigo",
      texto: "Si venís a cortarte con un amigo, tu visita suma 2 sellos en lugar de 1.",
    });
  }
  if (programa.promociones?.dosAmigos) {
    lista.push({
      clave: "dosAmigos",
      titulo: "Vení con dos amigos",
      texto: "Si vienen los tres al mismo tiempo, tu corte de ese día es gratis.",
    });
  }
  return lista;
};

/** Hay alguna promo de amigos activa (para nombrarlas en las invitaciones). */
export const hayPromosDeAmigos = (programa = PROGRAMA_POR_DEFECTO) =>
  Boolean(programa?.activo && (programa.promociones?.amigo || programa.promociones?.dosAmigos));

const total = (tarjeta) => tarjeta?.sellosParaPremio || SELLOS_POR_DEFECTO;

/** Hay un corte gratis listo para usar en la próxima reserva con corte. */
export const premioDisponible = (tarjeta) =>
  tarjeta?.estado === "completa" && !tarjeta.premio?.reservado;

/** Los casilleros de la tarjeta: los primeros llenos, en orden de fecha. */
export const casilleros = (tarjeta) => {
  const sellos = tarjeta?.sellos || [];
  return Array.from({ length: total(tarjeta) }, (_, i) => ({
    n: i + 1,
    lleno: i < sellos.length,
    fecha: sellos[i]?.fecha || null,
    venceEl: sellos[i]?.venceEl || null,
  }));
};

/** "3 de 5". */
export const progreso = (tarjeta) => `${(tarjeta?.sellos || []).length} de ${total(tarjeta)}`;

/** Una línea que resume la tarjeta. */
export const resumenTarjeta = (tarjeta) => {
  if (!tarjeta) return "";
  if (tarjeta.estado === "completa") {
    return tarjeta.premio?.reservado
      ? "Tu corte gratis está reservado para tu próximo turno."
      : "Tenés un corte gratis: se aplica solo cuando reservás un corte con tu cuenta.";
  }
  const faltan = total(tarjeta) - (tarjeta.sellos || []).length;
  return faltan === 1
    ? "Te falta 1 sello para el corte gratis."
    : `Te faltan ${faltan} sellos para el corte gratis.`;
};

/**
 * Anticipa el corte gratis en la confirmación de la reserva. Devuelve null si
 * no corresponde; si corresponde, `{ descuento }` con el precio del corte con
 * este barbero (o null si este barbero no lo tiene en su lista: el servidor
 * igual lo calcula). El número final lo decide el servidor.
 */
export const anticiparPremio = (tarjeta, elegidos, delBarbero) => {
  if (!premioDisponible(tarjeta)) return null;
  if (!elegidos.some((s) => s.incluyeCorte || s.esCortePremio)) return null;
  const totalElegido = elegidos.reduce((suma, s) => suma + (s.precio || 0), 0);
  const corte = (delBarbero || []).find((s) => s.esCortePremio);
  return { descuento: corte ? Math.min(corte.precio || 0, totalElegido) : null };
};

/** "12 de marzo". */
export const fechaCorta = (fecha) => {
  if (!fecha) return "";
  const dia = ParaguayDateUtil.toParaguayTime(fecha);
  return `${dia.date()} de ${MESES[dia.month()]}`;
};
