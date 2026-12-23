/**
 * Limpieza de lo que llega en formularios y cuerpos de pedidos.
 *
 * `textoPlano`: para nombres y notas cortas que se guardan y se muestran (el
 * panel, la landing, los mensajes de WhatsApp). Saca caracteres de control,
 * los invisibles y los de dirección (U+202E y compañía, con los que se
 * disfraza un texto), los `<` y `>`, junta los espacios y corta al largo
 * máximo. React ya escapa al dibujar; esto es para todo lo demás (WhatsApp,
 * notificaciones, exportes) y para que nadie guarde basura de 10 KB.
 *
 * `sinOperadores`: saca de un objeto las claves que empiezan con `$` o tienen
 * un punto, a cualquier profundidad. Es lo que evita que un `{ "$ne": null }`
 * en el cuerpo de un pedido llegue como operador a una consulta de MongoDB.
 */
// Control C0 y C1, ceros de ancho, marcas y overrides de dirección, BOM.
const INVISIBLES =
  /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

const textoPlano = (valor, max = 120) => {
  if (typeof valor !== "string" && typeof valor !== "number") return "";
  return String(valor)
    .normalize("NFC")
    .replace(INVISIBLES, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
};

const PROFUNDIDAD_MAXIMA = 20;

const sinOperadores = (valor, profundidad = 0) => {
  if (profundidad > PROFUNDIDAD_MAXIMA) return undefined;
  if (Array.isArray(valor)) {
    return valor.map((v) => sinOperadores(v, profundidad + 1));
  }
  if (valor && typeof valor === "object" && !(valor instanceof Date) && !Buffer.isBuffer(valor)) {
    const limpio = {};
    for (const [clave, v] of Object.entries(valor)) {
      if (clave.startsWith("$") || clave.includes(".")) continue;
      if (clave === "__proto__" || clave === "constructor" || clave === "prototype") continue;
      limpio[clave] = sinOperadores(v, profundidad + 1);
    }
    return limpio;
  }
  return valor;
};

module.exports = { textoPlano, sinOperadores };
