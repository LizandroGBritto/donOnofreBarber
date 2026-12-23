const { OAuth2Client } = require("google-auth-library");

/**
 * Login con Google de los clientes (Google Identity Services).
 *
 * El navegador recibe de Google un ID token (un JWT firmado por Google) y nos
 * lo manda. Acá se verifica la firma con las claves públicas de Google, que la
 * audiencia sea NUESTRO Client ID y que el email esté verificado. No se usa el
 * secreto del cliente OAuth: este flujo no lo necesita.
 *
 * GOOGLE_CLIENT_ID se lee en cada llamada (no al cargar el módulo) para que la
 * falta de la variable se detecte siempre, también en los tests.
 */
let cliente = null;
let clienteDe = null;

const clientIdConfigurado = () => process.env.GOOGLE_CLIENT_ID || null;

class GoogleNoConfigurado extends Error {}
class TokenGoogleInvalido extends Error {}

/**
 * Devuelve `{ sub, email, nombre }` de un ID token válido.
 * Lanza GoogleNoConfigurado sin GOOGLE_CLIENT_ID y TokenGoogleInvalido si el
 * token no es de Google, no es para esta app, venció o el email no está
 * verificado.
 */
const verificarTokenGoogle = async (idToken) => {
  const clientId = clientIdConfigurado();
  if (!clientId) throw new GoogleNoConfigurado("GOOGLE_CLIENT_ID no está configurado");
  if (typeof idToken !== "string" || !idToken) {
    throw new TokenGoogleInvalido("Falta el token de Google");
  }

  if (!cliente || clienteDe !== clientId) {
    cliente = new OAuth2Client(clientId);
    clienteDe = clientId;
  }

  let payload;
  try {
    const ticket = await cliente.verifyIdToken({ idToken, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    throw new TokenGoogleInvalido("Token de Google inválido");
  }

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new TokenGoogleInvalido("Google no confirmó el email de esta cuenta");
  }

  return {
    sub: payload.sub,
    email: String(payload.email).toLowerCase(),
    nombre: payload.name || payload.given_name || "",
  };
};

module.exports = {
  verificarTokenGoogle,
  clientIdConfigurado,
  GoogleNoConfigurado,
  TokenGoogleInvalido,
};
