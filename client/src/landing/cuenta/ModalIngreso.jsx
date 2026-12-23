import { useEffect, useId, useRef } from "react";
import PropTypes from "prop-types";
import { IconoCerrar } from "../componentes/Iconos";
import comunes from "../estilos/comunes.module.css";
import FormIngreso from "./FormIngreso";
import estilos from "./Cuenta.module.css";

const ENFOCABLES = 'button:not([disabled]), input:not([disabled]), a[href], iframe, [tabindex]:not([tabindex="-1"])';

/**
 * Ventana para entrar o crear la cuenta (desde el ticket o desde el aviso de
 * la landing). Escape o la cruz la cierran; el foco no sale mientras está
 * abierta.
 */
const ModalIngreso = ({
  turno,
  bajada = "Cada 5 visitas, un corte gratis. Este turno ya suma.",
  modoInicial,
  onListo,
  onCerrar,
}) => {
  const cajaRef = useRef(null);
  const tituloId = useId();

  useEffect(() => {
    cajaRef.current?.querySelector("input, button")?.focus();
  }, []);

  useEffect(() => {
    const alTeclear = (evento) => {
      if (evento.key === "Escape") {
        evento.preventDefault();
        onCerrar();
        return;
      }
      if (evento.key !== "Tab" || !cajaRef.current) return;
      const enfocables = [...cajaRef.current.querySelectorAll(ENFOCABLES)];
      if (!enfocables.length) return;
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      if (evento.shiftKey && document.activeElement === primero) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  return (
    <div className={estilos.fondo}>
      <div ref={cajaRef} className={estilos.caja} role="dialog" aria-modal="true" aria-labelledby={tituloId}>
        <div className={estilos.cabeceraModal}>
          <h2 id={tituloId} className={estilos.tituloModal}>
            Tu tarjeta de sellos
          </h2>
          <button type="button" className={comunes.botonIcono} aria-label="Cerrar" onClick={onCerrar}>
            <IconoCerrar />
          </button>
        </div>
        <p className={estilos.bajada}>{bajada}</p>
        <FormIngreso turno={turno} modoInicial={modoInicial} onListo={onListo} />
      </div>
    </div>
  );
};

ModalIngreso.propTypes = {
  turno: PropTypes.shape({ turnoId: PropTypes.string, editToken: PropTypes.string }),
  bajada: PropTypes.string,
  modoInicial: PropTypes.oneOf(["crear", "entrar"]),
  onListo: PropTypes.func.isRequired,
  onCerrar: PropTypes.func.isRequired,
};

export default ModalIngreso;
