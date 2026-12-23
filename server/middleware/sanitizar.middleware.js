const { sinOperadores } = require("../utils/sanitizar");

/**
 * Saca de body, query y params las claves que empiezan con `$` o tienen un
 * punto (y `__proto__`/`constructor`). Es la defensa general contra la
 * inyección de operadores de MongoDB; los controllers igual validan tipos.
 */
module.exports = (req, res, next) => {
  if (req.body && typeof req.body === "object") req.body = sinOperadores(req.body);
  if (req.params && typeof req.params === "object") req.params = sinOperadores(req.params);
  if (req.query && typeof req.query === "object") {
    // En Express 4 `req.query` es un getter cacheado: se reemplaza la propiedad.
    const limpia = sinOperadores(req.query);
    Object.defineProperty(req, "query", { value: limpia, writable: true, configurable: true });
  }
  next();
};
