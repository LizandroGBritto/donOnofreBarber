/**
 * Cuentas de cliente desde el panel (Sprint 5): listar con la tarjeta y
 * resetear la contraseña (solo admin).
 */
const request = require("supertest");
const app = require("../app");
const Cliente = require("../models/cliente.model");
const Tarjeta = require("../models/tarjeta.model");
const BarberoModel = require("../models/barbero.model");
const { usuarioConSesion } = require("./helpers/auth");

const registrar = (nombre, email, password = "clave-segura") =>
  request(app).post("/api/clientes/registro").send({ nombre, email, password });

const sesionBarbero = async () => {
  const barbero = await BarberoModel.create({ nombre: "Barbero Uno", descripcion: "x", foto: "f.webp" });
  return (await usuarioConSesion({ userName: "barbero1", rol: "barbero", barbero: barbero._id })).cookie;
};

describe("GET /api/clientes (panel)", () => {
  it("sin sesión del panel: 401; con sesión de cliente tampoco alcanza", async () => {
    const registro = await registrar("Ana Pérez", "ana@gmail.com");
    const cookieCliente = registro.headers["set-cookie"].find((c) => c.startsWith("clientetoken="));

    expect((await request(app).get("/api/clientes")).status).toBe(401);
    expect((await request(app).get("/api/clientes").set("Cookie", cookieCliente)).status).toBe(401);
  });

  it("un barbero ve las cuentas con su tarjeta, sin la contraseña", async () => {
    await registrar("Ana Pérez", "ana@gmail.com");
    const cookie = await sesionBarbero();

    const res = await request(app).get("/api/clientes").set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body.clientes).toHaveLength(1);
    expect(res.body.clientes[0]).toMatchObject({
      nombre: "Ana Pérez",
      email: "ana@gmail.com",
      tarjeta: { estado: "abierta", sellos: [] },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    // Mirar no crea tarjetas.
    expect(await Tarjeta.countDocuments()).toBe(0);
  });

  it("busca por nombre, email o celular", async () => {
    await registrar("Ana Pérez", "ana@gmail.com");
    await registrar("Bruno Díaz", "bruno@gmail.com");
    await Cliente.updateOne({ email: "bruno@gmail.com" }, { $set: { celular: "0981555444" } });
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });
    const buscar = async (q) =>
      (await request(app).get("/api/clientes").query({ q }).set("Cookie", cookie)).body.clientes.map((c) => c.email);

    expect(await buscar("ana")).toEqual(["ana@gmail.com"]);
    expect(await buscar("BRUNO@")).toEqual(["bruno@gmail.com"]);
    expect(await buscar("555 444")).toEqual(["bruno@gmail.com"]);
    // Un patrón de regex se toma como texto.
    expect(await buscar(".*")).toEqual([]);
  });
});

describe("POST /api/clientes/:id/resetear-password", () => {
  it("el admin la resetea: la vieja deja de servir y la nueva entra", async () => {
    await registrar("Ana Pérez", "ana@gmail.com", "clave-vieja-1");
    const cliente = await Cliente.findOne({ email: "ana@gmail.com" });
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });

    const res = await request(app).post(`/api/clientes/${cliente._id}/resetear-password`).set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    const login = (password) => request(app).post("/api/clientes/login").send({ email: "ana@gmail.com", password });
    expect((await login("clave-vieja-1")).status).toBe(400);
    expect((await login(res.body.password)).status).toBe(200);
  });

  it("un barbero no puede", async () => {
    await registrar("Ana Pérez", "ana@gmail.com");
    const cliente = await Cliente.findOne({ email: "ana@gmail.com" });
    const cookie = await sesionBarbero();

    const res = await request(app).post(`/api/clientes/${cliente._id}/resetear-password`).set("Cookie", cookie);
    expect(res.status).toBe(403);
  });

  it("cliente inexistente: 404", async () => {
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });
    const res = await request(app)
      .post("/api/clientes/64b000000000000000000000/resetear-password")
      .set("Cookie", cookie);
    expect(res.status).toBe(404);
  });
});
