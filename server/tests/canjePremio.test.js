/**
 * Tarjeta de sellos en la reserva (Sprint 3): el turno queda a nombre de la
 * cuenta, el corte gratis se aplica solo, vuelve si el turno se libera y el
 * turno recién reservado se vincula con su editToken.
 */
const request = require("supertest");
const app = require("../app");
const AgendaModel = require("../models/agenda.model");
const BarberoModel = require("../models/barbero.model");
const ServicioModel = require("../models/servicio.model");
const PrecioBarberoModel = require("../models/precioBarbero.model");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const TarjetaService = require("../services/tarjeta.service");
const ParaguayDateUtil = require("../utils/paraguayDate");
const { usuarioConSesion } = require("./helpers/auth");

const FUTURA = ParaguayDateUtil.now().add(7, "days").format("YYYY-MM-DD");
const inicioDia = (dia) => new Date(`${dia}T03:00:00.000Z`);

const crearBarbero = (nombre = "Barbero Test") =>
  BarberoModel.create({ nombre, descripcion: "Barbero de prueba", foto: "foto.webp" });

const crearCatalogo = async () => ({
  corte: await ServicioModel.create({
    nombre: "Corte más asesoramiento",
    precio: 50000,
    esCortePremio: true,
    incluyeCorte: true,
  }),
  combo: await ServicioModel.create({ nombre: "Combo corte y barba", precio: 80000, incluyeCorte: true }),
  ceja: await ServicioModel.create({ nombre: "Ceja", precio: 20000 }),
});

const crearTurno = (barbero, { hora = "10:00", ...extra } = {}) =>
  AgendaModel.create({
    fecha: inicioDia(FUTURA),
    hora,
    diaSemana: "martes",
    barbero: barbero._id,
    nombreBarbero: barbero.nombre,
    estado: "disponible",
    ...extra,
  });

const registrar = async (email = "ana@gmail.com", turno) => {
  const res = await request(app)
    .post("/api/clientes/registro")
    .send({ nombre: "Ana Pérez", email, password: "clave-segura", ...(turno ? { turno } : {}) });
  return {
    res,
    cliente: await Cliente.findOne({ email }),
    cookie: (res.headers["set-cookie"] || []).find((c) => c.startsWith("clientetoken=")),
  };
};

/** Tarjeta completa hoy, con 5 sellos de turnos ficticios. */
const completarTarjeta = (cliente) =>
  Tarjeta.create({
    cliente: cliente._id,
    estado: "completa",
    completadaEn: new Date(),
    sellos: Array.from({ length: 5 }, () => ({
      turno: new AgendaModel()._id,
      fecha: new Date(),
    })),
  });

const reservar = ({ barbero, servicios, cookie, hora = "10:00", numero = "0981123456", extra = {} }) => {
  const pedido = request(app)
    .post("/api/agenda/reservar-con-barbero")
    .send({
      fecha: FUTURA,
      hora,
      barberoId: String(barbero._id),
      nombreCliente: "Ana Perez",
      numeroCliente: numero,
      servicioIds: servicios.map((s) => String(s._id)),
      ...extra,
    });
  return cookie ? pedido.set("Cookie", cookie) : pedido;
};

beforeAll(async () => {
  await AgendaModel.init();
  await Tarjeta.init();
});

describe("reserva con cuenta de cliente", () => {
  it("con la sesión iniciada el turno nace a nombre de la cuenta", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    const turno = await crearTurno(barbero);
    const { cliente, cookie } = await registrar();

    const res = await reservar({ barbero, servicios: [corte], cookie });

    expect(res.status).toBe(200);
    expect(String((await AgendaModel.findById(turno._id)).cliente)).toBe(String(cliente._id));
    expect(res.body.tarjeta).toMatchObject({ estado: "abierta" });
    expect(res.body.premioAplicado).toBe(false);
  });

  it("sin sesión, igual que siempre: sin cuenta y sin tarjeta", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    const turno = await crearTurno(barbero);

    const res = await reservar({ barbero, servicios: [corte] });

    expect(res.status).toBe(200);
    expect((await AgendaModel.findById(turno._id)).cliente).toBeNull();
    expect(res.body.tarjeta).toBeNull();
  });

  it("el cuerpo del pedido no puede fijar cliente, premio ni descuento", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    const turno = await crearTurno(barbero);
    const { cliente } = await registrar();

    await reservar({
      barbero,
      servicios: [corte],
      extra: {
        cliente: String(cliente._id),
        premio: { tarjeta: String(cliente._id), descuento: 50000 },
        descuento: 50000,
        costoTotal: 0,
      },
    });

    const guardado = await AgendaModel.findById(turno._id).lean();
    expect(guardado.cliente).toBeNull();
    expect(guardado.premio.tarjeta).toBeNull();
    expect(guardado.descuento).toBe(0);
    expect(guardado.costoTotal).toBe(50000);
  });

  it("la cuenta se queda con el celular del último turno, para precargarlo", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    await crearTurno(barbero, { hora: "10:00" });
    await crearTurno(barbero, { hora: "16:00" });
    const { cliente, cookie } = await registrar();

    const primera = await reservar({ barbero, servicios: [corte], cookie, numero: "0981 111 222" });
    expect(primera.status).toBe(200);
    expect(primera.body.celularDeCuenta).toBe("0981111222");
    expect((await Cliente.findById(cliente._id)).celular).toBe("0981111222");

    const segunda = await reservar({ barbero, servicios: [corte], cookie, hora: "16:00", numero: "0982 333 444" });
    expect(segunda.status).toBe(200);
    expect((await Cliente.findById(cliente._id)).celular).toBe("0982333444");
    const me = await request(app).get("/api/clientes/me").set("Cookie", cookie);
    expect(me.body.cliente.celular).toBe("0982333444");
  });

  it("sin sesión no toca ninguna cuenta", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    await crearTurno(barbero);
    const { cliente } = await registrar();
    await Cliente.updateOne({ _id: cliente._id }, { celular: "0981000000" });

    const res = await reservar({ barbero, servicios: [corte], numero: "0985 555 666" });
    expect(res.status).toBe(200);
    expect(res.body.celularDeCuenta).toBeNull();
    expect((await Cliente.findById(cliente._id)).celular).toBe("0981000000");
  });
});

describe("canje automático del corte gratis", () => {
  it("tarjeta completa y corte: el corte sale gratis y el premio queda reservado", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    const turno = await crearTurno(barbero);
    const { cliente, cookie } = await registrar();
    const tarjeta = await completarTarjeta(cliente);

    const res = await reservar({ barbero, servicios: [corte], cookie });

    expect(res.status).toBe(200);
    expect(res.body.premioAplicado).toBe(true);
    expect(res.body.turno).toMatchObject({ costoServicios: 50000, descuento: 50000, costoTotal: 0 });
    expect(res.body.tarjeta.premio).toMatchObject({ reservado: true });

    const guardada = await Tarjeta.findById(tarjeta._id);
    expect(String(guardada.canjeTurno)).toBe(String(turno._id));
  });

  it("con un combo se descuenta el precio del corte de ESE barbero", async () => {
    const barbero = await crearBarbero();
    const { corte, combo } = await crearCatalogo();
    await PrecioBarberoModel.create({ barbero: barbero._id, servicio: corte._id, precio: 60000, activo: true });
    await crearTurno(barbero);
    const { cliente, cookie } = await registrar();
    await completarTarjeta(cliente);

    const res = await reservar({ barbero, servicios: [combo], cookie });

    expect(res.body.premioAplicado).toBe(true);
    expect(res.body.turno).toMatchObject({ costoServicios: 80000, descuento: 60000, costoTotal: 20000 });
  });

  it("solo ceja: no se aplica y el premio queda guardado", async () => {
    const barbero = await crearBarbero();
    const { ceja } = await crearCatalogo();
    await crearTurno(barbero);
    const { cliente, cookie } = await registrar();
    const tarjeta = await completarTarjeta(cliente);

    const res = await reservar({ barbero, servicios: [ceja], cookie });

    expect(res.body.premioAplicado).toBe(false);
    expect(res.body.turno).toMatchObject({ descuento: 0, costoTotal: 20000 });
    const guardada = await Tarjeta.findById(tarjeta._id);
    expect(guardada).toMatchObject({ estado: "completa", canjeTurno: null });
  });

  it("con la tarjeta abierta no hay descuento", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    await crearTurno(barbero);
    const { cookie } = await registrar();

    const res = await reservar({ barbero, servicios: [corte], cookie });
    expect(res.body.turno).toMatchObject({ descuento: 0, costoTotal: 50000 });
  });

  it("dos reservas a la vez con la misma tarjeta: solo una lleva el premio", async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    await crearTurno(barbero, { hora: "10:00" });
    await crearTurno(barbero, { hora: "11:00" });
    const { cliente, cookie } = await registrar();
    await completarTarjeta(cliente);

    // Distinto celular: la regla de un turno abierto por celular no interfiere.
    const respuestas = await Promise.all([
      reservar({ barbero, servicios: [corte], cookie, hora: "10:00", numero: "0981123456" }),
      reservar({ barbero, servicios: [corte], cookie, hora: "11:00", numero: "0982654321" }),
    ]);

    expect(respuestas.map((r) => r.status)).toEqual([200, 200]);
    expect(respuestas.map((r) => r.body.premioAplicado).sort()).toEqual([false, true]);
    const conPremio = await AgendaModel.countDocuments({ "premio.tarjeta": { $ne: null } });
    expect(conPremio).toBe(1);
    const sinPremio = respuestas.find((r) => !r.body.premioAplicado);
    expect(sinPremio.body.turno).toMatchObject({ descuento: 0, costoTotal: 50000 });
  });
});

describe("el premio vuelve si el turno canjeado se libera", () => {
  const reservarConPremio = async () => {
    const barbero = await crearBarbero();
    const catalogo = await crearCatalogo();
    await crearTurno(barbero);
    const { cliente, cookie } = await registrar();
    const tarjeta = await completarTarjeta(cliente);
    const res = await reservar({ barbero, servicios: [catalogo.corte], cookie });
    expect(res.body.premioAplicado).toBe(true);
    return { barbero, catalogo, cliente, cookie, tarjeta, turno: res.body.turno };
  };

  const premioDisponible = async (cliente) => {
    const estado = await TarjetaService.estadoDelCliente(cliente._id);
    return estado.estado === "completa" && estado.premio.reservado === false;
  };

  it("liberado por el cliente con su enlace", async () => {
    const { cliente, turno } = await reservarConPremio();

    const res = await request(app)
      .post(`/api/agenda/liberar-mi-turno/${turno._id}`)
      .query({ t: turno.editToken });

    expect(res.status).toBe(200);
    expect(await premioDisponible(cliente)).toBe(true);
    const libre = await AgendaModel.findById(turno._id).lean();
    expect(libre).toMatchObject({ estado: "disponible", cliente: null, descuento: 0 });
    expect(libre.premio.tarjeta).toBeNull();
  });

  it("liberado desde el panel", async () => {
    const { cliente, turno } = await reservarConPremio();
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });

    await request(app).put(`/api/agenda/${turno._id}`).set("Cookie", cookie).send({ estado: "disponible" });

    expect(await premioDisponible(cliente)).toBe(true);
  });

  it("borrado por el admin (lo detecta la tarjeta al leerse)", async () => {
    const { cliente, turno } = await reservarConPremio();
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });

    await request(app).delete(`/api/agenda/${turno._id}`).set("Cookie", cookie);

    expect(await premioDisponible(cliente)).toBe(true);
  });

  it("editado por el cliente a un servicio sin corte", async () => {
    const { catalogo, cliente, turno } = await reservarConPremio();

    const res = await request(app)
      .put(`/api/agenda/editar-mi-turno/${turno._id}`)
      .query({ t: turno.editToken })
      .send({
        nombreCliente: "Ana Perez",
        numeroCliente: "0981123456",
        servicios: [String(catalogo.ceja._id)],
      });

    expect(res.status).toBe(200);
    expect(res.body.agenda).toMatchObject({ descuento: 0, costoTotal: 20000 });
    expect(await premioDisponible(cliente)).toBe(true);
  });

  it("editado a un combo: sigue con el corte gratis", async () => {
    const { catalogo, cliente, turno } = await reservarConPremio();

    const res = await request(app)
      .put(`/api/agenda/editar-mi-turno/${turno._id}`)
      .query({ t: turno.editToken })
      .send({
        nombreCliente: "Ana Perez",
        numeroCliente: "0981123456",
        servicios: [String(catalogo.combo._id)],
      });

    expect(res.body.agenda).toMatchObject({ descuento: 50000, costoTotal: 30000 });
    expect(await premioDisponible(cliente)).toBe(false);
  });

  it("pasado el turno canjeado, la tarjeta queda canjeada y se abre otra", async () => {
    const { cliente, tarjeta } = await reservarConPremio();

    const despues = ParaguayDateUtil.now().add(8, "days");
    const estado = await TarjetaService.estadoDelCliente(cliente._id, despues);

    expect(estado).toMatchObject({ estado: "abierta", sellos: [] });
    expect((await Tarjeta.findById(tarjeta._id)).estado).toBe("canjeada");
  });

  it("el premio no vence mientras haya un turno reservado con él", async () => {
    const { cliente } = await reservarConPremio();
    // Completada hace 89 días; a los 91 el premio vencería, pero el turno (en
    // 7 días) todavía no pasó.
    await Tarjeta.updateOne(
      { cliente: cliente._id, activa: true },
      { $set: { completadaEn: ParaguayDateUtil.now().subtract(89, "days").toDate() } }
    );
    const estado = await TarjetaService.estadoDelCliente(cliente._id, ParaguayDateUtil.now().add(2, "days"));
    expect(estado).toMatchObject({ estado: "completa", premio: { reservado: true } });
  });
});

describe("vincular el turno recién reservado", () => {
  const reservarSinCuenta = async () => {
    const barbero = await crearBarbero();
    const { corte } = await crearCatalogo();
    await crearTurno(barbero);
    const res = await reservar({ barbero, servicios: [corte] });
    return res.body.turno;
  };

  it("al crear la cuenta desde el ticket, con el editToken", async () => {
    const turno = await reservarSinCuenta();
    const { res, cliente } = await registrar("ana@gmail.com", { turnoId: turno._id, editToken: turno.editToken });

    expect(res.body.turnoVinculado).toBe(true);
    expect(String((await AgendaModel.findById(turno._id)).cliente)).toBe(String(cliente._id));
  });

  it("con un editToken equivocado no vincula, pero la cuenta se crea igual", async () => {
    const turno = await reservarSinCuenta();
    const { res } = await registrar("ana@gmail.com", { turnoId: turno._id, editToken: "x".repeat(48) });

    expect(res.status).toBe(201);
    expect(res.body.turnoVinculado).toBe(false);
    expect((await AgendaModel.findById(turno._id)).cliente).toBeNull();
  });

  it("un turno que ya es de otra cuenta no cambia de dueño", async () => {
    const turno = await reservarSinCuenta();
    await registrar("primera@gmail.com", { turnoId: turno._id, editToken: turno.editToken });
    const { res } = await registrar("segunda@gmail.com", { turnoId: turno._id, editToken: turno.editToken });

    expect(res.body.turnoVinculado).toBe(false);
    const primera = await Cliente.findOne({ email: "primera@gmail.com" });
    expect(String((await AgendaModel.findById(turno._id)).cliente)).toBe(String(primera._id));
  });

  it("con la sesión ya abierta, por /me/vincular-turno", async () => {
    const turno = await reservarSinCuenta();
    const { cookie } = await registrar();

    const res = await request(app)
      .post("/api/clientes/me/vincular-turno")
      .set("Cookie", cookie)
      .send({ turnoId: turno._id, editToken: turno.editToken });

    expect(res.status).toBe(200);
    expect(res.body.tarjeta).toMatchObject({ estado: "abierta" });

    const otra = await request(app)
      .post("/api/clientes/me/vincular-turno")
      .set("Cookie", cookie)
      .send({ turnoId: turno._id, editToken: turno.editToken });
    expect(otra.status).toBe(409);
  });
});

describe("corte de premio en el catálogo", () => {
  it("marcar un servicio como corte de premio desmarca el anterior", async () => {
    const { corte, combo } = await crearCatalogo();
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });

    const res = await request(app)
      .put(`/api/servicios/${combo._id}`)
      .set("Cookie", cookie)
      .send({ esCortePremio: true });

    expect(res.status).toBe(200);
    expect((await ServicioModel.findById(corte._id)).esCortePremio).toBe(false);
    expect((await ServicioModel.findById(combo._id)).esCortePremio).toBe(true);
  });
});
