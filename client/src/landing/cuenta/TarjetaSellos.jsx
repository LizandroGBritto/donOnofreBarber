import PropTypes from "prop-types";
import tijera from "../assets/tarjeta/tijera.webp";
import { casilleros, progreso, resumenTarjeta } from "../dominio/tarjeta";
import * as T from "../tiposProps";
import estilos from "./Cuenta.module.css";

/**
 * Los 5 casilleros, cuántos hay y qué falta. El sello es la tijera del banner
 * (recortada de assets/escenario/mascota.webp), estampada con un giro distinto
 * en cada casillero.
 */
const TarjetaSellos = ({ tarjeta, titulo = "Tu tarjeta" }) => (
  <div className={estilos.tarjeta}>
    <div className={estilos.tarjetaCabecera}>
      <p className={estilos.tarjetaTitulo}>{titulo}</p>
      <p className={estilos.tarjetaProgreso}>{progreso(tarjeta)}</p>
    </div>
    <ol className={estilos.casilleros} aria-label={`${progreso(tarjeta)} sellos`}>
      {casilleros(tarjeta).map((c) => (
        <li key={c.n} className={estilos.casillero} data-lleno={c.lleno} aria-label={c.lleno ? "Sellado" : "Vacío"}>
          {c.lleno ? <img className={estilos.estampa} src={tijera} alt="" width="314" height="314" /> : c.n}
        </li>
      ))}
    </ol>
    <p className={estilos.tarjetaResumen}>{resumenTarjeta(tarjeta)}</p>
  </div>
);

TarjetaSellos.propTypes = {
  tarjeta: T.tarjeta.isRequired,
  titulo: PropTypes.string,
};

export default TarjetaSellos;
