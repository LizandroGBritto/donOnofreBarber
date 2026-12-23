/**
 * Gestión de la tarjeta (segunda etapa): sellos con origen, arrastre a la
 * tarjeta siguiente, promos de amigos, sellos manuales, quitar sellos,
 * suspensión y el interruptor del programa. Pruebas del servicio, con `ahora`
 * inyectado para mover el reloj.
 */
const AgendaModel = require("../models/agenda.model");
const BarberoModel = require("../models/barbero.model");
const ServicioModel = require("../models/servicio.model");
const PrecioBarberoModel = require("../models/precioBarbero.model");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const Movimiento = require("../models/movimientoTarjeta.model");
const Programa = require("../services/programa.service");
const T = require("../services/tarjeta.service");
const ParaguayDateUtil = require("../utils/paraguayDate");

const HOY = () => ParaguayDateUtil.now();
const admin = { _id: new AgendaModel()._id };

const crearBarbero = () =>
  BarberoModel.create({ nombre: "Barbero G", descripcion: "Barbero de prueba", foto: "f.webp" });

let n = 0;
const crearCliente = () => {
  n += 1;
  return Cliente.create({ nombre: `Cliente ${n}`, email: `c${n}@gmail.com`, googleSub: `sub-${n}` });
};

const catalogo = async () => ({
  corte: await ServicioModel.create({
    nombre: "Corte",
    precio: 50000,
    esCortePremio: true,
    incluyeCorte: true,
  }),
  ceja: await ServicioModel.create({ nombre: "Ceja", precio: 20000 }),
});

let dia = 0;
const crearTurno = (barbero, cliente, { base = HOY(), diasDesdeHoy, servicios = [], ...extra } = {}) => {
  const dias = diasDesdeHoy ?? -1 - dia++;
  const lista = servicios.map((s) => ({ servicioId: s._id, nombre: s.nombre, precio: s.precio }));
  return AgendaModel.create({
    fecha: ParaguayDateUtil.startOfDay(base.toDate()).add(dias, "days").toDate(),
    hora: "10:00",
    diaSemana: "lunes",
    barbero: barbero._id,
    estado: "reservado",
    nombreCliente: "Cliente",
    numeroCliente: "0981123456",
    cliente: cliente ? cliente._id : null,
    servicios: lista,
    costoServicios: lista.reduce((t, s) => t + s.precio, 0),
    costoTotal: lista.reduce((t, s) => t + s.precio, 0),
    ...extra,
  });
};

const sellarN = async (barbero, cliente, cantidad, ahora = HOY()) => {
  let r;
  for (let i = 0; i < cantidad; i++) {
    r = await T.sellar((await crearTurno(barbero, cliente, { base: ahora }))._id, admin, ahora);
  }
  return r;
};

const activa = (cliente) => Tarjeta.findOne({ cliente: cliente._id, activa: true });

describe("gestión de la tarjeta de sellos", () => {
  beforeEach(() => {
    dia = 0;
  });

  describe("sellos manuales y el índice viejo", () => {
    it("dos clientes con un sello manual cada uno no chocan", async () => {
      const a = await crearCliente();
      const b = await crearCliente();
      const barbero = await crearBarbero();
      await sellarN(barbero, a, 1);
      await sellarN(barbero, b, 1);

      await T.sumarManual(a._id, 1, admin, "Compensación");
      const r = await T.sumarManual(b._id, 1, admin, "Compensación");

      expect(r.sellos).toHaveLength(2);
      expect(r.sellos.map((s) => s.origen).sort()).toEqual(["manual", "turno"]);
      expect(r.sellos.find((s) => s.origen === "manual").nota).toBe("Compensación");
    });

    it("la cantidad va de 1 a 5", async () => {
      const c = await crearCliente();
      await expect(T.sumarManual(c._id, 0, admin)).rejects.toMatchObject({ status: 400 });
      await expect(T.sumarManual(c._id, 6, admin)).rejects.toMatchObject({ status: 400 });
      await expect(T.sumarManual(c._id, "2; drop", admin)).rejects.toMatchObject({ status: 400 });
    });

    it("la nota se limpia: sin etiquetas, sin caracteres invisibles y con largo máximo", async () => {
      const c = await crearCliente();
      const r = await T.sumarManual(c._id, 1, admin, `<script>x</script>\u202Ehola${"a".repeat(300)}`);
      const nota = r.sellos[0].nota;
      expect(nota).not.toMatch(/[<>\u202E]/);
      expect(nota.length).toBeLessThanOrEqual(120);
    });
  });

  describe("arrastre a la tarjeta siguiente", () => {
    it("4 sellos + promo de amigo: completa con 5 y 1 en espera, que pasa a la tarjeta nueva", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      await sellarN(barbero, cliente, 4);

      const turno = await crearTurno(barbero, cliente);
      const r = await T.sellar(turno._id, admin, HOY(), { promo: "amigo", trajoA: "Juan" });
      expect(r).toMatchObject({ estado: "completa", enEspera: 1 });

      // El premio vence sin usarse: la tarjeta nueva arranca con el sello en espera.
      const despues = HOY().add(91, "days");
      const nueva = await T.estadoDelCliente(cliente._id, despues);
      expect(nueva.estado).toBe("abierta");
      expect(nueva.sellos).toHaveLength(1);
      expect(nueva.sellos[0].origen).toBe("promo_amigo");
      // Vence a los 90 días de entrar en la tarjeta nueva, no de cuando se ganó.
      expect(new Date(nueva.sellos[0].venceEl).valueOf()).toBe(
        despues.clone().add(90, "days").valueOf()
      );
      const vieja = await Tarjeta.findOne({ cliente: cliente._id, estado: "vencida" });
      expect(vieja.arrastre).toHaveLength(0);
    });

    it("un sello con la tarjeta completa va a la espera (antes daba error)", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      await sellarN(barbero, cliente, 5);
      const r = await sellarN(barbero, cliente, 1);
      expect(r).toMatchObject({ estado: "completa", enEspera: 1 });
    });

    it("dos pedidos simultáneos que suman sellos no pierden ninguno ni pasan de 5", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      await sellarN(barbero, cliente, 3);
      const [a, b] = [await crearTurno(barbero, cliente), await crearTurno(barbero, cliente)];

      await Promise.all([
        T.sellar(a._id, admin, HOY(), { promo: "amigo", trajoA: "Juan" }),
        T.sellar(b._id, admin, HOY()),
        T.sumarManual(cliente._id, 2, admin, "ajuste"),
      ]);

      const t = await activa(cliente);
      expect(t.sellos).toHaveLength(5);
      expect(t.sellos.length + t.arrastre.length).toBe(3 + 2 + 1 + 2);
      expect(t.estado).toBe("completa");
    });
  });

  describe("promo «Trajo un amigo»", () => {
    it("la visita da 2 sellos en total y queda anotado a quién trajo", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const turno = await crearTurno(barbero, cliente);

      const r = await T.sellar(turno._id, admin, HOY(), { promo: "amigo", trajoA: "Juan Pérez" });

      expect(r.sellos).toHaveLength(2);
      const mov = await Movimiento.findOne({ turno: turno._id });
      expect(mov).toMatchObject({ tipo: "promo_amigo", cantidad: 2, nota: "Trajo a: Juan Pérez" });
      expect((await AgendaModel.findById(turno._id)).estado).toBe("completado");
    });

    it("sin nombre del amigo, o con la promo apagada, no se aplica", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const turno = await crearTurno(barbero, cliente);

      await expect(
        T.sellar(turno._id, admin, HOY(), { promo: "amigo", trajoA: "  " })
      ).rejects.toMatchObject({ status: 400 });

      await Programa.actualizar({ promociones: { amigo: false } });
      await expect(
        T.sellar(turno._id, admin, HOY(), { promo: "amigo", trajoA: "Juan" })
      ).rejects.toMatchObject({ status: 409 });
      // El turno no quedó reclamado: se puede sellar normal.
      expect((await T.sellar(turno._id, admin, HOY())).sellos).toHaveLength(1);
    });

    it("una promo desconocida se rechaza", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const turno = await crearTurno(barbero, cliente);
      await expect(T.sellar(turno._id, admin, HOY(), { promo: "diez" })).rejects.toMatchObject({
        status: 400,
      });
    });
  });

  describe("promo «Vino con dos amigos»", () => {
    it("el corte de esa visita sale gratis con el precio del barbero y no suma sello", async () => {
      const barbero = await crearBarbero();
      const { corte, ceja } = await catalogo();
      await PrecioBarberoModel.create({ barbero: barbero._id, servicio: corte._id, precio: 60000 });
      const cliente = await crearCliente();
      const turno = await crearTurno(barbero, cliente, { servicios: [corte, ceja] });

      const r = await T.corteDosAmigos(turno._id, admin, HOY(), { vinoCon: "Juan y Pedro" });

      // El turno guardó 50.000 del catálogo, pero el corte con ESTE barbero vale 60.000;
      // el descuento no pasa del total (70.000).
      expect(r.descuento).toBe(60000);
      const actualizado = await AgendaModel.findById(turno._id);
      expect(actualizado.premio).toMatchObject({ origen: "dos_amigos", descuento: 60000 });
      expect(actualizado.costoTotal).toBe(10000);
      expect(actualizado.estado).toBe("completado");
      await expect(T.sellar(turno._id, admin, HOY())).rejects.toMatchObject({ status: 409 });
      expect(await Tarjeta.countDocuments({ "sellos.0": { $exists: true } })).toBe(0);
    });

    it("un turno sin corte, ya sellado o con premio de la tarjeta no la acepta", async () => {
      const barbero = await crearBarbero();
      const { corte, ceja } = await catalogo();
      const cliente = await crearCliente();

      const soloCeja = await crearTurno(barbero, cliente, { servicios: [ceja] });
      await expect(
        T.corteDosAmigos(soloCeja._id, admin, HOY(), { vinoCon: "Juan y Pedro" })
      ).rejects.toMatchObject({ status: 409 });

      const sellado = await crearTurno(barbero, cliente, { servicios: [corte] });
      await T.sellar(sellado._id, admin, HOY());
      await expect(
        T.corteDosAmigos(sellado._id, admin, HOY(), { vinoCon: "Juan y Pedro" })
      ).rejects.toMatchObject({ status: 409 });

      const conPremio = await crearTurno(barbero, cliente, {
        servicios: [corte],
        premio: { origen: "tarjeta", tarjeta: new AgendaModel()._id, descuento: 50000 },
      });
      await expect(
        T.corteDosAmigos(conPremio._id, admin, HOY(), { vinoCon: "Juan y Pedro" })
      ).rejects.toMatchObject({ status: 409 });
    });

    it("sello y corte gratis a la vez sobre el mismo turno: solo uno gana", async () => {
      const barbero = await crearBarbero();
      const { corte } = await catalogo();
      const cliente = await crearCliente();
      const turno = await crearTurno(barbero, cliente, { servicios: [corte] });

      const resultados = await Promise.allSettled([
        T.sellar(turno._id, admin, HOY()),
        T.corteDosAmigos(turno._id, admin, HOY(), { vinoCon: "Juan y Pedro" }),
      ]);

      expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const t = await AgendaModel.findById(turno._id);
      expect(Boolean(t.selladoEn) !== (t.premio?.origen === "dos_amigos")).toBe(true);
    });
  });

  describe("quitar un sello", () => {
    it("de una completa con el premio reservado → 409; sin reservar vuelve a abierta", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const r = await sellarN(barbero, cliente, 5);
      const selloId = (await activa(cliente)).sellos[0]._id;
      expect(r.estado).toBe("completa");

      await Tarjeta.updateOne({ cliente: cliente._id, activa: true }, { canjeTurno: new AgendaModel()._id });
      // El turno ficticio no existe: la puesta al día devolvería el premio. Se
      // prueba la regla sin poner al día, con un turno reservado de verdad.
      const reservado = await crearTurno(barbero, cliente, { diasDesdeHoy: 3 });
      const t = await activa(cliente);
      await AgendaModel.updateOne(
        { _id: reservado._id },
        { premio: { origen: "tarjeta", tarjeta: t._id, descuento: 50000 } }
      );
      await Tarjeta.updateOne({ _id: t._id }, { canjeTurno: reservado._id });

      await expect(T.quitarSello(cliente._id, selloId, admin)).rejects.toMatchObject({ status: 409 });

      await AgendaModel.updateOne({ _id: reservado._id }, { estado: "disponible", cliente: null });
      const sin = await T.quitarSello(cliente._id, selloId, admin, "error de carga");
      expect(sin.estado).toBe("abierta");
      expect(sin.sellos).toHaveLength(4);
    });

    it("al volver a abierta no cuenta el tiempo que estuvo completa", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const inicio = HOY().subtract(80, "days");
      await sellarN(barbero, cliente, 5, inicio);
      const selloId = (await activa(cliente)).sellos[0]._id;

      // 80 días completa: si se contara, los sellos estarían por vencer.
      const r = await T.quitarSello(cliente._id, selloId, admin, "", HOY());
      expect(r.sellos).toHaveLength(4);
      const minimo = Math.min(...r.sellos.map((s) => new Date(s.venceEl).valueOf()));
      expect(minimo).toBeGreaterThan(HOY().add(85, "days").valueOf());
    });

    it("con un sello en espera, quitar uno de una completa lo hace entrar", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      await sellarN(barbero, cliente, 6);
      const selloId = (await activa(cliente)).sellos[0]._id;

      const r = await T.quitarSello(cliente._id, selloId, admin);
      expect(r).toMatchObject({ estado: "completa", enEspera: 0 });
      expect(r.sellos).toHaveLength(5);
    });

    it("un sello que no es de la tarjeta → 404", async () => {
      const cliente = await crearCliente();
      await expect(
        T.quitarSello(cliente._id, new AgendaModel()._id, admin)
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe("suspensión", () => {
    it("congela: 30 días suspendida con sellos de 80 días, al reactivar siguen 10 días más", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const inicio = HOY().subtract(110, "days");
      await sellarN(barbero, cliente, 2, inicio);

      await T.suspender(cliente._id, admin, "revisión", inicio.clone().add(80, "days"));
      const suspendida = await T.estadoDelCliente(cliente._id, HOY());
      expect(suspendida.suspendida).toBe(true);
      expect(suspendida.sellos).toHaveLength(2);

      const r = await T.reactivar(cliente._id, admin, "ok", HOY());
      expect(r.suspendida).toBe(false);
      expect(r.sellos).toHaveLength(2);
      const vence = new Date(r.sellos[0].venceEl).valueOf();
      expect(Math.round((vence - HOY().valueOf()) / 86400000)).toBe(10);
    });

    it("suspendida no sella, no aplica promos ni sellos manuales, y la reserva va sin premio", async () => {
      const barbero = await crearBarbero();
      const { corte } = await catalogo();
      const cliente = await crearCliente();
      await sellarN(barbero, cliente, 5);
      await T.suspender(cliente._id, admin);

      const turno = await crearTurno(barbero, cliente, { servicios: [corte] });
      await expect(T.sellar(turno._id, admin)).rejects.toMatchObject({ status: 409 });
      await expect(
        T.corteDosAmigos(turno._id, admin, HOY(), { vinoCon: "Juan y Pedro" })
      ).rejects.toMatchObject({ status: 409 });
      await expect(T.sumarManual(cliente._id, 1, admin)).rejects.toMatchObject({ status: 409 });
      const corteResuelto = [{ servicioId: corte._id }];
      expect(await T.planDePremio(cliente._id, barbero._id, corteResuelto, 50000)).toBeNull();
      // El turno no quedó reclamado por el intento.
      expect((await AgendaModel.findById(turno._id)).selladoEn).toBeNull();
    });

    it("un doble clic en reactivar no corre las fechas dos veces", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const inicio = HOY().subtract(40, "days");
      await sellarN(barbero, cliente, 1, inicio);
      await T.suspender(cliente._id, admin, "", inicio.clone().add(10, "days"));

      const resultados = await Promise.allSettled([
        T.reactivar(cliente._id, admin, "", HOY()),
        T.reactivar(cliente._id, admin, "", HOY()),
      ]);

      expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const t = await activa(cliente);
      const corrido = Math.round((t.sellos[0].fecha.valueOf() - inicio.valueOf()) / 86400000);
      expect(corrido).toBe(30);
    });

    it("suspender dos veces o reactivar sin suspender → 409", async () => {
      const cliente = await crearCliente();
      await expect(T.reactivar(cliente._id, admin)).rejects.toMatchObject({ status: 409 });
      await T.suspender(cliente._id, admin);
      await expect(T.suspender(cliente._id, admin)).rejects.toMatchObject({ status: 409 });
    });
  });

  describe("programa apagado", () => {
    it("no da sellos nuevos, pero una tarjeta completa sigue canjeando", async () => {
      const barbero = await crearBarbero();
      const { corte } = await catalogo();
      const cliente = await crearCliente();
      await sellarN(barbero, cliente, 5);
      await Programa.actualizar({ activo: false });

      const turno = await crearTurno(barbero, cliente);
      await expect(T.sellar(turno._id, admin)).rejects.toMatchObject({ status: 409 });
      await expect(T.sumarManual(cliente._id, 1, admin)).rejects.toMatchObject({ status: 409 });

      const plan = await T.planDePremio(cliente._id, barbero._id, [{ servicioId: corte._id }], 50000);
      expect(plan).toMatchObject({ descuento: 50000 });
    });

    it("actualizar ignora claves desconocidas y valores que no son booleanos", async () => {
      const r = await Programa.actualizar({
        activo: "false",
        promociones: { amigo: false, otra: true },
        $where: "1",
      });
      expect(r).toEqual({ activo: true, promociones: { amigo: false, dosAmigos: true } });
    });
  });

  describe("asociar una cuenta a un turno", () => {
    it("asocia un turno reservado sin cuenta y después se puede sellar", async () => {
      const barbero = await crearBarbero();
      const cliente = await crearCliente();
      const turno = await crearTurno(barbero, null);

      await expect(T.sellar(turno._id, admin)).rejects.toMatchObject({ status: 409 });
      await T.asociarCliente(turno._id, cliente._id, admin);
      expect((await T.sellar(turno._id, admin)).sellos).toHaveLength(1);
      expect(await Movimiento.countDocuments({ tipo: "asociar_cuenta" })).toBe(1);
    });

    it("no reasigna un turno con cuenta ni asocia un turno libre", async () => {
      const barbero = await crearBarbero();
      const a = await crearCliente();
      const b = await crearCliente();
      const conCuenta = await crearTurno(barbero, a);
      await expect(T.asociarCliente(conCuenta._id, b._id, admin)).rejects.toMatchObject({
        status: 409,
      });
      const libre = await crearTurno(barbero, null, { estado: "disponible" });
      await expect(T.asociarCliente(libre._id, b._id, admin)).rejects.toMatchObject({
        status: 409,
      });
      await expect(
        T.asociarCliente(libre._id, "no-es-un-id", admin)
      ).rejects.toMatchObject({ status: 404 });
    });
  });
});
