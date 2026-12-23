import { promocionesActivas } from "../dominio/tarjeta";
import * as T from "../tiposProps";
import estilos from "./Cuenta.module.css";

/**
 * "Promociones activas" de «Mi tarjeta». Los textos son fijos; el panel decide
 * cuáles se ven. Las de amigos las confirma el local en el momento.
 */
const Promociones = ({ programa }) => {
  const promos = promocionesActivas(programa);
  if (!promos.length) return null;
  const hayDeAmigos = promos.some((p) => p.clave !== "visita");
  return (
    <section className={estilos.promos} aria-labelledby="promos-titulo">
      <h2 id="promos-titulo" className={estilos.promosTitulo}>
        Promociones activas
      </h2>
      <ul className={estilos.promosLista}>
        {promos.map((p) => (
          <li key={p.clave} className={estilos.promo}>
            <p className={estilos.promoTitulo}>{p.titulo}</p>
            <p className={estilos.promoTexto}>{p.texto}</p>
          </li>
        ))}
      </ul>
      {hayDeAmigos && (
        <p className={estilos.sujeto}>
          Sujeto a revisión: las promos de amigos las confirma el local cuando te atiende.
        </p>
      )}
    </section>
  );
};

Promociones.propTypes = { programa: T.programa };

export default Promociones;
