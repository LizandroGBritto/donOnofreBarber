const request = require("supertest");
const app = require("../app");
const AgendaModel = require("../models/agenda.model");
const BarberoModel = require("../models/barbero.model");
const { usuarioConSesion } = require("./helpers/auth");

/**
 * GET /api/agenda/:id devuelve el turno entero. La landing expone los `_id`
 * de los turnos ocupados, así que esta ruta no puede ser pública: era la
 * brecha S-09 por la que cualquiera obtenía nombre, celular y editToken.
 * Solo la ve el cliente con su token, o el panel sobre un turno propio.
 */
describe("GET /api/agenda/:id", () => {
  const TOKEN = "a".repeat(48);
  const SECRETOS = ["Cliente Secreto", "0981000000", TOKEN];

  const armarTurno = async () => {
    const barbero = await BarberoModel.create({
      nombre: "Barbero Dueño",
      descripcion: "Barbero de prueba",
      foto: "foto.webp",
    });
    const turno = await AgendaModel.create({
      fecha: new Date(Date.now() + 86400000),
      hora: "10:00",
      diaSemana: "martes",
      barbero: barbero._id,
      estado: "reservado",
      nombreCliente: "Cliente Secreto",
      numeroCliente: "0981000000",
      editToken: TOKEN,
    });
    return { barbero, turno };
  };

  const sinSecretos = (body) => {
    const crudo = JSON.stringify(body);
    for (const secreto of SECRETOS) expect(crudo).not.toContain(secreto);
  };

  it("sin sesión ni token responde 401 y no filtra nada", async () => {
    const { turno } = await armarTurno();
    const res = await request(app).get(`/api/agenda/${turno._id}`);
    expect(res.status).toBe(401);
    sinSecretos(res.body);
  });

  it("con un token equivocado responde 404, igual que un turno inexistente", async () => {
    const { turno } = await armarTurno();

    const conTokenMalo = await request(app)
      .get(`/api/agenda/${turno._id}`)
      .query({ t: "b".repeat(48) });
    const inexistente = await request(app)
      .get(`/api/agenda/${"0".repeat(24)}`)
      .query({ t: TOKEN });
    const idInvalido = await request(app)
      .get("/api/agenda/no-es-un-id")
      .query({ t: TOKEN });

    for (const res of [conTokenMalo, inexistente, idInvalido]) {
      expect(res.status).toBe(404);
      sinSecretos(res.body);
    }
    expect(conTokenMalo.body).toEqual(inexistente.body);
  });

  it("un turno sin token guardado no se abre con ningún token", async () => {
    const { turno } = await armarTurno();
    await AgendaModel.updateOne({ _id: turno._id }, { $set: { editToken: null } });

    const res = await request(app)
      .get(`/api/agenda/${turno._id}`)
      .query({ t: "" + null });
    expect(res.status).toBe(404);
  });

  it("con el token correcto devuelve el turno, sin el token", async () => {
    const { turno } = await armarTurno();
    const res = await request(app)
      .get(`/api/agenda/${turno._id}`)
      .query({ t: TOKEN });

    expect(res.status).toBe(200);
    expect(res.body.agenda.nombreCliente).toBe("Cliente Secreto");
    expect(res.body.agenda.numeroCliente).toBe("0981000000");
    expect(res.body.agenda).not.toHaveProperty("editToken");
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
  });

  it("el barbero dueño del turno lo ve desde el panel", async () => {
    const { barbero, turno } = await armarTurno();
    const { cookie } = await usuarioConSesion({
      userName: "duenio",
      rol: "barbero",
      barbero: barbero._id,
    });

    const res = await request(app)
      .get(`/api/agenda/${turno._id}`)
      .set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.agenda.nombreCliente).toBe("Cliente Secreto");
  });

  it("otro barbero no lo ve", async () => {
    const { turno } = await armarTurno();
    const otro = await BarberoModel.create({
      nombre: "Otro Barbero",
      descripcion: "Barbero de prueba",
      foto: "foto.webp",
    });
    const { cookie } = await usuarioConSesion({
      userName: "ajeno",
      rol: "barbero",
      barbero: otro._id,
    });

    const res = await request(app)
      .get(`/api/agenda/${turno._id}`)
      .set("Cookie", cookie);
    expect(res.status).toBe(403);
    sinSecretos(res.body);
  });

  it("el admin lo ve", async () => {
    const { turno } = await armarTurno();
    const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });

    const res = await request(app)
      .get(`/api/agenda/${turno._id}`)
      .set("Cookie", cookie);
    expect(res.status).toBe(200);
  });
});
