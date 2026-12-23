/**
 * API del panel para la gestión de la tarjeta (segunda etapa): permisos de
 * cada acción, el detalle del cliente, el programa, la sanitización de los
 * pedidos y los límites del link de edición del turno.
 */
const crypto = require("crypto");
const request = require("supertest");
const app = require("../app");
const AgendaModel = require("../models/agenda.model");
const BarberoModel = require("../models/barbero.model");
const ServicioModel = require("../models/servicio.model");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const TarjetaService = require("../services/tarjeta.service");
const ParaguayDateUtil = require("../utils/paraguayDate");
const { usuarioConSesion } = require("./helpers/auth");

const crearBarbero = (nombre) =>
  BarberoModel.create({ nombre, descripcion: "Barbero de prueba", foto: "f.webp" });

let n = 0;
const crearCliente = () => {
  n += 1;
  return Cliente.create({ nombre: `Cliente ${n}`, email: `p${n}@gmail.com`, googleSub: `sp-${n}` });
};

let dia = 0;
const crearTurno = (barbero, cliente, extra = {}) =>
  AgendaModel.create({
    fecha: ParaguayDateUtil.startOfDay().subtract(++dia, "days").toDate(),
    hora: "10:00",
    diaSemana: "lunes",
    barbero: barbero._id,
    estado: "reservado",
    nombreCliente: "Ana Pérez",
    numeroCliente: "0981123456",
    cliente: cliente ? cliente._id : null,
    ...extra,
  });

const armar = async () => {
  const propio = await crearBarbero("Propio");
  const ajeno = await crearBarbero("Ajeno");
  const barbero = await usuarioConSesion({ userName: "barbero1", rol: "barbero", barbero: propio._id });
  const admin = await usuarioConSesion({ userName: "dueno", rol: "admin" });
  return { propio, ajeno, barbero: barbero.cookie, admin: admin.cookie };
};

describe("API del panel: gestión de la tarjeta", () => {
  describe("acciones sobre un turno", () => {
    it("un barbero no sella, no aplica promos ni asocia cuentas en turnos de otro barbero; el admin sí", async () => {
      const { ajeno, barbero, admin } = await armar();
      const cliente = await crearCliente();
      const turno = await crearTurno(ajeno, null);

      const asociar = (cookie) =>
        request(app)
          .post(`/api/agenda/${turno._id}/asociar-cliente`)
          .set("Cookie", cookie)
          .send({ clienteId: String(cliente._id) });

      expect((await asociar(barbero)).status).toBe(403);
      expect(
        (await request(app).post(`/api/agenda/${turno._id}/sello`).set("Cookie", barbero)).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/agenda/${turno._id}/corte-dos-amigos`)
            .set("Cookie", barbero)
            .send({ vinoCon: "Juan y Pedro" })
        ).status
      ).toBe(403);

      expect((await asociar(admin)).status).toBe(200);
      const sello = await request(app)
        .post(`/api/agenda/${turno._id}/sello`)
        .set("Cookie", admin)
        .send({ promo: "amigo", trajoA: "Juan" });
      expect(sello.status).toBe(200);
      expect(sello.body.tarjeta.sellos).toHaveLength(2);
    });

    it("asociar un turno que ya tiene cuenta → 409", async () => {
      const { propio, barbero } = await armar();
      const a = await crearCliente();
      const b = await crearCliente();
      const turno = await crearTurno(propio, a);
      const res = await request(app)
        .post(`/api/agenda/${turno._id}/asociar-cliente`)
        .set("Cookie", barbero)
        .send({ clienteId: String(b._id) });
      expect(res.status).toBe(409);
    });

    it("con la promo apagada, su acción da 409", async () => {
      const { propio, barbero, admin } = await armar();
      const cliente = await crearCliente();
      const turno = await crearTurno(propio, cliente);
      await request(app)
        .put("/api/programa-tarjeta")
        .set("Cookie", admin)
        .send({ promociones: { amigo: false } });

      const res = await request(app)
        .post(`/api/agenda/${turno._id}/sello`)
        .set("Cookie", barbero)
        .send({ promo: "amigo", trajoA: "Juan" });
      expect(res.status).toBe(409);

      const programa = await request(app).get("/api/programa-tarjeta");
      expect(programa.body.programa.promociones.amigo).toBe(false);
    });
  });

  describe("clientes", () => {
    it("el barbero ve el detalle y carga sellos; no quita, no suspende ni resetea", async () => {
      const { propio, barbero } = await armar();
      const cliente = await crearCliente();
      await TarjetaService.sellar((await crearTurno(propio, cliente))._id, null);

      const detalle = await request(app).get(`/api/clientes/${cliente._id}`).set("Cookie", barbero);
      expect(detalle.status).toBe(200);
      expect(detalle.body.tarjeta.sellos).toHaveLength(1);
      expect(detalle.body.turnos).toHaveLength(1);
      expect(detalle.body.movimientos[0]).toMatchObject({ tipo: "sello", cantidad: 1 });

      const sumar = await request(app)
        .post(`/api/clientes/${cliente._id}/sellos`)
        .set("Cookie", barbero)
        .send({ cantidad: 2, nota: "Compensación" });
      expect(sumar.status).toBe(200);
      expect(sumar.body.tarjeta.sellos).toHaveLength(3);

      const selloId = sumar.body.tarjeta.sellos[0]._id;
      expect(
        (await request(app).delete(`/api/clientes/${cliente._id}/sellos/${selloId}`).set("Cookie", barbero))
          .status
      ).toBe(403);
      expect(
        (await request(app).post(`/api/clientes/${cliente._id}/suspender`).set("Cookie", barbero)).status
      ).toBe(403);
      expect(
        (await request(app).post(`/api/clientes/${cliente._id}/resetear-password`).set("Cookie", barbero))
          .status
      ).toBe(403);
    });

    it("el admin quita, suspende y reactiva; el detalle lo refleja", async () => {
      const { admin } = await armar();
      const cliente = await crearCliente();
      const sumar = await request(app)
        .post(`/api/clientes/${cliente._id}/sellos`)
        .set("Cookie", admin)
        .send({ cantidad: 2 });
      const selloId = sumar.body.tarjeta.sellos[0]._id;

      const quitar = await request(app)
        .delete(`/api/clientes/${cliente._id}/sellos/${selloId}`)
        .set("Cookie", admin)
        .send({ nota: "Cargado por error" });
      expect(quitar.status).toBe(200);
      expect(quitar.body.tarjeta.sellos).toHaveLength(1);

      const suspender = await request(app)
        .post(`/api/clientes/${cliente._id}/suspender`)
        .set("Cookie", admin)
        .send({ nota: "Revisión" });
      expect(suspender.status).toBe(200);
      expect(suspender.body.tarjeta.suspendida).toBe(true);

      const lista = await request(app).get("/api/clientes").set("Cookie", admin);
      expect(lista.body.clientes[0].tarjeta.suspendida).toBe(true);

      const reactivar = await request(app)
        .post(`/api/clientes/${cliente._id}/reactivar`)
        .set("Cookie", admin);
      expect(reactivar.body.tarjeta.suspendida).toBe(false);

      const detalle = await request(app).get(`/api/clientes/${cliente._id}`).set("Cookie", admin);
      expect(detalle.body.movimientos.map((m) => m.tipo)).toEqual([
        "reactivada",
        "suspendida",
        "sello_quitado",
        "sello_manual",
      ]);
      expect(detalle.body.movimientos[2]).toMatchObject({ nota: "Cargado por error", usuario: "dueno" });
    });

    it("el detalle no expone la contraseña ni el googleSub", async () => {
      const { admin } = await armar();
      const cliente = await crearCliente();
      const res = await request(app).get(`/api/clientes/${cliente._id}`).set("Cookie", admin);
      const texto = JSON.stringify(res.body);
      expect(texto).not.toMatch(/passwordHash|googleSub|sp-\d/);
    });

    it("un id que no es de MongoDB da 404, no 500", async () => {
      const { admin } = await armar();
      expect((await request(app).get("/api/clientes/no-es-un-id").set("Cookie", admin)).status).toBe(404);
      expect(
        (await request(app).post("/api/clientes/123/sellos").set("Cookie", admin).send({ cantidad: 1 }))
          .status
      ).toBe(404);
    });
  });

  describe("programa", () => {
    it("leerlo es público; cambiarlo y ver los números es solo del admin", async () => {
      const { barbero, admin } = await armar();
      expect((await request(app).get("/api/programa-tarjeta")).body.programa).toEqual({
        activo: true,
        promociones: { amigo: true, dosAmigos: true },
      });
      expect(
        (await request(app).put("/api/programa-tarjeta").set("Cookie", barbero).send({ activo: false }))
          .status
      ).toBe(403);
      expect((await request(app).put("/api/programa-tarjeta").send({ activo: false })).status).toBe(401);
      expect(
        (await request(app).get("/api/programa-tarjeta/metricas").set("Cookie", barbero)).status
      ).toBe(403);

      const apagar = await request(app)
        .put("/api/programa-tarjeta")
        .set("Cookie", admin)
        .send({ activo: false, otra: 1 });
      expect(apagar.body.programa.activo).toBe(false);
    });

    it("las métricas cuentan los cortes gratis y los sellos por origen", async () => {
      const { propio, admin } = await armar();
      const corte = await ServicioModel.create({
        nombre: "Corte",
        precio: 50000,
        esCortePremio: true,
        incluyeCorte: true,
      });
      const cliente = await crearCliente();
      const servicios = [{ servicioId: corte._id, nombre: "Corte", precio: 50000 }];
      const t1 = await crearTurno(propio, cliente, { servicios, costoServicios: 50000 });
      await TarjetaService.corteDosAmigos(t1._id, null, undefined, { vinoCon: "Juan y Pedro" });
      await TarjetaService.sellar((await crearTurno(propio, cliente))._id, null, undefined, {
        promo: "amigo",
        trajoA: "Luis",
      });
      await TarjetaService.sumarManual(cliente._id, 1, null, "");

      const res = await request(app).get("/api/programa-tarjeta/metricas").set("Cookie", admin);
      expect(res.status).toBe(200);
      expect(res.body.cortesGratis.dosAmigos.total).toBe(1);
      expect(res.body.cortesGratis.descuentoTotal).toBe(50000);
      expect(res.body.sellos).toMatchObject({ porPromoAmigo: 2, manuales: 1 });
      expect(res.body.promos.amigo.total).toBe(1);
      expect(res.body.clientes.conCuenta).toBe(1);
    });
  });

  describe("sanitización", () => {
    it("un operador de MongoDB en el login de clientes no entra", async () => {
      await Cliente.create({ nombre: "Ana", email: "ana@gmail.com", passwordHash: "x" });
      const res = await request(app)
        .post("/api/clientes/login")
        .send({ email: { $ne: null }, password: { $ne: null } });
      expect([400, 401]).toContain(res.status);
      expect(res.headers["set-cookie"] || []).toHaveLength(0);
    });

    it("un cuerpo de más de 100 KB se rechaza", async () => {
      const res = await request(app)
        .post("/api/clientes/login")
        .set("Content-Type", "application/json")
        .send(JSON.stringify({ email: "a".repeat(120 * 1024) }));
      expect(res.status).toBe(413);
    });

    it("el nombre del amigo se guarda limpio", async () => {
      const { propio, admin } = await armar();
      const cliente = await crearCliente();
      const turno = await crearTurno(propio, cliente);
      await request(app)
        .post(`/api/agenda/${turno._id}/sello`)
        .set("Cookie", admin)
        .send({ promo: "amigo", trajoA: '<img src=x onerror="alert(1)">Juan\u202E' });
      const t = await Tarjeta.findOne({ cliente: cliente._id });
      expect(t.sellos[0].nota).toBe('Trajo a: img src=x onerror="alert(1)"Juan');
    });
  });

  describe("límites de pedidos en formularios públicos", () => {
    beforeEach(() => {
      process.env.TEST_RATE_LIMIT = "1";
    });
    afterEach(() => {
      delete process.env.TEST_RATE_LIMIT;
    });

    it("la reserva corta después de 15 pedidos por IP en 15 minutos", async () => {
      const estados = [];
      for (let i = 0; i < 16; i++) {
        estados.push((await request(app).post("/api/agenda/reservar-con-barbero").send({})).status);
      }
      expect(estados.slice(0, 15)).not.toContain(429);
      expect(estados[15]).toBe(429);
    });

    it("probar tokens en el link del turno corta a los 30 fallidos", async () => {
      const id = new AgendaModel()._id;
      let bloqueado = null;
      for (let i = 0; i < 32; i++) {
        const res = await request(app).post(`/api/agenda/liberar-mi-turno/${id}?t=token-${i}`);
        if (res.status === 429) {
          bloqueado = i + 1;
          break;
        }
      }
      expect(bloqueado).toBe(31);
    });
  });

  describe("el link de edición del turno", () => {
    const conToken = async (extra) => {
      const barbero = await crearBarbero("Link");
      const corte = await ServicioModel.create({ nombre: "Corte", precio: 50000 });
      const editToken = crypto.randomBytes(24).toString("hex");
      const turno = await crearTurno(barbero, null, { editToken, ...extra });
      return { turno, editToken, corte };
    };

    it("no libera un turno que ya pasó", async () => {
      const { turno, editToken } = await conToken();
      const res = await request(app).post(`/api/agenda/liberar-mi-turno/${turno._id}?t=${editToken}`);
      expect(res.status).toBe(409);
      expect((await AgendaModel.findById(turno._id)).estado).toBe("reservado");
    });

    it("no edita ni libera un turno futuro ya sellado o completado", async () => {
      const futuro = ParaguayDateUtil.startOfDay().add(2, "days").toDate();
      const { turno, editToken, corte } = await conToken({ fecha: futuro, selladoEn: new Date() });
      const editar = await request(app)
        .put(`/api/agenda/editar-mi-turno/${turno._id}?t=${editToken}`)
        .send({ nombreCliente: "Ana Pérez", numeroCliente: "0981123456", servicios: [String(corte._id)] });
      expect(editar.status).toBe(409);
      const liberar = await request(app).post(`/api/agenda/liberar-mi-turno/${turno._id}?t=${editToken}`);
      expect(liberar.status).toBe(409);
    });

    it("editar valida el celular y el nombre como al reservar", async () => {
      const futuro = ParaguayDateUtil.startOfDay().add(2, "days").toDate();
      const { turno, editToken, corte } = await conToken({ fecha: futuro });
      const malo = await request(app)
        .put(`/api/agenda/editar-mi-turno/${turno._id}?t=${editToken}`)
        .send({ nombreCliente: "Ana Pérez", numeroCliente: "123", servicios: [String(corte._id)] });
      expect(malo.status).toBe(400);
      const script = await request(app)
        .put(`/api/agenda/editar-mi-turno/${turno._id}?t=${editToken}`)
        .send({ nombreCliente: "<b>Ana</b>", numeroCliente: "0981123456", servicios: [String(corte._id)] });
      expect(script.status).toBe(400);
      const bien = await request(app)
        .put(`/api/agenda/editar-mi-turno/${turno._id}?t=${editToken}`)
        .send({ nombreCliente: "Ana Pérez", numeroCliente: "0981 123 456", servicios: [String(corte._id)] });
      expect(bien.status).toBe(200);
      expect((await AgendaModel.findById(turno._id)).numeroCliente).toBe("0981123456");
      // El cliente ya tiene su token: la respuesta no lo repite.
      expect(bien.body.agenda.editToken).toBeUndefined();
      expect(bien.body.agenda.barbero.nombre).toBeTruthy();
      // Un token de otro largo o repetido en la URL no pasa (comparación en tiempo constante).
      const doble = await request(app)
        .put(`/api/agenda/editar-mi-turno/${turno._id}?t=${editToken}&t=${editToken}`)
        .send({ nombreCliente: "Ana Pérez", numeroCliente: "0981123456", servicios: [String(corte._id)] });
      expect(doble.status).toBe(403);
    });
  });
});
