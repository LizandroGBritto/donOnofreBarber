import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import PropTypes from "prop-types";
import Aviso from "./componentes/reserva/Aviso";
import TarjetaServicio from "./componentes/reserva/TarjetaServicio";
import {
  editarMiTurno,
  liberarMiTurno,
  listarServiciosDeBarbero,
  obtenerMiTurno,
  invalidarTurnos,
} from "./datos/clienteLanding";
import { fechaLarga, momentoDelTurno } from "./dominio/agenda";
import { celularValido, nombreValido } from "./dominio/celular";
import { guaranies } from "./dominio/formato";
import { useArrastreHorizontal } from "./hooks/useArrastreHorizontal";
import ParaguayDateUtil from "../utils/paraguayDate";
import comunes from "./estilos/comunes.module.css";
import "./estilos/tokens.css";
import cuenta from "./cuenta/Cuenta.module.css";
import reserva from "./componentes/reserva/Reserva.module.css";
import estilos from "./EditarTurno.module.css";

/**
 * /editar-turno/:turnoId — el cliente cambia los servicios, su nombre o su
 * celular, o libera el turno, con el link que recibió (`?t=<editToken>`). El
 * token también puede haber quedado guardado en este dispositivo al reservar.
 *
 * Con el mismo diseño que la landing. Los precios son los del barbero del
 * turno (antes se mostraban los del catálogo general). Todo lo decide el
 * servidor: el total que se ve es estimado, y un turno que ya pasó, se selló o
 * se cobró no se puede cambiar (responde 409).
 */
const ENLACE_INVALIDO = "Este enlace no es válido o ya expiró. Pedí uno nuevo por WhatsApp.";

/** Por qué el turno ya no se puede cambiar desde el link, o null. */
const motivoCerrado = (turno) => {
  if (!["reservado", "pagado"].includes(turno.estado) || turno.selladoEn || turno.premio?.origen === "dos_amigos") {
    return "Este turno ya fue atendido: no se puede cambiar desde el enlace.";
  }
  if (!momentoDelTurno(turno).isAfter(ParaguayDateUtil.now())) {
    return "El horario de este turno ya pasó: no se puede cambiar.";
  }
  return null;
};

const Recibo = ({ turno, elegidos, descuento }) => {
  const subtotal = elegidos.reduce((t, s) => t + (s.precio || 0), 0);
  return (
    <div className={reserva.recibo}>
      <div className={reserva.fila}>
        <span>Barbero</span>
        <span>{turno.barbero?.nombre || turno.nombreBarbero || "—"}</span>
      </div>
      <div className={reserva.fila}>
        <span>Cuándo</span>
        <span>
          {fechaLarga(turno.fecha)}, {turno.hora}
        </span>
      </div>
      {elegidos.map((s) => (
        <div key={s._id} className={reserva.fila}>
          <span>{s.nombre}</span>
          <span>{guaranies(s.precio)}</span>
        </div>
      ))}
      {descuento > 0 && (
        <div className={reserva.fila}>
          <span>Corte gratis de tu tarjeta</span>
          <span>−{guaranies(descuento)}</span>
        </div>
      )}
      <div className={`${reserva.fila} ${reserva.total}`}>
        <span>Total</span>
        <span>{guaranies(Math.max(0, subtotal - descuento))}</span>
      </div>
    </div>
  );
};

Recibo.propTypes = {
  turno: PropTypes.object.isRequired,
  elegidos: PropTypes.arrayOf(PropTypes.object).isRequired,
  descuento: PropTypes.number,
};

const Pagina = ({ children }) => (
  <div className={`landing ${cuenta.pagina}`}>
    <main className={`${comunes.contenedor} ${cuenta.contenido} ${estilos.contenido}`}>
      <p>
        <Link className={comunes.enlace} to="/">
          ← Volver a Alonzo Style
        </Link>
      </p>
      <h1 className={comunes.titulo}>Tu turno</h1>
      {children}
    </main>
  </div>
);

Pagina.propTypes = { children: PropTypes.node };

const EditarTurno = () => {
  const { turnoId } = useParams();
  const [searchParams] = useSearchParams();
  const tokenDeUrl = searchParams.get("t");
  const token = tokenDeUrl || localStorage.getItem(`editToken:${turnoId}`);

  const [estado, setEstado] = useState({ cargando: true, error: "", turno: null });
  const [servicios, setServicios] = useState({ cargando: true, lista: [] });
  const [elegidos, setElegidos] = useState([]);
  const [nombre, setNombre] = useState("");
  const [celular, setCelular] = useState("");
  const [tocados, setTocados] = useState({ nombre: false, celular: false });
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState(null); // { ok, texto }
  const [confirmarLiberar, setConfirmarLiberar] = useState(false);
  const [liberado, setLiberado] = useState(false);
  const carrilRef = useRef(null);
  useArrastreHorizontal(carrilRef, { activo: servicios.lista.length > 0 });

  useEffect(() => {
    document.title = "Tu turno · Alonzo Style";
  }, []);

  useEffect(() => {
    if (!token) {
      setEstado({ cargando: false, error: ENLACE_INVALIDO, turno: null });
      return undefined;
    }
    let vigente = true;
    obtenerMiTurno(turnoId, token)
      .then((turno) => {
        if (!vigente) return;
        if (!turno || !turno.nombreCliente) {
          setEstado({ cargando: false, error: ENLACE_INVALIDO, turno: null });
          return;
        }
        // Vino por el link: este dispositivo puede volver sin el `?t=`.
        if (tokenDeUrl) localStorage.setItem(`editToken:${turnoId}`, tokenDeUrl);
        setEstado({ cargando: false, error: "", turno });
        setNombre(turno.nombreCliente || "");
        setCelular(turno.numeroCliente || "");
      })
      .catch((error) => {
        if (!vigente) return;
        setEstado({
          cargando: false,
          turno: null,
          error:
            error?.response?.status === 404
              ? ENLACE_INVALIDO
              : "No pudimos cargar tu turno. Revisá tu conexión y volvé a intentar.",
        });
      });
    return () => {
      vigente = false;
    };
  }, [turnoId, token, tokenDeUrl]);

  const turno = estado.turno;
  const barberoId = turno?.barbero?._id || turno?.barbero || null;

  // Los servicios y precios del barbero de este turno.
  useEffect(() => {
    if (!barberoId) return undefined;
    let vigente = true;
    listarServiciosDeBarbero(String(barberoId))
      .then((lista) => {
        if (!vigente) return;
        setServicios({ cargando: false, lista });
        const delTurno = (turno.servicios || []).map((s) => String(s.servicioId || s._id || s));
        setElegidos(lista.filter((s) => delTurno.includes(String(s._id))).map((s) => s._id));
      })
      .catch(() => vigente && setServicios({ cargando: false, lista: [] }));
    return () => {
      vigente = false;
    };
  }, [barberoId, turno]);

  const alternar = useCallback(
    (id) => setElegidos((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
    []
  );

  const elegidosCompletos = useMemo(
    () => servicios.lista.filter((s) => elegidos.includes(s._id)),
    [servicios.lista, elegidos]
  );

  if (estado.cargando) {
    return (
      <Pagina>
        <p className={cuenta.bajada}>Cargando tu turno…</p>
      </Pagina>
    );
  }

  if (estado.error) {
    return (
      <Pagina>
        <Aviso
          accion={
            <Link className={comunes.enlace} to="/">
              Reservar un turno nuevo
            </Link>
          }
        >
          {estado.error}
        </Aviso>
      </Pagina>
    );
  }

  if (liberado) {
    return (
      <Pagina>
        <div className={estilos.listo} role="status">
          <p className={estilos.listoTitulo}>Liberaste tu turno</p>
          <p className={cuenta.bajada}>Ya quedó disponible para otra persona. ¡Te esperamos otro día!</p>
        </div>
        <Link className={`${comunes.btn} ${comunes.primario} ${comunes.bloque}`} to="/">
          Reservar otro turno
        </Link>
      </Pagina>
    );
  }

  const cerrado = motivoCerrado(turno);
  const conCorteGratis = Boolean(turno.premio?.tarjeta);
  const sigueConCorte = elegidosCompletos.some((s) => s.incluyeCorte || s.esCortePremio);
  const descuento = conCorteGratis && sigueConCorte ? turno.premio.descuento || 0 : 0;

  if (cerrado) {
    const deTurno = (turno.servicios || []).map((s) => ({
      _id: String(s.servicioId || s._id),
      nombre: s.nombre,
      precio: s.precio,
    }));
    return (
      <Pagina>
        <Aviso>{cerrado}</Aviso>
        <Recibo turno={turno} elegidos={deTurno} descuento={turno.premio?.descuento || 0} />
      </Pagina>
    );
  }

  const errorNombre = tocados.nombre && !nombreValido(nombre);
  const errorCelular = tocados.celular && !celularValido(celular);

  const guardar = async (e) => {
    e.preventDefault();
    setTocados({ nombre: true, celular: true });
    setMensaje(null);
    if (!nombreValido(nombre) || !celularValido(celular)) return;
    if (elegidos.length === 0) {
      setMensaje({ ok: false, texto: "Elegí al menos un servicio." });
      return;
    }
    setEnviando(true);
    try {
      const agenda = await editarMiTurno(turnoId, token, {
        nombreCliente: nombre.trim(),
        numeroCliente: celular.trim(),
        servicios: elegidos,
      });
      if (agenda) setEstado((s) => ({ ...s, turno: { ...s.turno, ...agenda, barbero: s.turno.barbero } }));
      setMensaje({ ok: true, texto: "Listo: guardamos los cambios de tu turno." });
    } catch (error) {
      const status = error?.response?.status;
      setMensaje({
        ok: false,
        texto:
          status === 403
            ? ENLACE_INVALIDO
            : error?.response?.data?.message || "No pudimos guardar los cambios. Probá de nuevo.",
      });
    } finally {
      setEnviando(false);
    }
  };

  const liberar = async () => {
    setEnviando(true);
    setMensaje(null);
    try {
      await liberarMiTurno(turnoId, token);
      localStorage.removeItem(`editToken:${turnoId}`);
      invalidarTurnos(barberoId ? String(barberoId) : undefined);
      setLiberado(true);
    } catch (error) {
      setConfirmarLiberar(false);
      setMensaje({
        ok: false,
        texto:
          error?.response?.status === 403
            ? ENLACE_INVALIDO
            : error?.response?.data?.message || "No pudimos liberar el turno. Probá de nuevo.",
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Pagina>
      <p className={cuenta.bajada}>Podés cambiar los servicios o tus datos, o liberar el turno si no podés venir.</p>

      <Recibo turno={turno} elegidos={elegidosCompletos} descuento={descuento} />
      {conCorteGratis && !sigueConCorte && (
        <p className={cuenta.bajada}>
          Sin un corte, este turno no usa el corte gratis: vuelve a tu tarjeta para la próxima.
        </p>
      )}

      <form className={reserva.formulario} noValidate onSubmit={guardar}>
        <section aria-labelledby="editar-servicios">
          <h2 id="editar-servicios" className={comunes.subtitulo}>
            Servicios
          </h2>
          {servicios.cargando ? (
            <p className={cuenta.bajada}>Cargando servicios…</p>
          ) : servicios.lista.length === 0 ? (
            <Aviso>No pudimos cargar los servicios de este barbero. Probá de nuevo en un rato.</Aviso>
          ) : (
            <div ref={carrilRef} className={reserva.carril} role="group" aria-label="Servicios">
              {servicios.lista.map((s) => (
                <TarjetaServicio key={s._id} servicio={s} elegido={elegidos.includes(s._id)} onAlternar={alternar} />
              ))}
            </div>
          )}
        </section>

        <div className={reserva.campo}>
          <label htmlFor="editar-nombre">Nombre completo</label>
          <input
            id="editar-nombre"
            className={reserva.entrada}
            type="text"
            autoComplete="name"
            value={nombre}
            maxLength={60}
            aria-invalid={errorNombre}
            aria-describedby="editar-nombre-ayuda"
            onChange={(e) => setNombre(e.target.value)}
            onBlur={() => setTocados((t) => ({ ...t, nombre: true }))}
          />
          <p id="editar-nombre-ayuda" className={reserva.ayuda} data-error={errorNombre}>
            {errorNombre ? "Escribí tu nombre (solo letras, de 3 a 60)." : ""}
          </p>
        </div>

        <div className={reserva.campo}>
          <label htmlFor="editar-celular">Celular</label>
          <input
            id="editar-celular"
            className={reserva.entrada}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={celular}
            maxLength={20}
            aria-invalid={errorCelular}
            aria-describedby="editar-celular-ayuda"
            onChange={(e) => setCelular(e.target.value)}
            onBlur={() => setTocados((t) => ({ ...t, celular: true }))}
          />
          <p id="editar-celular-ayuda" className={reserva.ayuda} data-error={errorCelular}>
            {errorCelular ? "Revisá el número: por ejemplo 0981 123 456." : ""}
          </p>
        </div>

        {mensaje && (
          <p className={estilos.mensaje} data-ok={mensaje.ok} role={mensaje.ok ? "status" : "alert"}>
            {mensaje.texto}
          </p>
        )}

        <button
          type="submit"
          className={`${comunes.btn} ${comunes.primario} ${comunes.bloque}`}
          disabled={enviando}
        >
          {enviando && !confirmarLiberar ? "Guardando…" : "Guardar cambios"}
        </button>
      </form>

      {confirmarLiberar ? (
        <div className={estilos.confirmar} role="group" aria-labelledby="liberar-titulo">
          <p id="liberar-titulo" className={estilos.confirmarTitulo}>
            ¿Liberar el turno?
          </p>
          <p className={cuenta.bajada}>Se borran tus datos y el horario queda libre para otra persona.</p>
          <div className={estilos.confirmarAcciones}>
            <button
              type="button"
              className={`${comunes.btn} ${comunes.primario}`}
              onClick={liberar}
              disabled={enviando}
            >
              {enviando ? "Liberando…" : "Sí, liberar"}
            </button>
            <button
              type="button"
              className={`${comunes.btn} ${comunes.fantasma}`}
              onClick={() => setConfirmarLiberar(false)}
              disabled={enviando}
            >
              No, mantener
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`${comunes.btn} ${comunes.fantasma} ${comunes.bloque}`}
          onClick={() => setConfirmarLiberar(true)}
          disabled={enviando}
        >
          No puedo ir: liberar el turno
        </button>
      )}
    </Pagina>
  );
};

export default EditarTurno;
