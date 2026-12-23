import { useEffect } from "react";
import { Link } from "react-router-dom";
import { obtenerContacto, obtenerUbicacion } from "./datos/clienteLanding";
import { usePeticion } from "./datos/usePeticion";
import comunes from "./estilos/comunes.module.css";
import "./estilos/tokens.css";
import estilos from "./Privacidad.module.css";

// Fecha de la última versión del texto. Cambiarla cada vez que cambie qué datos
// se piden o para qué (por ejemplo, cuando lleguen las cuentas de cliente).
const ACTUALIZADA = "24 de diciembre de 2026";

/**
 * Política de privacidad (/privacidad). Describe lo que el sitio hace HOY: si
 * se agrega un dato o un servicio de terceros, este texto se actualiza en el
 * mismo cambio. Los datos de contacto salen del panel, no van escritos acá.
 */
const Privacidad = () => {
  const contacto = usePeticion(obtenerContacto, []);
  const ubicacion = usePeticion(obtenerUbicacion, []);
  const c = contacto.datos;

  useEffect(() => {
    document.title = "Política de privacidad · Alonzo Style";
  }, []);

  return (
    <div className={`landing ${estilos.pagina}`}>
      <main className={`${comunes.contenedor} ${estilos.texto}`}>
        <p>
          <Link className={comunes.enlace} to="/">
            ← Volver a Alonzo Style
          </Link>
        </p>
        <h1 className={comunes.titulo}>Política de privacidad</h1>
        <p className={comunes.letraChica}>Última actualización: {ACTUALIZADA}.</p>

        <h2 className={comunes.subtitulo}>Quiénes somos</h2>
        <p>
          Alonzo Style es una barbería. Somos responsables de los datos que dejás en este sitio al
          reservar un turno.
        </p>
        {/* La dirección se escribe libre en el panel ("Sobre Gral. Artigas c/…"): va
            sola, sin armar una frase alrededor que dependa de cómo empieza. */}
        {ubicacion.datos?.direccion && <p>Dirección: {ubicacion.datos.direccion}.</p>}

        <h2 className={comunes.subtitulo}>Qué datos pedimos y para qué</h2>
        <ul>
          <li>
            <strong>Nombre y celular</strong>, al reservar: para saber quién viene, para que el
            barbero pueda contactarte por tu turno y para avisarte antes de la hora.
          </li>
          <li>
            <strong>El turno que elegiste</strong> (día, hora, barbero y servicios), para
            organizar la agenda del local.
          </li>
        </ul>
        <p>
          No vendemos ni compartimos tus datos con nadie para publicidad. Solo los ve el equipo de
          la barbería.
        </p>

        <h2 className={comunes.subtitulo}>Cuenta y tarjeta de sellos (opcional)</h2>
        <p>
          Reservar no requiere cuenta. Si creás una para la tarjeta de sellos, guardamos:
        </p>
        <ul>
          <li>
            <strong>Nombre y email</strong>, para identificarte. Si entrás con Google, Google nos
            confirma tu nombre y tu email; no recibimos tu contraseña de Google ni nada más de tu
            cuenta.
          </li>
          <li>
            <strong>Una contraseña</strong>, si elegís entrar con email. Se guarda cifrada: nadie
            de la barbería puede leerla. Si la olvidás, la barbería puede darte una nueva.
          </li>
          <li>
            <strong>Tu celular</strong>, si reservás con la cuenta, para completarlo solo la
            próxima vez.
          </li>
          <li>
            <strong>Tus sellos</strong>: qué turno sumó cada uno, con qué barbero y cuándo, y si
            usaste el corte gratis. Los sellos vencen a los 90 días.
          </li>
          <li>
            <strong>El historial de tu tarjeta</strong>: cada sello, promo o ajuste que hace el
            local, quién lo hizo y el motivo. En las promos de amigos se anota el nombre que nos
            das de quien te acompañó, solo para revisar la promo.
          </li>
        </ul>
        <p>
          La sesión de la cuenta queda guardada en tu navegador con una cookie, hasta que salgas o
          pasen 90 días.
        </p>

        <h2 className={comunes.subtitulo}>Qué se guarda en tu dispositivo</h2>
        <ul>
          <li>
            Una clave de tu reserva, para que desde el mismo teléfono puedas modificar o cancelar
            el turno sin crear una cuenta.
          </li>
          <li>
            Si activás el aviso antes del turno, tu navegador nos da una dirección para mandarte
            esa notificación. Se usa solo para ese aviso.
          </li>
        </ul>

        <h2 className={comunes.subtitulo}>Servicios de terceros</h2>
        <p>Para mostrar el sitio usamos servicios externos que reciben tu dirección IP:</p>
        <ul>
          <li>Google Fonts, para las tipografías.</li>
          <li>OpenStreetMap, para el mapa de cómo llegar.</li>
          <li>Google, solo si elegís entrar a tu cuenta con Google.</li>
          <li>Elfsight, para mostrar nuestras publicaciones de Instagram.</li>
          <li>El servicio de notificaciones de tu navegador, si activás el aviso del turno.</li>
        </ul>

        <h2 className={comunes.subtitulo}>Cuánto tiempo los guardamos</h2>
        <p>
          Guardamos los datos de tus turnos mientras sean útiles para atenderte y llevar la agenda
          del local. Podés pedirnos que los borremos cuando quieras.
        </p>

        <h2 className={comunes.subtitulo}>Tus derechos</h2>
        <p>
          Podés pedir ver, corregir o borrar tus datos. Escribinos por cualquiera de estos medios:
        </p>
        <ul>
          {c?.whatsapp && <li>WhatsApp: {c.whatsapp}</li>}
          {c?.correo && <li>Correo: {c.correo}</li>}
          {c?.instagram && <li>Instagram: {c.instagram}</li>}
          {!c?.whatsapp && !c?.correo && !c?.instagram && <li>En el local, a cualquier barbero.</li>}
        </ul>
      </main>
    </div>
  );
};

export default Privacidad;
