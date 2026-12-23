const mongoose = require("mongoose");
const Tarjeta = require("../models/tarjeta.model");
const Cliente = require("../models/cliente.model");
const Movimiento = require("../models/movimientoTarjeta.model");
const AgendaModel = require("../models/agenda.model");
const ServicioModel = require("../models/servicio.model");
const PreciosService = require("./precios.service");
const Programa = require("./programa.service");
const ParaguayDateUtil = require("../utils/paraguayDate");
const { textoPlano } = require("../utils/sanitizar");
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
 * Concurrencia: toda escritura sobre una tarjeta incrementa `__v`, y las que
 * reescriben los sellos van condicionadas al `__v` que se leyó. Si otro pedido
 * la cambió en el medio, el update no aplica y se relee (hasta REINTENTOS).
 *
 * Suspensión (`Cliente.tarjetaSuspendidaEn`): la tarjeta queda congelada. No se
 * pone al día (nada vence), no suma sellos ni canjea. Al reactivar, las fechas
 * se corren lo que duró la suspensión.
 *
 * Todas las funciones reciben `ahora` (un moment de Asunción) para poder
 * probar los vencimientos sin esperar 90 días.
 */
const SELLOS_PARA_PREMIO = 5;
const VIGENCIA_DIAS = 90;
const MAX_SELLOS_MANUALES = 5;
const REINTENTOS = 5;
const LARGO_NOTA = 120;
const LARGO_NOMBRES = 80;

class ErrorTarjeta extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const PAUSADA = "La tarjeta de sellos está pausada: no se dan sellos nuevos";
const SUSPENDIDA = "La tarjeta de este cliente está suspendida";

const venceEl = (fecha) =>
  ParaguayDateUtil.toParaguayTime(fecha).add(VIGENCIA_DIAS, "days");

const esId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));

/** El turno ya es un corte gratis (de la tarjeta o de la promo "dos amigos"). */
const esCorteGratis = (turno) =>
  Boolean(turno?.premio?.tarjeta) || turno?.premio?.origen === "dos_amigos";

/** Filtro para reclamar un turno que todavía no selló ni es corte gratis. */
const turnoSinSelloNiPremio = (turnoId) => ({
  _id: turnoId,
  selladoEn: null,
  "premio.tarjeta": null,
  "premio.origen": { $ne: "dos_amigos" },
});

/** El turno del canje sigue siendo del cliente y no se liberó. */
const canjeSigueEnPie = (turno, tarjeta) =>
  Boolean(turno) &&
  String(turno.cliente) === String(tarjeta.cliente) &&
  String(turno.premio?.tarjeta) === String(tarjeta._id) &&
  turno.estado !== "disponible";

const estaSuspendida = async (clienteId) => {
  const cliente = await Cliente.findById(clienteId).select("tarjetaSuspendidaEn").lean();
  return Boolean(cliente?.tarjetaSuspendidaEn);
};

/** Un sello como objeto plano, para reescribir los arreglos con `$set`. */
const plano = (sello) => {
  const s = typeof sello.toObject === "function" ? sello.toObject() : { ...sello };
  return {
    _id: s._id,
    origen: s.origen || "turno",
    turno: s.turno || null,
    barbero: s.barbero || null,
    fecha: s.fecha,
    otorgadoPor: s.otorgadoPor || null,
    nota: s.nota || "",
  };
};

/** El historial no decide nada: si falla al escribirse, la acción igual vale. */
const registrar = async ({ usuario, nota, ...datos }) => {
  try {
    await Movimiento.create({
      ...datos,
      usuario: usuario?._id || null,
      nota: textoPlano(nota, LARGO_NOTA),
    });
  } catch (error) {
    console.error("No se pudo registrar el movimiento de la tarjeta:", error);
  }
};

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
          { $pull: { sellos: { fecha: { $lte: limite } } }, $inc: { __v: 1 } },
          { new: true }
        )) || tarjeta;
    }
    if (tarjeta.estado === "abierta" && tarjeta.sellos.length >= SELLOS_PARA_PREMIO) {
      tarjeta =
        (await Tarjeta.findOneAndUpdate(
          { _id: tarjeta._id, estado: "abierta" },
          { $set: { estado: "completa", completadaEn: ahora.toDate() }, $inc: { __v: 1 } },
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
        { $set: { canjeTurno: null }, $inc: { __v: 1 } },
        { new: true }
      );
      return liberada ? ponerAlDia(liberada, ahora) : tarjeta;
    }

    if (!momentoDelTurno(turno).isAfter(ahora)) {
      await Tarjeta.updateOne(
        { _id: tarjeta._id, estado: "completa", canjeTurno: tarjeta.canjeTurno },
        {
          $set: { estado: "canjeada", activa: false, canjeadaEn: ahora.toDate() },
          $inc: { __v: 1 },
        }
      );
      return null;
    }

    // Canje pendiente: el premio no vence mientras haya un turno reservado con él.
    return tarjeta;
  }

  if (!venceEl(tarjeta.completadaEn).isAfter(ahora)) {
    await Tarjeta.updateOne(
      { _id: tarjeta._id, estado: "completa", canjeTurno: null },
      { $set: { estado: "vencida", activa: false, vencidaEn: ahora.toDate() }, $inc: { __v: 1 } }
    );
    return null;
  }

  return tarjeta;
};

/**
 * Abre una tarjeta nueva y le pasa los sellos que esperaban en el `arrastre`
 * de la anterior (con fecha de hoy: vencen a los 90 días de entrar en esta).
 * Si otro pedido la abrió en el medio, el índice único hace fallar el create
 * (11000) y la anterior no se toca.
 */
const abrirTarjeta = async (clienteId, ahora) => {
  const previa = await Tarjeta.findOne({
    cliente: clienteId,
    activa: false,
    "arrastre.0": { $exists: true },
  }).sort({ updatedAt: -1 });

  const llevados = (previa?.arrastre || []).map((s) => {
    const { _id, ...resto } = plano(s);
    return { ...resto, fecha: ahora.toDate() };
  });
  const sellos = llevados.slice(0, SELLOS_PARA_PREMIO);
  const completa = sellos.length >= SELLOS_PARA_PREMIO;

  const nueva = await Tarjeta.create({
    cliente: clienteId,
    sellos,
    arrastre: llevados.slice(SELLOS_PARA_PREMIO),
    estado: completa ? "completa" : "abierta",
    completadaEn: completa ? ahora.toDate() : null,
  });

  if (previa) {
    await Tarjeta.updateOne({ _id: previa._id }, { $set: { arrastre: [] }, $inc: { __v: 1 } });
  }
  return nueva;
};

/**
 * La tarjeta en juego del cliente, al día. Si no tiene (o la última se canjeó
 * o venció), abre una nueva. Suspendida, se devuelve tal cual: congelada.
 */
const tarjetaActiva = async (clienteId, ahora = ParaguayDateUtil.now(), opciones = {}) => {
  const suspendida = opciones.suspendida ?? (await estaSuspendida(clienteId));
  for (let intento = 0; intento < REINTENTOS; intento++) {
    let tarjeta = await Tarjeta.findOne({ cliente: clienteId, activa: true });
    if (!tarjeta) {
      try {
        tarjeta = await abrirTarjeta(clienteId, ahora);
      } catch (error) {
        // Otro pedido la creó en el medio: se lee esa.
        if (error?.code === 11000) continue;
        throw error;
      }
    }
    if (suspendida) return tarjeta;
    const alDia = await ponerAlDia(tarjeta, ahora);
    if (alDia && alDia.activa) return alDia;
  }
  throw new Error("No se pudo poner al día la tarjeta");
};

/**
 * Lo que ve el cliente (y el panel) de su tarjeta. `paraPanel` suma las notas
 * de cada sello ("Trajo a: …") y el detalle de los que esperan, que escribe el
 * local.
 */
const resumen = (tarjeta, opciones = {}) => {
  const completa = tarjeta.estado === "completa";
  const suspendida = Boolean(opciones.suspendida);
  return {
    estado: tarjeta.estado,
    suspendida,
    sellosParaPremio: SELLOS_PARA_PREMIO,
    sellos: (tarjeta.sellos || [])
      .slice()
      .sort((a, b) => a.fecha - b.fecha)
      .map((s) => ({
        _id: s._id ? String(s._id) : undefined,
        origen: s.origen || "turno",
        fecha: s.fecha,
        // Con la tarjeta completa (o suspendida) los sellos no vencen.
        venceEl: completa || suspendida ? null : venceEl(s.fecha).toDate(),
        ...(opciones.paraPanel ? { nota: s.nota || "" } : {}),
      })),
    // Sellos ganados que esperan la tarjeta siguiente.
    enEspera: (tarjeta.arrastre || []).length,
    ...(opciones.paraPanel
      ? {
          arrastre: (tarjeta.arrastre || []).map((s) => ({
            _id: String(s._id),
            origen: s.origen || "turno",
            fecha: s.fecha,
            nota: s.nota || "",
          })),
        }
      : {}),
    premio: completa
      ? {
          venceEl: suspendida ? null : venceEl(tarjeta.completadaEn).toDate(),
          reservado: Boolean(tarjeta.canjeTurno),
        }
      : null,
  };
};

/**
 * Como `estadoDelCliente`, pero sin abrir una tarjeta si no tiene: para
 * listados del panel, que no deberían crear nada al mirar.
 */
const estadoSinCrear = async (clienteId, ahora = ParaguayDateUtil.now(), opciones = {}) => {
  const suspendida = await estaSuspendida(clienteId);
  const vacia = () => resumen({ estado: "abierta", sellos: [] }, { ...opciones, suspendida });
  for (let intento = 0; intento < REINTENTOS; intento++) {
    const tarjeta = await Tarjeta.findOne({ cliente: clienteId, activa: true });
    if (!tarjeta) return vacia();
    if (suspendida) return resumen(tarjeta, { ...opciones, suspendida });
    const alDia = await ponerAlDia(tarjeta, ahora);
    if (alDia && alDia.activa) return resumen(alDia, opciones);
  }
  return vacia();
};

/** Resumen de la tarjeta de un cliente, poniéndola al día. */
const estadoDelCliente = async (clienteId, ahora = ParaguayDateUtil.now(), opciones = {}) => {
  const suspendida = await estaSuspendida(clienteId);
  return resumen(await tarjetaActiva(clienteId, ahora, { suspendida }), {
    ...opciones,
    suspendida,
  });
};

/**
 * Suma sellos a la tarjeta activa. Lo que entra va a `sellos`; lo que sobra,
 * al `arrastre` (pasa a la tarjeta siguiente). Si llega a 5, se completa en la
 * misma escritura. Con la tarjeta ya completa, todo va al arrastre.
 */
const agregarSellos = async (clienteId, nuevos, ahora) => {
  for (let intento = 0; intento < REINTENTOS; intento++) {
    const tarjeta = await tarjetaActiva(clienteId, ahora, { suspendida: false });
    let update;
    if (tarjeta.estado === "abierta") {
      const caben = Math.max(0, SELLOS_PARA_PREMIO - tarjeta.sellos.length);
      const entran = nuevos.slice(0, caben);
      update = {
        $push: {
          sellos: { $each: entran },
          arrastre: { $each: nuevos.slice(caben) },
        },
        $inc: { __v: 1 },
      };
      if (tarjeta.sellos.length + entran.length >= SELLOS_PARA_PREMIO) {
        update.$set = { estado: "completa", completadaEn: ahora.toDate() };
      }
    } else {
      update = { $push: { arrastre: { $each: nuevos } }, $inc: { __v: 1 } };
    }
    const escrita = await Tarjeta.findOneAndUpdate(
      { _id: tarjeta._id, __v: tarjeta.__v, activa: true },
      update,
      { new: true }
    );
    if (escrita) return escrita;
  }
  throw new ErrorTarjeta(409, "La tarjeta cambió mientras se sellaba. Probá de nuevo.");
};

/**
 * El turno puede recibir un sello o una promo: existe, tiene cuenta, no está
 * libre, no es de un día futuro, no selló y no es un corte gratis.
 */
const turnoParaSellar = async (turnoId, ahora) => {
  if (!esId(turnoId)) throw new ErrorTarjeta(404, "Turno no encontrado");
  const turno = await AgendaModel.findById(turnoId).lean();
  if (!turno) throw new ErrorTarjeta(404, "Turno no encontrado");
  if (!turno.cliente) {
    throw new ErrorTarjeta(409, "Este turno no tiene una cuenta de cliente: asociale una primero");
  }
  if (esCorteGratis(turno)) {
    throw new ErrorTarjeta(409, "Es un corte gratis: no suma sello");
  }
  if (turno.estado === "disponible") {
    throw new ErrorTarjeta(409, "El turno está libre");
  }
  if (ParaguayDateUtil.startOfDay(turno.fecha).isAfter(ParaguayDateUtil.startOfDay(ahora))) {
    throw new ErrorTarjeta(409, "Solo se sella un turno de hoy o de un día anterior");
  }
  if (turno.selladoEn) {
    throw new ErrorTarjeta(409, "Este turno ya sumó su sello");
  }
  return turno;
};

/**
 * Sella un turno. Lo llama el panel con el turno ya autorizado
 * (requireTurnoPropio). Deja el turno en `completado`.
 *
 * `promo: "amigo"`: "Trajo un amigo". La visita suma 2 sellos en lugar de 1
 * (no se acumulan) y queda anotado a quién trajo (`trajoA`, obligatorio).
 */
const sellar = async (turnoId, usuario, ahora = ParaguayDateUtil.now(), opciones = {}) => {
  const promoAmigo = opciones.promo === "amigo";
  const trajoA = textoPlano(opciones.trajoA, LARGO_NOMBRES);
  if (opciones.promo && !promoAmigo) throw new ErrorTarjeta(400, "Promoción desconocida");
  if (promoAmigo && trajoA.length < 2) throw new ErrorTarjeta(400, "Anotá a quién trajo");

  const programa = await Programa.programa();
  if (!programa.activo) throw new ErrorTarjeta(409, PAUSADA);
  if (promoAmigo && !programa.promociones.amigo) {
    throw new ErrorTarjeta(409, "La promo «Trajo un amigo» no está activa");
  }

  const turno = await turnoParaSellar(turnoId, ahora);
  if (await estaSuspendida(turno.cliente)) throw new ErrorTarjeta(409, SUSPENDIDA);

  // El turno se reclama primero, condicionado: de dos pedidos juntos sobre el
  // mismo turno (o un sello y un corte gratis) solo uno sigue. La marca queda
  // aunque el sello venza después.
  const reclamado = await AgendaModel.updateOne(turnoSinSelloNiPremio(turno._id), {
    $set: { selladoEn: ahora.toDate() },
  });
  if (reclamado.modifiedCount !== 1) {
    throw new ErrorTarjeta(409, "Este turno ya sumó su sello");
  }

  const cantidad = promoAmigo ? 2 : 1;
  const nota = promoAmigo ? `Trajo a: ${trajoA}` : "";
  const nuevos = Array.from({ length: cantidad }, () => ({
    origen: promoAmigo ? "promo_amigo" : "turno",
    turno: turno._id,
    barbero: turno.barbero || null,
    fecha: ahora.toDate(),
    otorgadoPor: usuario?._id || null,
    nota,
  }));

  let sellada;
  try {
    sellada = await agregarSellos(turno.cliente, nuevos, ahora);
  } catch (error) {
    await AgendaModel.updateOne({ _id: turno._id }, { $set: { selladoEn: null } });
    throw error;
  }

  await AgendaModel.updateOne(
    { _id: turno._id },
    { $set: { estado: "completado", fechaCompletado: ahora.toDate() } }
  );
  await registrar({
    cliente: turno.cliente,
    tarjeta: sellada._id,
    turno: turno._id,
    tipo: promoAmigo ? "promo_amigo" : "sello",
    cantidad,
    usuario,
    nota,
    fecha: ahora.toDate(),
  });

  return resumen(sellada);
};

/**
 * "Vino con dos amigos": el corte de esa misma visita es gratis. Se descuenta
 * el precio del corte de premio con el barbero del turno (sin pasar el total)
 * y, como todo corte gratis, el turno no suma sello. Deja el turno en
 * `completado`. No toca la tarjeta.
 */
const corteDosAmigos = async (turnoId, usuario, ahora = ParaguayDateUtil.now(), opciones = {}) => {
  const vinoCon = textoPlano(opciones.vinoCon, LARGO_NOMBRES);
  if (vinoCon.length < 2) throw new ErrorTarjeta(400, "Anotá con quiénes vino");

  const programa = await Programa.programa();
  if (!programa.activo) throw new ErrorTarjeta(409, PAUSADA);
  if (!programa.promociones.dosAmigos) {
    throw new ErrorTarjeta(409, "La promo «Vino con dos amigos» no está activa");
  }

  const turno = await turnoParaSellar(turnoId, ahora);
  if (await estaSuspendida(turno.cliente)) throw new ErrorTarjeta(409, SUSPENDIDA);

  const ids = (turno.servicios || []).map((s) => s.servicioId).filter(Boolean);
  const traeCorte = await ServicioModel.exists({
    _id: { $in: ids },
    $or: [{ incluyeCorte: true }, { esCortePremio: true }],
  });
  // Sin el corte de premio marcado, ningún turno califica: que el mensaje lo
  // diga, en lugar de culpar al turno.
  const corte = await ServicioModel.findOne({ esCortePremio: true }).lean();
  if (!corte) {
    throw new ErrorTarjeta(
      409,
      "Ningún servicio está marcado como «corte de premio»: marcalo en Servicios"
    );
  }
  if (!traeCorte) throw new ErrorTarjeta(409, "El turno no incluye un corte");

  const costoServicios = (turno.servicios || []).reduce((t, s) => t + (s.precio || 0), 0);
  const precio = await PreciosService.precioParaBarbero(turno.barbero, corte);
  const descuento = Math.max(0, Math.min(precio, costoServicios));
  if (descuento === 0) throw new ErrorTarjeta(409, "El turno no tiene un precio para descontar");

  const aplicado = await AgendaModel.updateOne(turnoSinSelloNiPremio(turno._id), {
    $set: {
      premio: { origen: "dos_amigos", tarjeta: null, descuento },
      descuento,
      costoServicios,
      costoTotal: costoServicios - descuento,
      estado: "completado",
      fechaCompletado: ahora.toDate(),
    },
  });
  if (aplicado.modifiedCount !== 1) {
    throw new ErrorTarjeta(409, "Este turno ya sumó su sello o ya es un corte gratis");
  }

  const activa = await Tarjeta.findOne({ cliente: turno.cliente, activa: true })
    .select("_id")
    .lean();
  await registrar({
    cliente: turno.cliente,
    tarjeta: activa?._id || null,
    turno: turno._id,
    tipo: "promo_dos_amigos",
    descuento,
    usuario,
    nota: `Vino con: ${vinoCon}`,
    fecha: ahora.toDate(),
  });

  return { descuento, costoTotal: costoServicios - descuento };
};

const clienteExistente = async (clienteId) => {
  if (!esId(clienteId)) throw new ErrorTarjeta(404, "Cliente no encontrado");
  const cliente = await Cliente.findById(clienteId).select("tarjetaSuspendidaEn").lean();
  if (!cliente) throw new ErrorTarjeta(404, "Cliente no encontrado");
  return cliente;
};

/** Sellos cargados a mano desde el panel (sin turno). */
const sumarManual = async (clienteId, cantidad, usuario, nota, ahora = ParaguayDateUtil.now()) => {
  const n = Number(cantidad);
  if (!Number.isInteger(n) || n < 1 || n > MAX_SELLOS_MANUALES) {
    throw new ErrorTarjeta(400, `La cantidad va de 1 a ${MAX_SELLOS_MANUALES}`);
  }
  const cliente = await clienteExistente(clienteId);
  const programa = await Programa.programa();
  if (!programa.activo) throw new ErrorTarjeta(409, PAUSADA);
  if (cliente.tarjetaSuspendidaEn) throw new ErrorTarjeta(409, SUSPENDIDA);

  const texto = textoPlano(nota, LARGO_NOTA);
  const nuevos = Array.from({ length: n }, () => ({
    origen: "manual",
    turno: null,
    barbero: null,
    fecha: ahora.toDate(),
    otorgadoPor: usuario?._id || null,
    nota: texto,
  }));
  const tarjeta = await agregarSellos(clienteId, nuevos, ahora);
  await registrar({
    cliente: clienteId,
    tarjeta: tarjeta._id,
    tipo: "sello_manual",
    cantidad: n,
    usuario,
    nota: texto,
    fecha: ahora.toDate(),
  });
  return resumen(tarjeta, { paraPanel: true });
};

/**
 * Quita un sello puntual (de la tarjeta o del arrastre). De una tarjeta
 * completa solo si el corte gratis no está reservado en un turno: vuelve a
 * abierta, salvo que haya un sello en espera que ocupe el lugar. Al volver a
 * abierta, los sellos retoman su vencimiento sin contar el tiempo que estuvo
 * completa (en ese tiempo no vencían).
 */
const quitarSello = async (clienteId, selloId, usuario, nota, ahora = ParaguayDateUtil.now()) => {
  const cliente = await clienteExistente(clienteId);
  if (!esId(selloId)) throw new ErrorTarjeta(404, "Ese sello no está en la tarjeta");
  const suspendida = Boolean(cliente.tarjetaSuspendidaEn);

  for (let intento = 0; intento < REINTENTOS; intento++) {
    const tarjeta = await tarjetaActiva(clienteId, ahora, { suspendida });
    const esEste = (s) => String(s._id) === String(selloId);
    let sellos = tarjeta.sellos.map(plano);
    let arrastre = tarjeta.arrastre.map(plano);
    let estado = tarjeta.estado;
    let completadaEn = tarjeta.completadaEn;

    if (arrastre.some(esEste)) {
      arrastre = arrastre.filter((s) => !esEste(s));
    } else if (sellos.some(esEste)) {
      if (estado === "completa" && tarjeta.canjeTurno) {
        throw new ErrorTarjeta(
          409,
          "El corte gratis ya está reservado en un turno: no se puede quitar un sello"
        );
      }
      sellos = sellos.filter((s) => !esEste(s));
      if (estado === "completa") {
        if (arrastre.length) {
          sellos.push({ ...arrastre[0], fecha: ahora.toDate() });
          arrastre = arrastre.slice(1);
        } else {
          const congelada = Math.max(0, ahora.valueOf() - new Date(completadaEn).valueOf());
          sellos = sellos.map((s) => ({
            ...s,
            fecha: new Date(new Date(s.fecha).valueOf() + congelada),
          }));
          estado = "abierta";
          completadaEn = null;
        }
      }
    } else {
      throw new ErrorTarjeta(404, "Ese sello no está en la tarjeta");
    }

    const escrita = await Tarjeta.findOneAndUpdate(
      { _id: tarjeta._id, __v: tarjeta.__v, activa: true },
      { $set: { sellos, arrastre, estado, completadaEn }, $inc: { __v: 1 } },
      { new: true }
    );
    if (escrita) {
      await registrar({
        cliente: clienteId,
        tarjeta: tarjeta._id,
        tipo: "sello_quitado",
        cantidad: -1,
        usuario,
        nota,
        fecha: ahora.toDate(),
      });
      return resumen(escrita, { paraPanel: true, suspendida });
    }
  }
  throw new ErrorTarjeta(409, "La tarjeta cambió mientras se editaba. Probá de nuevo.");
};

/**
 * Suspende la tarjeta: primero se la pone al día (lo vencido hasta hoy vence),
 * después se congela.
 */
const suspender = async (clienteId, usuario, nota, ahora = ParaguayDateUtil.now()) => {
  const cliente = await clienteExistente(clienteId);
  if (cliente.tarjetaSuspendidaEn) throw new ErrorTarjeta(409, "La tarjeta ya está suspendida");
  const tarjeta = await tarjetaActiva(clienteId, ahora, { suspendida: false });
  const marcado = await Cliente.updateOne(
    { _id: clienteId, tarjetaSuspendidaEn: null },
    { $set: { tarjetaSuspendidaEn: ahora.toDate() } }
  );
  if (marcado.modifiedCount !== 1) throw new ErrorTarjeta(409, "La tarjeta ya está suspendida");
  await registrar({
    cliente: clienteId,
    tarjeta: tarjeta._id,
    tipo: "suspendida",
    usuario,
    nota,
    fecha: ahora.toDate(),
  });
  return estadoDelCliente(clienteId, ahora, { paraPanel: true });
};

/**
 * Reactiva la tarjeta y corre sus fechas lo que duró la suspensión, así nada
 * venció mientras estuvo congelada.
 */
const reactivar = async (clienteId, usuario, nota, ahora = ParaguayDateUtil.now()) => {
  const cliente = await clienteExistente(clienteId);
  const desde = cliente.tarjetaSuspendidaEn;
  if (!desde) throw new ErrorTarjeta(409, "La tarjeta no está suspendida");

  // Se corren las fechas mientras sigue suspendida (nadie más la pone al día)
  // y recién después se levanta la marca. El reclamo evita que dos pedidos
  // juntos (un doble clic) corran las fechas dos veces; si uno quedó colgado,
  // vence al minuto.
  const duracion = Math.max(0, ahora.valueOf() - new Date(desde).valueOf());
  const correr = (fecha) => (fecha ? new Date(new Date(fecha).valueOf() + duracion) : fecha);

  const reclamado = await Cliente.updateOne(
    {
      _id: clienteId,
      tarjetaSuspendidaEn: desde,
      $or: [
        { tarjetaReactivandoEn: null },
        { tarjetaReactivandoEn: { $lt: ahora.clone().subtract(1, "minute").toDate() } },
      ],
    },
    { $set: { tarjetaReactivandoEn: ahora.toDate() } }
  );
  if (reclamado.modifiedCount !== 1) {
    throw new ErrorTarjeta(409, "La tarjeta ya se está reactivando");
  }

  let tarjetaId = null;
  for (let intento = 0; intento < REINTENTOS; intento++) {
    const tarjeta = await Tarjeta.findOne({ cliente: clienteId, activa: true });
    if (!tarjeta) break;
    tarjetaId = tarjeta._id;
    const escrita = await Tarjeta.updateOne(
      { _id: tarjeta._id, __v: tarjeta.__v },
      {
        $set: {
          sellos: tarjeta.sellos.map((s) => ({ ...plano(s), fecha: correr(s.fecha) })),
          arrastre: tarjeta.arrastre.map((s) => ({ ...plano(s), fecha: correr(s.fecha) })),
          completadaEn: correr(tarjeta.completadaEn),
        },
        $inc: { __v: 1 },
      }
    );
    if (escrita.modifiedCount === 1) break;
  }

  await Cliente.updateOne(
    { _id: clienteId, tarjetaSuspendidaEn: desde },
    { $set: { tarjetaSuspendidaEn: null, tarjetaReactivandoEn: null } }
  );

  await registrar({
    cliente: clienteId,
    tarjeta: tarjetaId,
    tipo: "reactivada",
    usuario,
    nota,
    fecha: ahora.toDate(),
  });
  return estadoDelCliente(clienteId, ahora, { paraPanel: true });
};

/**
 * Asocia una cuenta a un turno reservado sin ella (el cliente reservó sin
 * entrar a su cuenta). Desde el panel, con el cliente presente. No reasigna un
 * turno que ya tiene cuenta ni cambia el nombre o el celular del turno.
 */
const asociarCliente = async (turnoId, clienteId, usuario, ahora = ParaguayDateUtil.now()) => {
  if (!esId(turnoId)) throw new ErrorTarjeta(404, "Turno no encontrado");
  await clienteExistente(clienteId);
  const turno = await AgendaModel.findById(turnoId).select("cliente estado").lean();
  if (!turno) throw new ErrorTarjeta(404, "Turno no encontrado");
  if (turno.estado === "disponible") throw new ErrorTarjeta(409, "El turno está libre");
  if (turno.cliente) {
    throw new ErrorTarjeta(
      409,
      String(turno.cliente) === String(clienteId)
        ? "El turno ya está asociado a esta cuenta"
        : "El turno ya está asociado a otra cuenta"
    );
  }
  const asociado = await AgendaModel.updateOne(
    { _id: turnoId, cliente: null, estado: { $ne: "disponible" } },
    { $set: { cliente: clienteId } }
  );
  if (asociado.modifiedCount !== 1) {
    throw new ErrorTarjeta(409, "El turno cambió mientras se asociaba. Probá de nuevo.");
  }
  await registrar({
    cliente: clienteId,
    turno: turnoId,
    tipo: "asociar_cuenta",
    usuario,
    fecha: ahora.toDate(),
  });
  return { turnoId: String(turnoId), cliente: String(clienteId) };
};

/**
 * Si esta reserva lleva el corte gratis: la tarjeta tiene que estar completa y
 * sin otro canje pendiente, y la reserva traer un servicio que incluya corte.
 * Devuelve `{ tarjetaId, descuento }` o null. No reserva nada: eso lo hace
 * `reservarPremio` una vez reclamado el turno.
 *
 * El descuento es el precio del corte de premio con ESTE barbero, sin pasar
 * el total de la reserva. Con el programa apagado el premio ganado se respeta;
 * con la tarjeta suspendida, no.
 */
const planDePremio = async (
  clienteId,
  barberoId,
  serviciosResueltos,
  costoServicios,
  ahora = ParaguayDateUtil.now()
) => {
  if (await estaSuspendida(clienteId)) return null;
  const tarjeta = await tarjetaActiva(clienteId, ahora, { suspendida: false });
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
    { $set: { canjeTurno: turnoId }, $inc: { __v: 1 } }
  );
  return resultado.modifiedCount === 1;
};

/**
 * Datos del premio que se guardan en el turno. Sin plan, los vacía: la
 * reserva siempre los fija, así un turno reusado no hereda el premio de otro.
 */
const camposDePremio = (plan) => ({
  premio: plan
    ? { origen: "tarjeta", tarjeta: plan.tarjetaId, descuento: plan.descuento }
    : { origen: null, tarjeta: null, descuento: 0 },
  descuento: plan ? plan.descuento : 0,
});

module.exports = {
  planDePremio,
  reservarPremio,
  camposDePremio,
  SELLOS_PARA_PREMIO,
  VIGENCIA_DIAS,
  MAX_SELLOS_MANUALES,
  ErrorTarjeta,
  esCorteGratis,
  estaSuspendida,
  tarjetaActiva,
  ponerAlDia,
  resumen,
  estadoDelCliente,
  estadoSinCrear,
  sellar,
  corteDosAmigos,
  sumarManual,
  quitarSello,
  suspender,
  reactivar,
  asociarCliente,
};
