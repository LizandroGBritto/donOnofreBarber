const request = require("supertest");

// Verificador falso de Google. El token de prueba es "aud|sub|email|verificado":
// igual que el real, rechaza un token emitido para otra audiencia.
const mockVerifyIdToken = jest.fn(async ({ idToken, audience }) => {
  const [aud, sub, email, verificado] = String(idToken).split("|");
  if (!sub || aud !== audience) throw new Error("Wrong recipient");
  return {
    getPayload: () => ({
      sub,
      email,
      email_verified: verificado === "si",
      name: "Cliente Google",
    }),
  };
});
jest.mock("google-auth-library", () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({ verifyIdToken: mockVerifyIdToken })),
}));

const app = require("../app");
const Cliente = require("../models/cliente.model");
const { usuarioConSesion } = require("./helpers/auth");

const CLIENT_ID = "test-client-id.apps.googleusercontent.com";
const tokenGoogle = ({ sub = "sub-1", email = "ana@gmail.com", verificado = "si", aud = CLIENT_ID } = {}) =>
  `${aud}|${sub}|${email}|${verificado}`;

const cookieDe = (res) =>
  (res.headers["set-cookie"] || []).find((c) => c.startsWith("clientetoken="));

const registrar = (datos = {}) =>
  request(app)
    .post("/api/clientes/registro")
    .send({ nombre: "Ana Pérez", email: "ana@gmail.com", password: "clave-segura", ...datos });

describe("cuentas de cliente", () => {
  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = CLIENT_ID;
  });
  afterAll(() => {
    delete process.env.GOOGLE_CLIENT_ID;
  });

  describe("registro con email y contraseña", () => {
    it("crea la cuenta, abre la sesión y guarda el email en minúsculas", async () => {
      const res = await registrar({ email: "  Ana@Gmail.COM " });

      expect(res.status).toBe(201);
      expect(res.body.cliente).toEqual({
        _id: expect.any(String),
        nombre: "Ana Pérez",
        email: "ana@gmail.com",
        celular: "",
        conGoogle: false,
      });
      expect(cookieDe(res)).toMatch(/HttpOnly/i);

      const guardado = await Cliente.findOne({ email: "ana@gmail.com" }).select("+passwordHash");
      expect(guardado.passwordHash).not.toBe("clave-segura");
    });

    it("no expone el hash en ninguna respuesta", async () => {
      const res = await registrar();
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    });

    it("rechaza un email repetido, aunque cambien las mayúsculas", async () => {
      await registrar();
      const res = await registrar({ email: "ANA@gmail.com" });
      expect(res.status).toBe(409);
    });

    it.each([
      ["contraseña corta", { password: "corta" }],
      ["contraseña de más de 72", { password: "x".repeat(73) }],
      ["email inválido", { email: "no-es-un-email" }],
      ["nombre inválido", { nombre: "A1" }],
    ])("valida: %s", async (_caso, datos) => {
      const res = await registrar(datos);
      expect(res.status).toBe(400);
      expect(await Cliente.countDocuments()).toBe(0);
    });
  });

  describe("login", () => {
    it("entra con email y contraseña", async () => {
      await registrar();
      const res = await request(app)
        .post("/api/clientes/login")
        .send({ email: "ANA@gmail.com", password: "clave-segura" });
      expect(res.status).toBe(200);
      expect(cookieDe(res)).toBeDefined();
    });

    it("responde lo mismo con un email inexistente que con una contraseña errónea", async () => {
      await registrar();
      const mala = await request(app)
        .post("/api/clientes/login")
        .send({ email: "ana@gmail.com", password: "otra-clave" });
      const inexistente = await request(app)
        .post("/api/clientes/login")
        .send({ email: "nadie@gmail.com", password: "clave-segura" });

      expect(mala.status).toBe(400);
      expect(inexistente.status).toBe(400);
      expect(mala.body).toEqual(inexistente.body);
      expect(cookieDe(mala)).toBeUndefined();
    });
  });

  describe("Google", () => {
    it("crea la cuenta con el email que confirma Google", async () => {
      const res = await request(app)
        .post("/api/clientes/google")
        .send({ credential: tokenGoogle({ email: "Beto@Gmail.com" }) });

      expect(res.status).toBe(201);
      expect(res.body.cliente).toMatchObject({ email: "beto@gmail.com", conGoogle: true });
      expect(cookieDe(res)).toBeDefined();
    });

    it("la segunda vez entra a la misma cuenta", async () => {
      await request(app).post("/api/clientes/google").send({ credential: tokenGoogle() });
      const res = await request(app).post("/api/clientes/google").send({ credential: tokenGoogle() });
      expect(res.status).toBe(200);
      expect(await Cliente.countDocuments()).toBe(1);
    });

    it("rechaza un token emitido para otra app", async () => {
      const res = await request(app)
        .post("/api/clientes/google")
        .send({ credential: tokenGoogle({ aud: "otra-app.apps.googleusercontent.com" }) });
      expect(res.status).toBe(401);
      expect(await Cliente.countDocuments()).toBe(0);
    });

    it("rechaza un email que Google no verificó", async () => {
      const res = await request(app)
        .post("/api/clientes/google")
        .send({ credential: tokenGoogle({ verificado: "no" }) });
      expect(res.status).toBe(401);
    });

    it("sin GOOGLE_CLIENT_ID responde 503", async () => {
      delete process.env.GOOGLE_CLIENT_ID;
      const res = await request(app).post("/api/clientes/google").send({ credential: tokenGoogle() });
      expect(res.status).toBe(503);
    });

    it("con el email de una cuenta con contraseña, la toma y la contraseña deja de servir", async () => {
      await registrar({ email: "ana@gmail.com" });

      const res = await request(app)
        .post("/api/clientes/google")
        .send({ credential: tokenGoogle({ email: "ana@gmail.com" }) });
      expect(res.status).toBe(200);
      expect(res.body.cliente.conGoogle).toBe(true);
      expect(await Cliente.countDocuments()).toBe(1);

      const login = await request(app)
        .post("/api/clientes/login")
        .send({ email: "ana@gmail.com", password: "clave-segura" });
      expect(login.status).toBe(400);
    });
  });

  describe("sesión", () => {
    it("/me devuelve la cuenta con la cookie, y 401 sin ella", async () => {
      const cookie = cookieDe(await registrar());

      const conSesion = await request(app).get("/api/clientes/me").set("Cookie", cookie);
      expect(conSesion.status).toBe(200);
      expect(conSesion.body.cliente.email).toBe("ana@gmail.com");

      const sinSesion = await request(app).get("/api/clientes/me");
      expect(sinSesion.status).toBe(401);
    });

    it("logout borra la cookie", async () => {
      const res = await request(app).post("/api/clientes/logout");
      expect(res.status).toBe(200);
      expect(cookieDe(res)).toMatch(/clientetoken=;/);
    });

    it("la cookie de cliente no abre el panel", async () => {
      const token = cookieDe(await registrar()).split(";")[0].split("=")[1];

      // Aunque se la ponga en la cookie del panel.
      const res = await request(app).get("/api/user/me").set("Cookie", `usertoken=${token}`);
      expect(res.status).toBe(401);
      const turnos = await request(app).get("/api/agenda").set("Cookie", `usertoken=${token}`);
      expect(turnos.status).toBe(401);
    });

    it("la sesión del panel no abre la cuenta de cliente", async () => {
      const { cookie } = await usuarioConSesion({ userName: "jefe", rol: "admin" });
      const token = cookie.split(";")[0].split("=")[1];

      const res = await request(app).get("/api/clientes/me").set("Cookie", `clientetoken=${token}`);
      expect(res.status).toBe(401);
    });
  });

  describe("límite de intentos", () => {
    beforeEach(() => {
      process.env.TEST_RATE_LIMIT = "1";
    });
    afterEach(() => {
      delete process.env.TEST_RATE_LIMIT;
    });

    it("corta el login después de suficientes intentos fallidos", async () => {
      let bloqueado = null;
      for (let intento = 0; intento < 25; intento++) {
        const res = await request(app)
          .post("/api/clientes/login")
          .send({ email: "nadie@gmail.com", password: "mal-clave" });
        if (res.status === 429) {
          bloqueado = intento + 1;
          break;
        }
      }
      expect(bloqueado).not.toBeNull();
      expect(bloqueado).toBeLessThanOrEqual(21);
    });
  });

  describe("PUT /me", () => {
    it("actualiza nombre y celular, normalizando el celular", async () => {
      const cookie = cookieDe(await registrar());
      const res = await request(app)
        .put("/api/clientes/me")
        .set("Cookie", cookie)
        .send({ nombre: "Ana María", celular: "+595 981 123 456" });

      expect(res.status).toBe(200);
      expect(res.body.cliente).toMatchObject({ nombre: "Ana María", celular: "0981123456" });
    });

    it("rechaza un celular inválido", async () => {
      const cookie = cookieDe(await registrar());
      const res = await request(app).put("/api/clientes/me").set("Cookie", cookie).send({ celular: "123" });
      expect(res.status).toBe(400);
    });

    it("para cambiar la contraseña pide la actual", async () => {
      const cookie = cookieDe(await registrar());

      const sinActual = await request(app)
        .put("/api/clientes/me")
        .set("Cookie", cookie)
        .send({ password: "nueva-clave-1" });
      expect(sinActual.status).toBe(400);

      const conActual = await request(app)
        .put("/api/clientes/me")
        .set("Cookie", cookie)
        .send({ password: "nueva-clave-1", passwordActual: "clave-segura" });
      expect(conActual.status).toBe(200);

      const login = await request(app)
        .post("/api/clientes/login")
        .send({ email: "ana@gmail.com", password: "nueva-clave-1" });
      expect(login.status).toBe(200);
    });

    it("una cuenta solo de Google puede ponerse contraseña sin la actual", async () => {
      const cookie = cookieDe(
        await request(app).post("/api/clientes/google").send({ credential: tokenGoogle() })
      );
      const res = await request(app)
        .put("/api/clientes/me")
        .set("Cookie", cookie)
        .send({ password: "mi-clave-nueva" });
      expect(res.status).toBe(200);
    });
  });
});
