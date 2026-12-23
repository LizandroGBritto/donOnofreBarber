import PropTypes from "prop-types";
import { casilleros, progreso, resumenTarjeta } from "../dominio/tarjeta";
import * as T from "../tiposProps";
import estilos from "./Cuenta.module.css";

/** Los 5 casilleros, cuántos hay y qué falta. */
const TarjetaSellos = ({ tarjeta, titulo = "Tu tarjeta" }) => (
  <div className={estilos.tarjeta}>
    <div className={estilos.tarjetaCabecera}>
      <p className={estilos.tarjetaTitulo}>{titulo}</p>
      <p className={estilos.tarjetaProgreso}>{progreso(tarjeta)}</p>
    </div>
    <ol className={estilos.casilleros} aria-label={`${progreso(tarjeta)} sellos`}>
      {casilleros(tarjeta).map((c) => (
        <li key={c.n} className={estilos.casillero} data-lleno={c.lleno} aria-label={c.lleno ? "Sellado" : "Vacío"}>
          {c.lleno ? "✓" : c.n}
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
