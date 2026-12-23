import { useEffect, useId, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  googleClientId,
  ingresarConEmail,
  ingresarConGoogle,
  registrarCuenta,
} from "../datos/clienteCuenta";
import { cargarGoogle } from "./googleIdentity";
import comunes from "../estilos/comunes.module.css";
import estilos from "./Cuenta.module.css";

const mensajeDeError = (error) =>
  error?.response?.data?.message ||
  (error?.response ? "No pudimos completar el ingreso. Probá de nuevo." : "Sin conexión. Probá de nuevo.");

/**
 * Botón de Google (Google Identity Services). Sin Client ID no se muestra; si
 * el script no carga, tampoco: queda el ingreso con email.
 */
const BotonGoogle = ({ onCredencial, deshabilitado }) => {
  const contenedorRef = useRef(null);
  const onCredencialRef = useRef(onCredencial);
  onCredencialRef.current = onCredencial;
  const [fallo, setFallo] = useState(false);
  const clientId = googleClientId();

  useEffect(() => {
    if (!clientId) return undefined;
    let vigente = true;
    cargarGoogle()
      .then((id) => {
        if (!vigente || !contenedorRef.current) return;
        id.initialize({
          client_id: clientId,
          callback: (respuesta) => onCredencialRef.current(respuesta.credential),
        });
        id.renderButton(contenedorRef.current, {
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text: "continue_with",
          locale: "es",
          width: Math.min(contenedorRef.current.offsetWidth || 320, 400),
        });
      })
      .catch(() => vigente && setFallo(true));
    return () => {
      vigente = false;
    };
  }, [clientId]);

  if (!clientId || fallo) return null;
  return (
    <>
      <div
        ref={contenedorRef}
        className={estilos.google}
        aria-busy={deshabilitado}
        style={deshabilitado ? { pointerEvents: "none", opacity: 0.5 } : undefined}
      />
      <p className={estilos.separador}>o con tu email</p>
    </>
  );
};

BotonGoogle.propTypes = {
  onCredencial: PropTypes.func.isRequired,
  deshabilitado: PropTypes.bool,
};

/**
 * Entrar o crear la cuenta. `turno` (`{ turnoId, editToken }`) es el turno
 * recién reservado: si viene, el servidor lo suma a la cuenta. `onListo` recibe
 * la respuesta del servidor (`{ cliente, turnoVinculado }`).
 */
const FormIngreso = ({ turno, modoInicial = "crear", onListo }) => {
  const [modo, setModo] = useState(modoInicial);
  const [campos, setCampos] = useState({ nombre: "", email: "", password: "" });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  const cambiar = (campo) => (e) => setCampos((c) => ({ ...c, [campo]: e.target.value }));

  const ejecutar = async (pedido) => {
    setEnviando(true);
    setError("");
    try {
      const respuesta = await pedido();
      await onListo(respuesta);
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const enviar = (e) => {
    e.preventDefault();
    if (enviando) return;
    const email = campos.email.trim();
    if (modo === "crear") {
      if (campos.nombre.trim().length < 3) return setError("Escribí tu nombre, al menos 3 letras.");
      if (campos.password.length < 8) return setError("La contraseña tiene que tener al menos 8 caracteres.");
      return ejecutar(() => registrarCuenta({ nombre: campos.nombre.trim(), email, password: campos.password, turno }));
    }
    return ejecutar(() => ingresarConEmail({ email, password: campos.password, turno }));
  };

  const conGoogle = (credencial) => ejecutar(() => ingresarConGoogle({ credencial, turno }));

  const pestana = (valor, texto) => (
    <button
      type="button"
      role="tab"
      className={estilos.pestana}
      aria-selected={modo === valor}
      onClick={() => {
        setModo(valor);
        setError("");
      }}
    >
      {texto}
    </button>
  );

  return (
    <div className={estilos.formIngreso}>
      <div className={estilos.pestanas} role="tablist" aria-label="Cuenta">
        {pestana("crear", "Crear cuenta")}
        {pestana("entrar", "Ya tengo cuenta")}
      </div>

      <BotonGoogle onCredencial={conGoogle} deshabilitado={enviando} />

      <form className={estilos.formIngreso} noValidate onSubmit={enviar}>
        {modo === "crear" && (
          <div className={estilos.campo}>
            <label htmlFor={`${id}-nombre`}>Nombre</label>
            <input
              id={`${id}-nombre`}
              className={estilos.entrada}
              type="text"
              autoComplete="name"
              maxLength={60}
              value={campos.nombre}
              onChange={cambiar("nombre")}
            />
          </div>
        )}
        <div className={estilos.campo}>
          <label htmlFor={`${id}-email`}>Email</label>
          <input
            id={`${id}-email`}
            className={estilos.entrada}
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={120}
            value={campos.email}
            onChange={cambiar("email")}
          />
        </div>
        <div className={estilos.campo}>
          <label htmlFor={`${id}-password`}>Contraseña</label>
          <input
            id={`${id}-password`}
            className={estilos.entrada}
            type="password"
            autoComplete={modo === "crear" ? "new-password" : "current-password"}
            maxLength={72}
            value={campos.password}
            onChange={cambiar("password")}
          />
        </div>

        {error && (
          <p className={estilos.error} role="alert">
            <strong>Atención: </strong>
            {error}
          </p>
        )}

        <button type="submit" className={`${comunes.btn} ${comunes.primario} ${comunes.bloque}`} disabled={enviando}>
          {enviando ? "Un momento…" : modo === "crear" ? "Crear cuenta" : "Entrar"}
        </button>
        {modo === "entrar" && (
          <p className={comunes.letraChica}>
            ¿Te olvidaste la contraseña? Pedile a la barbería que te la restablezca.
          </p>
        )}
      </form>
    </div>
  );
};

FormIngreso.propTypes = {
  turno: PropTypes.shape({ turnoId: PropTypes.string, editToken: PropTypes.string }),
  modoInicial: PropTypes.oneOf(["crear", "entrar"]),
  onListo: PropTypes.func.isRequired,
};

export default FormIngreso;
