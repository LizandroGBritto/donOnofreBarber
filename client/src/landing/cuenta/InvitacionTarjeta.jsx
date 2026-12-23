import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { vincularTurno } from "../datos/clienteCuenta";
import { useNotificar } from "../componentes/notificar";
import comunes from "../estilos/comunes.module.css";
import * as T from "../tiposProps";
import ModalIngreso from "./ModalIngreso";
import { useSesionCliente } from "./sesion";
import TarjetaSellos from "./TarjetaSellos";
import estilos from "./Cuenta.module.css";

/**
 * Bloque de la tarjeta de sellos en el ticket.
 *
 * - Reservó con la sesión iniciada: muestra la tarjeta (o que usó el corte gratis).
 * - Sin sesión: invita a crear la cuenta; al entrar o registrarse desde acá, el
 *   servidor suma este turno con su editToken.
 */
const InvitacionTarjeta = ({ turno, resultado }) => {
  const sesion = useSesionCliente();
  const notificar = useNotificar();
  const [abierto, setAbierto] = useState(false);
  // null: no se intentó; true/false: lo que respondió el servidor al vincular.
  const [vinculado, setVinculado] = useState(null);
  const [vinculando, setVinculando] = useState(false);
  const datosTurno = turno.editToken ? { turnoId: turno._id, editToken: turno.editToken } : undefined;

  const alIngresar = useCallback(
    async (respuesta) => {
      await sesion.refrescar();
      setAbierto(false);
      setVinculado(Boolean(respuesta?.turnoVinculado));
      notificar(respuesta?.turnoVinculado ? "Listo: este turno suma a tu tarjeta" : "Entraste a tu cuenta");
    },
    [sesion, notificar]
  );

  const sumarConSesion = async () => {
    setVinculando(true);
    try {
      const respuesta = await vincularTurno(datosTurno);
      sesion.actualizarTarjeta(respuesta.tarjeta);
      setVinculado(true);
    } catch {
      setVinculado(false);
    } finally {
      setVinculando(false);
    }
  };

  const verTarjeta = (
    <Link className={comunes.enlace} to="/mi-tarjeta">
      Ver mi tarjeta
    </Link>
  );

  const pausada = sesion.programa?.activo === false;

  // Reservó con la sesión iniciada.
  if (resultado?.tarjeta) {
    if (resultado.premioAplicado) {
      return (
        <div className={estilos.invitacion}>
          <p className={estilos.invitacionTitulo}>
            <span className={estilos.premio}>Corte gratis</span> con tu tarjeta
          </p>
          <p className={estilos.bajada}>
            Este turno usa el premio de tu tarjeta. Cuando pase, empezás una tarjeta nueva.
          </p>
          {verTarjeta}
        </div>
      );
    }
    // Pausada o suspendida: el turno no suma, no se promete.
    if (pausada || resultado.tarjeta.suspendida) return null;
    return (
      <div className={estilos.invitacion}>
        <TarjetaSellos tarjeta={resultado.tarjeta} titulo="Este turno suma a tu tarjeta" />
        <p className={comunes.letraChica}>El sello lo pone el barbero cuando te atiende.</p>
        {verTarjeta}
      </div>
    );
  }

  // Con la tarjeta pausada desde el panel, el ticket no invita ni promete sellos.
  if (pausada) return null;

  if (vinculado && sesion.tarjeta) {
    return (
      <div className={estilos.invitacion}>
        <TarjetaSellos tarjeta={sesion.tarjeta} titulo="Este turno suma a tu tarjeta" />
        <p className={comunes.letraChica}>El sello lo pone el barbero cuando te atiende.</p>
        {verTarjeta}
      </div>
    );
  }

  if (sesion.cliente) {
    return (
      <div className={estilos.invitacion}>
        <p className={estilos.invitacionTitulo}>Hola, {sesion.cliente.nombre}</p>
        {vinculado === false ? (
          <p className={estilos.bajada}>Este turno no se pudo sumar a tu tarjeta.</p>
        ) : (
          datosTurno && (
            <button
              type="button"
              className={`${comunes.btn} ${comunes.primario} ${comunes.bloque}`}
              onClick={sumarConSesion}
              disabled={vinculando}
            >
              {vinculando ? "Sumando…" : "Sumar este turno a mi tarjeta"}
            </button>
          )
        )}
        {verTarjeta}
      </div>
    );
  }

  if (sesion.cargando) return null;

  return (
    <div className={estilos.invitacion}>
      <p className={estilos.invitacionTitulo}>Sumá este turno a tu tarjeta de sellos</p>
      <ul className={estilos.beneficios}>
        <li>
          Cada visita suma un sello. <span className={estilos.premio}>Con 5, el corte es gratis.</span>
        </li>
        <li>El corte gratis se aplica solo cuando reservás con tu cuenta.</li>
        <li>Entrás con Google o con tu email, sin formularios largos.</li>
      </ul>
      <button
        type="button"
        className={`${comunes.btn} ${comunes.primario} ${comunes.bloque}`}
        onClick={() => setAbierto(true)}
      >
        Crear cuenta o entrar
      </button>
      {abierto && <ModalIngreso turno={datosTurno} onListo={alIngresar} onCerrar={() => setAbierto(false)} />}
    </div>
  );
};

InvitacionTarjeta.propTypes = {
  turno: T.turnoConfirmado.isRequired,
  resultado: T.resultadoReserva,
};

export default InvitacionTarjeta;
