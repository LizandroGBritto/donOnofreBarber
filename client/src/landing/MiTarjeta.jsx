import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ProveedorNotificaciones } from "./componentes/Notificaciones";
import FormIngreso from "./cuenta/FormIngreso";
import ProveedorSesion from "./cuenta/ProveedorSesion";
import { useSesionCliente } from "./cuenta/sesion";
import TarjetaSellos from "./cuenta/TarjetaSellos";
import { fechaCorta } from "./dominio/tarjeta";
import comunes from "./estilos/comunes.module.css";
import "./estilos/tokens.css";
import estilos from "./cuenta/Cuenta.module.css";

/** Contenido de /mi-tarjeta, ya dentro de la sesión. */
const ContenidoTarjeta = () => {
  const sesion = useSesionCliente();
  const [saliendo, setSaliendo] = useState(false);
  const { cliente, tarjeta } = sesion;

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

  return (
    <>
      <p className={estilos.bajada}>Hola, {cliente.nombre}.</p>
      {tarjeta && <TarjetaSellos tarjeta={tarjeta} />}

      {tarjeta?.estado === "completa" && tarjeta.premio && (
        <ul className={estilos.detalle}>
          <li>
            <span>Corte gratis</span>
            <span>{tarjeta.premio.reservado ? "Reservado para tu turno" : "Disponible"}</span>
          </li>
          {!tarjeta.premio.reservado && (
            <li>
              <span>Vence el</span>
              <span>{fechaCorta(tarjeta.premio.venceEl)}</span>
            </li>
          )}
        </ul>
      )}

      {tarjeta?.estado === "abierta" && tarjeta.sellos.length > 0 && (
        <ul className={estilos.detalle} aria-label="Tus sellos">
          {tarjeta.sellos.map((s, i) => (
            <li key={`${s.fecha}-${i}`}>
              <span>Sello del {fechaCorta(s.fecha)}</span>
              <span>vence el {fechaCorta(s.venceEl)}</span>
            </li>
          ))}
        </ul>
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
