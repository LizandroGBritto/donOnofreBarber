const mongoose = require("mongoose");
const Tarjeta = require("../models/tarjeta.model");
const AgendaModel = require("../models/agenda.model");
const ServicioModel = require("../models/servicio.model");
const PreciosService = require("./precios.service");
const ParaguayDateUtil = require("../utils/paraguayDate");
const { momentoDelTurno } = require("./recordatorios.service");

/**
 * Único lugar que decide el estado de una tarjeta de sellos.
 *
 * La tarjeta se pone al día cada vez que se la lee (`tarjetaActiva`), en vez de
 * con un cron: los sellos vencidos se sacan, la del quinto sello se completa,
 * el premio vence y el canje se valida. Esto último importa porque un turno se
 * libera o se borra por más de diez caminos (cliente, panel, limpiezas del
 * admin): en lugar de avisar desde cada uno, acá se mira si el turno del canje
 * sigue siendo de este cliente.
 *
 * Todas las funciones reciben `ahora` (un moment de Asunción) para poder
 * probar los vencimientos sin esperar 90 días.
 */
const SELLOS_PARA_PREMIO = 5;
const VIGENCIA_DIAS = 90;

class ErrorTarjeta extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const venceEl = (fecha) =>
  ParaguayDateUtil.toParaguayTime(fecha).add(VIGENCIA_DIAS, "days");

/** El turno del canje sigue siendo del cliente y no se liberó. */
const canjeSigueEnPie = (turno, tarjeta) =>
  Boolean(turno) &&
  String(turno.cliente) === String(tarjeta.cliente) &&
  String(turno.premio?.tarjeta) === String(tarjeta._id) &&
  turno.estado !== "disponible";

/**
 * Un paso de puesta al día. Devuelve la tarjeta actualizada, o null si dejó de
 * estar activa (canjeada o vencida). Cada cambio va condicionado al estado que
 * se leyó: si otro pedido la cambió en el medio, el update no aplica y la
 * próxima lectura ve lo nuevo.
 */
const ponerAlDia = async (tarjeta, ahora) => {
  const limite = ahora.clone().subtract(VIGENCIA_DIAS, "days").toDate();

  if (tarjeta.estado === "abierta") {
    const vigentes = tarjeta.sellos.filter((s) => s.fecha > limite);
    if (vigentes.length !== tarjeta.sellos.length) {
      tarjeta =
        (await Tarjeta.findOneAndUpdate(
          { _id: tarjeta._id, estado: "abierta" },
          { $pull: { sellos: { fecha: { $lte: limite } } } },
          { new: true }
        )) || tarjeta;
    }
    if (tarjeta.estado === "abierta" && tarjeta.sellos.length >= SELLOS_PARA_PREMIO) {
      tarjeta =
        (await Tarjeta.findOneAndUpdate(
          { _id: tarjeta._id, estado: "abierta" },
          { $set: { estado: "completa", completadaEn: ahora.toDate() } },
          { new: true }
        )) || tarjeta;
    }
    return tarjeta;
  }

  if (tarjeta.estado !== "completa") return null;

  if (tarjeta.canjeTurno) {
    const turno = await AgendaModel.findById(tarjeta.canjeTurno)
      .select("cliente premio estado fecha hora")
      .lean();

    if (!canjeSigueEnPie(turno, tarjeta)) {
      // El turno del premio se liberó o se borró: el premio vuelve. Y se sigue
      // evaluando: si mientras tanto pasaron los 90 días, ahora vence.
      const liberada = await Tarjeta.findOneAndUpdate(
        { _id: tarjeta._id, estado: "completa", canjeTurno: tarjeta.canjeTurno },
        { $set: { canjeTurno: null } },
        { new: true }
      );
      return liberada ? ponerAlDia(liberada, ahora) : tarjeta;
    }

    if (!momentoDelTurno(turno).isAfter(ahora)) {
      await Tarjeta.updateOne(
        { _id: tarjeta._id, estado: "completa", canjeTurno: tarjeta.canjeTurno },
        { $set: { estado: "canjeada", activa: false, canjeadaEn: ahora.toDate() } }
      );
      return null;
    }

    // Canje pendiente: el premio no vence mientras haya un turno reservado con él.
    return tarjeta;
  }

  if (!venceEl(tarjeta.completadaEn).isAfter(ahora)) {
    await Tarjeta.updateOne(
      { _id: tarjeta._id, estado: "completa", canjeTurno: null },
      { $set: { estado: "vencida", activa: false, vencidaEn: ahora.toDate() } }
    );
    return null;
  }

  return tarjeta;
};

/**
 * La tarjeta en juego del cliente, al día. Si no tiene (o la última se canjeó
 * o venció), abre una nueva.
 */
const tarjetaActiva = async (clienteId, ahora = ParaguayDateUtil.now()) => {
  for (let intento = 0; intento < 5; intento++) {
    let tarjeta = await Tarjeta.findOne({ cliente: clienteId, activa: true });
    if (!tarjeta) {
      try {
        tarjeta = await Tarjeta.create({ cliente: clienteId });
      } catch (error) {
        // Otro pedido la creó en el medio: se lee esa.
        if (error?.code === 11000) continue;
        throw error;
      }
    }
    const alDia = await ponerAlDia(tarjeta, ahora);
    if (alDia && alDia.activa) return alDia;
  }
  throw new Error("No se pudo poner al día la tarjeta");
};

/** Lo que ve el cliente (y el panel) de su tarjeta. */
const resumen = (tarjeta) => {
  const completa = tarjeta.estado === "completa";
  return {
    estado: tarjeta.estado,
    sellosParaPremio: SELLOS_PARA_PREMIO,
    sellos: tarjeta.sellos
      .slice()
      .sort((a, b) => a.fecha - b.fecha)
      .map((s) => ({
        fecha: s.fecha,
        // Con la tarjeta completa los sellos ya no vencen: vence el premio.
        venceEl: completa ? null : venceEl(s.fecha).toDate(),
      })),
    premio: completa
      ? {
          venceEl: venceEl(tarjeta.completadaEn).toDate(),
          reservado: Boolean(tarjeta.canjeTurno),
        }
      : null,
  };
};

/**
 * Como `estadoDelCliente`, pero sin abrir una tarjeta si no tiene: para
 * listados del panel, que no deberían crear nada al mirar.
 */
const estadoSinCrear = async (clienteId, ahora = ParaguayDateUtil.now()) => {
  for (let intento = 0; intento < 5; intento++) {
    const tarjeta = await Tarjeta.findOne({ cliente: clienteId, activa: true });
    if (!tarjeta) return resumen({ estado: "abierta", sellos: [] });
    const alDia = await ponerAlDia(tarjeta, ahora);
    if (alDia && alDia.activa) return resumen(alDia);
  }
  return resumen({ estado: "abierta", sellos: [] });
};

/** Resumen de la tarjeta de un cliente, poniéndola al día. */
const estadoDelCliente = async (clienteId, ahora = ParaguayDateUtil.now()) =>
  resumen(await tarjetaActiva(clienteId, ahora));

/**
 * Sella un turno. Lo llama el panel con el turno ya autorizado
 * (requireTurnoPropio). Deja el turno en `completado`.
 */
const sellar = async (turnoId, usuario, ahora = ParaguayDateUtil.now()) => {
  if (!mongoose.Types.ObjectId.isValid(turnoId)) {
    throw new ErrorTarjeta(404, "Turno no encontrado");
  }
  const turno = await AgendaModel.findById(turnoId).lean();
  if (!turno) throw new ErrorTarjeta(404, "Turno no encontrado");
  if (!turno.cliente) {
    throw new ErrorTarjeta(409, "Este turno no tiene una cuenta de cliente: no suma sello");
  }
  if (turno.premio?.tarjeta) {
    throw new ErrorTarjeta(409, "Es el corte gratis de la tarjeta: no suma sello");
  }
  if (turno.estado === "disponible") {
    throw new ErrorTarjeta(409, "El turno está libre");
  }
  if (ParaguayDateUtil.startOfDay(turno.fecha).isAfter(ParaguayDateUtil.startOfDay(ahora))) {
    throw new ErrorTarjeta(409, "Solo se sella un turno de hoy o de un día anterior");
  }
  if (turno.selladoEn || (await Tarjeta.exists({ "sellos.turno": turno._id }))) {
    throw new ErrorTarjeta(409, "Este turno ya sumó su sello");
  }

  const tarjeta = await tarjetaActiva(turno.cliente, ahora);
  if (tarjeta.estado !== "abierta") {
    throw new ErrorTarjeta(409, "La tarjeta ya está completa: el próximo corte es gratis");
  }

  // El turno se reclama primero, condicionado: de dos pedidos juntos sobre el
  // mismo turno solo uno sigue. La marca queda aunque el sello venza después.
  const reclamado = await AgendaModel.updateOne(
    { _id: turno._id, selladoEn: null },
    { $set: { selladoEn: ahora.toDate() } }
  );
  if (reclamado.modifiedCount !== 1) {
    throw new ErrorTarjeta(409, "Este turno ya sumó su sello");
  }
  const soltarTurno = () =>
    AgendaModel.updateOne({ _id: turno._id }, { $set: { selladoEn: null } });

  let sellada;
  try {
    // Condicionado: sigue abierta, el turno no está y no hay ya 5 sellos. Si
    // dos pedidos llegan juntos con 4 sellos, solo uno entra.
    sellada = await Tarjeta.findOneAndUpdate(
      {
        _id: tarjeta._id,
        estado: "abierta",
        "sellos.turno": { $ne: turno._id },
        [`sellos.${SELLOS_PARA_PREMIO - 1}`]: { $exists: false },
      },
      {
        $push: {
          sellos: {
            turno: turno._id,
            barbero: turno.barbero || null,
            fecha: ahora.toDate(),
            otorgadoPor: usuario?._id || null,
          },
        },
      },
      { new: true }
    );
  } catch (error) {
    await soltarTurno();
    if (error?.code === 11000) throw new ErrorTarjeta(409, "Este turno ya sumó su sello");
    throw error;
  }
  if (!sellada) {
    await soltarTurno();
    throw new ErrorTarjeta(409, "La tarjeta cambió mientras se sellaba. Probá de nuevo.");
  }

  await AgendaModel.updateOne(
    { _id: turno._id },
    { $set: { estado: "completado", fechaCompletado: ahora.toDate() } }
  );

  // Con el quinto sello pasa a completa.
  const alDia = await ponerAlDia(sellada, ahora);
  return resumen(alDia || sellada);
};

/**
 * Si esta reserva lleva el corte gratis: la tarjeta tiene que estar completa y
 * sin otro canje pendiente, y la reserva traer un servicio que incluya corte.
 * Devuelve `{ tarjetaId, descuento }` o null. No reserva nada: eso lo hace
 * `reservarPremio` una vez reclamado el turno.
 *
 * El descuento es el precio del corte de premio con ESTE barbero, sin pasar
 * el total de la reserva.
 */
const planDePremio = async (
  clienteId,
  barberoId,
  serviciosResueltos,
  costoServicios,
  ahora = ParaguayDateUtil.now()
) => {
  const tarjeta = await tarjetaActiva(clienteId, ahora);
  if (tarjeta.estado !== "completa" || tarjeta.canjeTurno) return null;

  const ids = serviciosResueltos.map((s) => s.servicioId);
  const traeCorte = await ServicioModel.exists({
    _id: { $in: ids },
    $or: [{ incluyeCorte: true }, { esCortePremio: true }],
  });
  if (!traeCorte) return null;

  const corte = await ServicioModel.findOne({ esCortePremio: true }).lean();
  if (!corte) return null;

  const precio = await PreciosService.precioParaBarbero(barberoId, corte);
  const descuento = Math.max(0, Math.min(precio, costoServicios));
  if (descuento === 0) return null;
  return { tarjetaId: tarjeta._id, descuento };
};

/**
 * Ata el premio de la tarjeta a un turno ya reclamado. Condicionado a que siga
 * completa y sin canje: si dos reservas lo intentan a la vez, solo una gana.
 */
const reservarPremio = async (tarjetaId, turnoId) => {
  const resultado = await Tarjeta.updateOne(
    { _id: tarjetaId, estado: "completa", activa: true, canjeTurno: null },
    { $set: { canjeTurno: turnoId } }
  );
  return resultado.modifiedCount === 1;
};

/**
 * Datos del premio que se guardan en el turno. Sin plan, los vacía: la
 * reserva siempre los fija, así un turno reusado no hereda el premio de otro.
 */
const camposDePremio = (plan) => ({
  premio: plan
    ? { tarjeta: plan.tarjetaId, descuento: plan.descuento }
    : { tarjeta: null, descuento: 0 },
  descuento: plan ? plan.descuento : 0,
});

module.exports = {
  planDePremio,
  reservarPremio,
  camposDePremio,
  SELLOS_PARA_PREMIO,
  VIGENCIA_DIAS,
  ErrorTarjeta,
  tarjetaActiva,
  ponerAlDia,
  resumen,
  estadoDelCliente,
  estadoSinCrear,
  sellar,
};
