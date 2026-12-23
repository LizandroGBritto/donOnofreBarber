import { Link } from "react-router-dom";
import PosteBarbero from "./PosteBarbero";
import { IconoPersona } from "../Iconos";
import { useSesionCliente } from "../../cuenta/sesion";
import { progreso } from "../../dominio/tarjeta";
import estilos from "./Encabezado.module.css";
import PropTypes from "prop-types";

/**
 * Barra fija con la marca y el acceso al perfil (la tarjeta de sellos). El
 * poste gira mientras el local está abierto. El acceso es solo un ícono: el
 * nombre accesible dice cuántos sellos lleva, y con sesión el borde se pinta.
 */
const Encabezado = ({ abierto }) => {
  const { cliente, tarjeta } = useSesionCliente();
  const etiqueta = cliente
    ? tarjeta
      ? `Mi tarjeta: ${progreso(tarjeta)} sellos`
      : "Mi tarjeta"
    : "Ingresar o crear cuenta";
  return (
    <header className={estilos.barra}>
      <div className={estilos.interior}>
        <a className={estilos.marca} href="#inicio" aria-label="Alonzo Style, inicio">
          <PosteBarbero girando={abierto} />
          <span className={estilos.nombre}>Alonzo Style</span>
        </a>
        <Link
          className={`${estilos.perfil} ${cliente ? estilos.conSesion : ""}`}
          to="/mi-tarjeta"
          aria-label={etiqueta}
          title={etiqueta}
        >
          <IconoPersona />
        </Link>
      </div>
    </header>
  );
};

Encabezado.propTypes = { abierto: PropTypes.bool };

export default Encabezado;
