import { useCallback, useEffect, useId, useState } from "react";
import PropTypes from "prop-types";
import { IconoCerrar } from "../componentes/Iconos";
import { useNotificar } from "../componentes/notificar";
import { DEMORA_MS, debeInvitar, guardarDescarte, leerDescarte } from "../dominio/invitacionCuenta";
import { hayPromosDeAmigos } from "../dominio/tarjeta";
import comunes from "../estilos/comunes.module.css";
import ModalIngreso from "./ModalIngreso";
import { useSesionCliente } from "./sesion";
import estilos from "./Cuenta.module.css";

/**
 * Aviso chico en una esquina que invita a crear la cuenta. No es modal: no
 * toma el foco ni tapa la página, y se cierra con la cruz o «Ahora no». Las
 * reglas de cuándo aparece están en dominio/invitacionCuenta.js.
 */
const AvisoCuenta = ({ paso, confirmado }) => {
  const sesion = useSesionCliente();
  const notificar = useNotificar();
  const tituloId = useId();
  const [maduro, setMaduro] = useState(false);
  const [cerrado, setCerrado] = useState(false);
  const [modal, setModal] = useState(false);
  const [descartadaEn] = useState(leerDescarte);

  useEffect(() => {
    const t = setTimeout(() => setMaduro(true), DEMORA_MS);
    return () => clearTimeout(t);
  }, []);

  const descartar = useCallback(() => {
    guardarDescarte(Date.now());
    setCerrado(true);
  }, []);

  const alIngresar = useCallback(async () => {
    await sesion.refrescar();
    setModal(false);
    setCerrado(true);
    notificar("Listo: ya tenés tu tarjeta de sellos");
  }, [sesion, notificar]);

  const cerrarModal = useCallback(() => {
    setModal(false);
    descartar();
  }, [descartar]);

  if (modal) {
    return (
      <ModalIngreso
        modoInicial="crear"
        bajada="Cada 5 visitas, un corte gratis. Se aplica solo cuando reservás con tu cuenta."
        onListo={alIngresar}
        onCerrar={cerrarModal}
      />
    );
  }

  const visible =
    maduro &&
    !cerrado &&
    debeInvitar({
      cargando: sesion.cargando,
      cliente: sesion.cliente,
      paso,
      confirmado,
      descartadaEn,
      ahora: Date.now(),
      programaActivo: sesion.programa?.activo !== false,
    });
  if (!visible) return null;

  return (
    <aside className={estilos.aviso} aria-labelledby={tituloId}>
      <div className={estilos.avisoCabecera}>
        <p id={tituloId} className={estilos.avisoTitulo}>
          Tu corte gratis te espera
        </p>
        <button type="button" className={comunes.botonIcono} aria-label="Cerrar el aviso" onClick={descartar}>
          <IconoCerrar tamano={18} />
        </button>
      </div>
      <p className={estilos.avisoTexto}>
        Creá tu cuenta: cada visita suma un sello y <span className={estilos.premio}>con 5, el corte es gratis</span>.
        {hayPromosDeAmigos(sesion.programa) && " Además, promos para cuando venís con amigos."}
      </p>
      <div className={estilos.avisoAcciones}>
        <button type="button" className={`${comunes.btn} ${comunes.primario}`} onClick={() => setModal(true)}>
          Crear cuenta
        </button>
        <button type="button" className={`${comunes.btn} ${comunes.fantasma}`} onClick={descartar}>
          Ahora no
        </button>
      </div>
    </aside>
  );
};

AvisoCuenta.propTypes = {
  paso: PropTypes.number.isRequired,
  confirmado: PropTypes.object,
};

export default AvisoCuenta;
