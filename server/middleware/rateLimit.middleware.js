const rateLimit = require("express-rate-limit");

// Segunda capa de defensa contra fuerza bruta sobre el login.
//
// Nginx ya limita a 5r/m por IP en `^/api/(auth|user)/login$`, y esa sigue
// siendo la primera barrera. Esto cubre el caso en que algo llegue al Node sin
// pasar por Nginx: un proceso en el propio server, un port-forward, o una
// exposición directa del :8000 en el futuro. Defensa en profundidad — si la
// única protección vive en el proxy, alcanza con esquivar el proxy.
//
// El límite es más holgado que el de Nginx a propósito: no queremos que esta
// capa moleste en operación normal, solo que exista si la de adelante no está.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  limit: 20, // intentos por IP en esa ventana
  standardHeaders: "draft-7",
  legacyHeaders: false,
  // Contar solo los intentos fallidos: quien entra bien no gasta cupo.
  skipSuccessfulRequests: true,
  message: {
    msg: "Demasiados intentos de inicio de sesión. Probá de nuevo en unos minutos.",
  },
  // En los tests se desactiva para no tener que contar requests en cada caso.
  skip: () => process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT,
});

// Login, registro y Google de los clientes de la landing. Mismo criterio que
// loginLimiter: segunda capa detrás de Nginx, que cuenta solo los fallidos.
// El registro exitoso tampoco gasta cupo, pero sí el que choca con un email
// ya usado: así no sirve para enumerar cuentas a ritmo de bot.
const clienteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    message: "Demasiados intentos. Probá de nuevo en unos minutos.",
  },
  skip: () => process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT,
});

// Reserva pública: cuenta todos los pedidos, no solo los fallidos. Una familia
// reserva tres o cuatro turnos; un bot que llena la agenda, cientos. Quince
// por IP cada 15 minutos alcanza para lo primero y corta lo segundo.
const reservaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    message: "Hiciste muchas reservas seguidas. Esperá unos minutos o escribinos por WhatsApp.",
  },
  skip: () => process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT,
});

// El link del turno (editar, liberar, aviso push) va con el editToken: cuenta
// solo los fallidos, para que nadie pruebe tokens a ritmo de bot.
const tokenTurnoLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: "Demasiados intentos. Probá de nuevo en unos minutos." },
  skip: () => process.env.NODE_ENV === "test" && !process.env.TEST_RATE_LIMIT,
});

module.exports = { loginLimiter, clienteLimiter, reservaLimiter, tokenTurnoLimiter };
