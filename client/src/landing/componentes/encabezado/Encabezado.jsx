import { Link } from "react-router-dom";
import PosteBarbero from "./PosteBarbero";
import { useSesionCliente } from "../../cuenta/sesion";
import { progreso } from "../../dominio/tarjeta";
import estilos from "./Encabezado.module.css";
import PropTypes from "prop-types";

/**
 * Barra fija con la marca y el acceso a la tarjeta de sellos. El poste gira
 * mientras el local está abierto.
 */
const Encabezado = ({ abierto }) => {
  const { cliente, tarjeta } = useSesionCliente();
  return (
    <header className={estilos.barra}>
      <div className={estilos.interior}>
        <a className={estilos.marca} href="#inicio" aria-label="Alonzo Style, inicio">
          <PosteBarbero girando={abierto} />
          <span className={estilos.nombre}>Alonzo Style</span>
        </a>
        <Link className={estilos.tarjeta} to="/mi-tarjeta">
          {cliente && tarjeta ? `Mi tarjeta · ${progreso(tarjeta)}` : "Mi tarjeta"}
        </Link>
      </div>
    </header>
  );
};

Encabezado.propTypes = { abierto: PropTypes.bool };

export default Encabezado;
