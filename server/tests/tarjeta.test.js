const request = require("supertest");
const app = require("../app");
const AgendaModel = require("../models/agenda.model");
const BarberoModel = require("../models/barbero.model");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const TarjetaService = require("../services/tarjeta.service");
const ParaguayDateUtil = require("../utils/paraguayDate");
const { usuarioConSesion } = require("./helpers/auth");

/**
 * Tarjeta de sellos: el sellado desde el panel y la puesta al día de la
 * tarjeta (vencimientos). Las pruebas del servicio reciben `ahora` para mover
 * el reloj sin esperar 90 días.
 */
const crearBarbero = (nombre = "Barbero Uno") =>
  BarberoModel.create({ nombre, descripcion: "Barbero de prueba", foto: "foto.webp" });

const crearCliente = (email = "ana@gmail.com") =>
  Cliente.create({ nombre: "Ana Pérez", email, googleSub: `sub-${email}` });

// Turnos en días distintos (el índice único es barbero + fecha + hora).
let diaSiguiente = 0;
const crearTurno = ({ barbero, cliente, diasDesdeHoy, base, ...extra }) => {
  const dias = diasDesdeHoy ?? -1 - diaSiguiente++;
  return AgendaModel.create({
    // `base`: el "hoy" del reloj movido en las pruebas del servicio.
    fecha: ParaguayDateUtil.startOfDay(base ? base.toDate() : null).add(dias, "days").toDate(),
    hora: "10:00",
    diaSemana: "lunes",
    barbero: barbero._id,
    estado: "reservado",
    nombreCliente: "Ana Pérez",
    numeroCliente: "0981123456",
    cliente: cliente ? cliente._id : null,
    ...extra,
  });
};

describe("tarjeta de sellos", () => {
  beforeEach(() => {
    diaSiguiente = 0;
  });

  describe("POST /api/agenda/:id/sello", () => {
    const armar = async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const { cookie } = await usuarioConSesion({
        userName: "barbero1",
        rol: "barbero",
        barbero: barbero._id,
      });
      return { barbero, cliente, cookie };
    };
    const sellar = (turno, cookie) =>
      request(app).post(`/api/agenda/${turno._id}/sello`).set("Cookie", cookie);

    it("el barbero del turno lo sella y el turno queda completado", async () => {
      const { barbero, cliente, cookie } = await armar();
      const turno = await crearTurno({ barbero, cliente, diasDesdeHoy: 0 });

      const res = await sellar(turno, cookie);

      expect(res.status).toBe(200);
      expect(res.body.tarjeta).toMatchObject({ estado: "abierta", sellosParaPremio: 5 });
      expect(res.body.tarjeta.sellos).toHaveLength(1);
      expect((await AgendaModel.findById(turno._id)).estado).toBe("completado");
    });

    it("sin sesión del panel responde 401", async () => {
      const { barbero, cliente } = await armar();
      const turno = await crearTurno({ barbero, cliente });
      const res = await request(app).post(`/api/agenda/${turno._id}/sello`);
      expect(res.status).toBe(401);
    });

    it("otro barbero no lo sella; el admin sí", async () => {
      const { cliente } = await armar();
      const otro = await crearBarbero("Barbero Dos");
      const turno = await crearTurno({ barbero: otro, cliente });

      const { cookie: cookieAjeno } = await usuarioConSesion({
        userName: "ajeno",
        rol: "barbero",
        barbero: (await crearBarbero("Barbero Tres"))._id,
      });
      expect((await sellar(turno, cookieAjeno)).status).toBe(403);

      const { cookie: cookieAdmin } = await usuarioConSesion({ userName: "jefe", rol: "admin" });
      expect((await sellar(turno, cookieAdmin)).status).toBe(200);
    });

    it("un turno da un solo sello", async () => {
      const { barbero, cliente, cookie } = await armar();
      const turno = await crearTurno({ barbero, cliente });

      expect((await sellar(turno, cookie)).status).toBe(200);
      const segunda = await sellar(turno, cookie);
      expect(segunda.status).toBe(409);
      expect((await Tarjeta.findOne({ cliente: cliente._id })).sellos).toHaveLength(1);
    });

    it("dos pedidos simultáneos sobre el mismo turno suman un solo sello", async () => {
      const { barbero, cliente, cookie } = await armar();
      const turno = await crearTurno({ barbero, cliente });

      const respuestas = await Promise.all([sellar(turno, cookie), sellar(turno, cookie)]);

      expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
      const tarjetas = await Tarjeta.find({ cliente: cliente._id });
      expect(tarjetas).toHaveLength(1);
      expect(tarjetas[0].sellos).toHaveLength(1);
    });

    it.each([
      ["sin cuenta de cliente", { sinCliente: true }, 409],
      ["de un día futuro", { diasDesdeHoy: 1 }, 409],
      ["que es el corte gratis", { premio: true }, 409],
      ["libre", { estado: "disponible" }, 409],
    ])("no sella un turno %s", async (_caso, { sinCliente, premio, ...extra }, status) => {
      const { barbero, cliente, cookie } = await armar();
      const turno = await crearTurno({
        barbero,
        cliente: sinCliente ? null : cliente,
        ...(premio ? { premio: { tarjeta: barbero._id, descuento: 50000 } } : {}),
        ...extra,
      });

      const res = await sellar(turno, cookie);
      expect(res.status).toBe(status);
      expect(await Tarjeta.countDocuments({ "sellos.0": { $exists: true } })).toBe(0);
    });

    it("el quinto sello completa la tarjeta y el sexto queda en espera para la próxima", async () => {
      const { barbero, cliente, cookie } = await armar();
      let ultima;
      for (let i = 0; i < 5; i++) {
        ultima = await sellar(await crearTurno({ barbero, cliente }), cookie);
        expect(ultima.status).toBe(200);
      }
      expect(ultima.body.tarjeta.estado).toBe("completa");
      expect(ultima.body.tarjeta.premio).toMatchObject({ reservado: false });

      // Antes daba 409 y la visita se perdía: ahora el sello pasa a la próxima.
      const sexto = await sellar(await crearTurno({ barbero, cliente }), cookie);
      expect(sexto.status).toBe(200);
      expect(sexto.body.tarjeta).toMatchObject({ estado: "completa", enEspera: 1 });
      expect(sexto.body.tarjeta.sellos).toHaveLength(5);
    });

    it("con 4 sellos, dos turnos sellados a la vez dejan 5 y 1 en espera", async () => {
      const { barbero, cliente, cookie } = await armar();
      for (let i = 0; i < 4; i++) await sellar(await crearTurno({ barbero, cliente }), cookie);

      const [a, b] = [await crearTurno({ barbero, cliente }), await crearTurno({ barbero, cliente })];
      await Promise.all([sellar(a, cookie), sellar(b, cookie)]);

      const tarjeta = await Tarjeta.findOne({ cliente: cliente._id, activa: true });
      expect(tarjeta.sellos).toHaveLength(5);
      expect(tarjeta.arrastre).toHaveLength(1);
      expect(tarjeta.estado).toBe("completa");
    });
  });

  describe("vencimientos (servicio, con el reloj movido)", () => {
    const sellarEl = async (cliente, barbero, ahora) =>
      TarjetaService.sellar((await crearTurno({ barbero, cliente, base: ahora }))._id, null, ahora);

    it("cada sello vence a los 90 días mientras la tarjeta está abierta", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const hace91 = ParaguayDateUtil.now().subtract(91, "days");

      for (let i = 0; i < 4; i++) await sellarEl(cliente, barbero, hace91);
      const estado = await sellarEl(cliente, barbero, ParaguayDateUtil.now());

      // Los 4 viejos vencieron: queda solo el de hoy, y la tarjeta sigue abierta.
      expect(estado.estado).toBe("abierta");
      expect(estado.sellos).toHaveLength(1);
    });

    it("un turno cuyo sello venció no se vuelve a sellar", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const hace91 = ParaguayDateUtil.now().subtract(91, "days");
      const turno = await crearTurno({ barbero, cliente, base: hace91 });
      await TarjetaService.sellar(turno._id, null, hace91);

      // Al leerla hoy el sello vence y sale de la tarjeta...
      expect((await TarjetaService.estadoDelCliente(cliente._id)).sellos).toHaveLength(0);
      // ...pero el turno ya dio su sello.
      await expect(TarjetaService.sellar(turno._id, null)).rejects.toMatchObject({ status: 409 });
      expect((await AgendaModel.findById(turno._id)).selladoEn).not.toBeNull();
    });

    it("un sello de hace 89 días sigue vigente", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      await sellarEl(cliente, barbero, ParaguayDateUtil.now().subtract(89, "days"));

      const estado = await TarjetaService.estadoDelCliente(cliente._id);
      expect(estado.sellos).toHaveLength(1);
    });

    it("el premio vence a los 90 días de completar y se abre una tarjeta nueva", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const completada = ParaguayDateUtil.now().subtract(100, "days");
      for (let i = 0; i < 5; i++) await sellarEl(cliente, barbero, completada);

      const a89 = await TarjetaService.estadoDelCliente(cliente._id, completada.clone().add(89, "days"));
      expect(a89.estado).toBe("completa");

      const a90 = await TarjetaService.estadoDelCliente(cliente._id, completada.clone().add(90, "days"));
      expect(a90).toMatchObject({ estado: "abierta", sellos: [] });

      const vieja = await Tarjeta.findOne({ cliente: cliente._id, activa: false });
      expect(vieja.estado).toBe("vencida");
    });

    it("con la tarjeta completa los sellos ya no vencen uno por uno", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const completada = ParaguayDateUtil.now().subtract(60, "days");
      for (let i = 0; i < 5; i++) await sellarEl(cliente, barbero, completada);

      // A los 60 días los sellos tendrían 60: siguen los 5 y el premio vigente.
      const estado = await TarjetaService.estadoDelCliente(cliente._id);
      expect(estado.estado).toBe("completa");
      expect(estado.sellos).toHaveLength(5);
    });
  });

  describe("GET /api/clientes/me", () => {
    it("devuelve la tarjeta del cliente", async () => {
      const registro = await request(app)
        .post("/api/clientes/registro")
        .send({ nombre: "Ana Pérez", email: "ana@gmail.com", password: "clave-segura" });
      const cookie = registro.headers["set-cookie"].find((c) => c.startsWith("clientetoken="));

      const res = await request(app).get("/api/clientes/me").set("Cookie", cookie);
      expect(res.status).toBe(200);
      expect(res.body.tarjeta).toMatchObject({ estado: "abierta", sellos: [], sellosParaPremio: 5 });
    });
  });

  describe("el panel no puede fijar cliente ni premio a mano", () => {
    it("PUT /api/agenda/:id ignora `cliente` y `premio` del cuerpo", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const turno = await crearTurno({ barbero, cliente: null });
      const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });

      await request(app)
        .put(`/api/agenda/${turno._id}`)
        .set("Cookie", cookie)
        .send({ cliente: cliente._id, premio: { tarjeta: cliente._id, descuento: 50000 }, notas: "x" });

      const guardado = await AgendaModel.findById(turno._id).lean();
      expect(guardado.cliente).toBeNull();
      expect(guardado.premio?.tarjeta ?? null).toBeNull();
      expect(guardado.notas).toBe("x");
    });
  });
});
