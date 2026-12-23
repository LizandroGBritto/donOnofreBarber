import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PropTypes from "prop-types";
import { ProveedorNotificaciones } from "./componentes/Notificaciones";
import FormIngreso from "./cuenta/FormIngreso";
import Promociones from "./cuenta/Promociones";
import ProveedorSesion from "./cuenta/ProveedorSesion";
import { useSesionCliente } from "./cuenta/sesion";
import TarjetaSellos from "./cuenta/TarjetaSellos";
import { obtenerContacto } from "./datos/clienteLanding";
import { soloDigitos } from "./dominio/formato";
import { ORIGEN_SELLO, fechaCorta } from "./dominio/tarjeta";
import comunes from "./estilos/comunes.module.css";
import "./estilos/tokens.css";
import estilos from "./cuenta/Cuenta.module.css";

/**
 * Aviso de tarjeta suspendida (desde el panel). Ofrece el WhatsApp del local si
 * está cargado.
 */
const AvisoSuspendida = () => {
  const [whatsapp, setWhatsapp] = useState("");
  useEffect(() => {
    let vigente = true;
    obtenerContacto()
      .then((c) => vigente && setWhatsapp(soloDigitos(c?.whatsapp)))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, []);
  return (
    <div className={estilos.suspendida} role="status">
      <p className={estilos.suspendidaTitulo}>Tu tarjeta está suspendida</p>
      <p className={estilos.bajada}>
        Por ahora no suma sellos ni se puede usar el corte gratis. Tus sellos quedan guardados tal
        como estaban. Si creés que es un error, contactá a administración.
      </p>
      {whatsapp && (
        <a
          className={`${comunes.btn} ${comunes.fantasma} ${comunes.bloque}`}
          href={`https://wa.me/${whatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Escribir a administración
        </a>
      )}
    </div>
  );
};

const DetalleSellos = ({ tarjeta }) => (
  <>
    {tarjeta.estado === "completa" && tarjeta.premio && (
      <ul className={estilos.detalle}>
        <li>
          <span>Corte gratis</span>
          <span>{tarjeta.premio.reservado ? "Reservado para tu turno" : "Disponible"}</span>
        </li>
        {!tarjeta.premio.reservado && tarjeta.premio.venceEl && (
          <li>
            <span>Vence el</span>
            <span>{fechaCorta(tarjeta.premio.venceEl)}</span>
          </li>
        )}
      </ul>
    )}

    {tarjeta.estado === "abierta" && tarjeta.sellos.length > 0 && (
      <ul className={estilos.detalle} aria-label="Tus sellos">
        {tarjeta.sellos.map((s, i) => (
          <li key={s._id || `${s.fecha}-${i}`}>
            <span>
              {ORIGEN_SELLO[s.origen] || "Sello"} · {fechaCorta(s.fecha)}
            </span>
            <span>vence el {fechaCorta(s.venceEl)}</span>
          </li>
        ))}
      </ul>
    )}

    {tarjeta.enEspera > 0 && (
      <p className={estilos.bajada}>
        {tarjeta.enEspera === 1
          ? "Tenés 1 sello esperando: entra en tu próxima tarjeta."
          : `Tenés ${tarjeta.enEspera} sellos esperando: entran en tu próxima tarjeta.`}
      </p>
    )}
  </>
);

DetalleSellos.propTypes = { tarjeta: PropTypes.object.isRequired };

/** Contenido de /mi-tarjeta, ya dentro de la sesión. */
const ContenidoTarjeta = () => {
  const sesion = useSesionCliente();
  const [saliendo, setSaliendo] = useState(false);
  const { cliente, tarjeta, programa } = sesion;

  if (sesion.cargando) return <p className={estilos.bajada}>Cargando…</p>;

  if (!cliente) {
    return (
      <>
        <p className={estilos.bajada}>
          Cada visita suma un sello y con 5 el corte es gratis. Se aplica solo cuando reservás con tu cuenta.
        </p>
        <FormIngreso modoInicial="entrar" onListo={() => sesion.refrescar()} />
      </>
    );
  }

  const salir = async () => {
    setSaliendo(true);
    try {
      await sesion.salir();
    } finally {
      setSaliendo(false);
    }
  };

  const suspendida = Boolean(tarjeta?.suspendida);
  const pausada = programa?.activo === false;

  return (
    <>
      <p className={estilos.bajada}>Hola, {cliente.nombre}.</p>

      {suspendida ? (
        <AvisoSuspendida />
      ) : (
        <>
          {tarjeta && <TarjetaSellos tarjeta={tarjeta} />}
          {tarjeta && <DetalleSellos tarjeta={tarjeta} />}
          {pausada ? (
            <p className={estilos.pausa}>
              La tarjeta de sellos está en pausa: por ahora las visitas no suman sellos. Si ya ganaste
              un corte gratis, lo podés usar hasta que venza.
            </p>
          ) : (
            <Promociones programa={programa} />
          )}
        </>
      )}

      <Link className={`${comunes.btn} ${comunes.primario} ${comunes.bloque}`} to="/">
        Reservar un turno
      </Link>
      <button
        type="button"
        className={`${comunes.btn} ${comunes.fantasma} ${comunes.bloque}`}
        onClick={salir}
        disabled={saliendo}
      >
        Salir de mi cuenta
      </button>
      <p className={comunes.letraChica}>
        Los sellos vencen a los 90 días. El corte gratis vence a los 90 días de completar la tarjeta.
      </p>
    </>
  );
};

/** /mi-tarjeta: la tarjeta de sellos de la cuenta, o el ingreso. */
const MiTarjeta = () => {
  useEffect(() => {
    document.title = "Mi tarjeta · Alonzo Style";
  }, []);

  return (
    <ProveedorNotificaciones>
      <ProveedorSesion>
        <div className={`landing ${estilos.pagina}`}>
          <main className={`${comunes.contenedor} ${estilos.contenido}`}>
            <p>
              <Link className={comunes.enlace} to="/">
                ← Volver a Alonzo Style
              </Link>
            </p>
            <h1 className={comunes.titulo}>Mi tarjeta de sellos</h1>
            <ContenidoTarjeta />
          </main>
        </div>
      </ProveedorSesion>
    </ProveedorNotificaciones>
  );
};

export default MiTarjeta;
