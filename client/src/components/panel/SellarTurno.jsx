import { useState } from "react";
import PropTypes from "prop-types";
import { Badge, Button, Label, Modal, TextInput } from "flowbite-react";
import axios from "axios";
import config from "../../config/api.config";
import ParaguayDateUtil from "../../utils/paraguayDate";
import BuscarCliente from "./BuscarCliente";
import { useProgramaTarjeta } from "./useProgramaTarjeta";
import { guaranies, mensajeDeError } from "./tarjetaPanel";

/**
 * La tarjeta de sellos en una fila de Turnos, sin entrar al detalle:
 *   - turno con cuenta: "Sellar" y "Promo" (trajo un amigo: +2 sellos; vino con
 *     dos amigos: el corte de hoy es gratis);
 *   - turno sin cuenta: "Asociar cuenta" (buscar la del cliente que está ahí);
 *   - ya sellado o corte gratis: la marca.
 * Las reglas las valida el servidor; acá solo se evita ofrecer lo que va a
 * rechazar.
 */
const esDeUnDiaFuturo = (fecha) =>
  ParaguayDateUtil.startOfDay(fecha).isAfter(ParaguayDateUtil.startOfDay());

const post = (ruta, cuerpo = {}) =>
  axios.post(config.getApiUrl(ruta), cuerpo, { withCredentials: true });

const textoTarjeta = (t) => {
  if (!t) return "Sellado";
  const enEspera = t.enEspera ? ` (+${t.enEspera} para la próxima)` : "";
  return t.estado === "completa"
    ? `¡Tarjeta completa! Próximo corte gratis${enEspera}`
    : `Sellado: ${t.sellos?.length ?? "?"} de ${t.sellosParaPremio ?? 5}`;
};

const AsociarCuenta = ({ turno, onActualizado }) => {
  const [abierto, setAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const asociar = async (cliente) => {
    setEnviando(true);
    setError("");
    try {
      await post(`/api/agenda/${turno._id}/asociar-cliente`, { clienteId: cliente._id });
      setAbierto(false);
      onActualizado({ ...turno, cliente: cliente._id });
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo asociar la cuenta"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <Button size="sm" color="light" onClick={() => setAbierto(true)}>
        Asociar cuenta
      </Button>
      <Modal show={abierto} onClose={() => setAbierto(false)} size="md">
        <Modal.Header>Asociar la cuenta del cliente</Modal.Header>
        <Modal.Body>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-gray-700">
              Turno de <strong>{turno.nombreCliente || "—"}</strong>, {turno.hora}. Buscá su cuenta y
              elegila: el turno queda a su nombre y ya se puede sellar.
            </p>
            <BuscarCliente onElegir={asociar} ocupado={enviando} />
            <p className="text-xs text-gray-600">
              ¿No tiene cuenta? Que la cree desde su celular en <strong>alonzostyle.com/mi-tarjeta</strong>{" "}
              (con Google es un toque) y después buscala acá.
            </p>
            {error && (
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
};

AsociarCuenta.propTypes = {
  turno: PropTypes.object.isRequired,
  onActualizado: PropTypes.func.isRequired,
};

const Promo = ({ turno, programa, deshabilitado, onListo }) => {
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState(programa.promociones.amigo ? "amigo" : "dosAmigos");
  const [nombres, setNombres] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const hayPromos = programa.promociones.amigo || programa.promociones.dosAmigos;
  if (!hayPromos) return null;
  // Si se apagó la elegida mientras estaba abierto, queda la otra.
  const tipoVigente =
    tipo === "amigo" && !programa.promociones.amigo
      ? "dosAmigos"
      : tipo === "dosAmigos" && !programa.promociones.dosAmigos
      ? "amigo"
      : tipo;

  const aplicar = async (e) => {
    e.preventDefault();
    if (nombres.trim().length < 2) {
      setError(tipoVigente === "amigo" ? "Anotá a quién trajo" : "Anotá con quiénes vino");
      return;
    }
    setEnviando(true);
    setError("");
    try {
      if (tipoVigente === "amigo") {
        const { data } = await post(`/api/agenda/${turno._id}/sello`, {
          promo: "amigo",
          trajoA: nombres.trim(),
        });
        onListo({
          turno: { ...turno, estado: "completado", selladoEn: new Date().toISOString() },
          mensaje: `Trajo un amigo: +2. ${textoTarjeta(data.tarjeta)}`,
        });
      } else {
        const { data } = await post(`/api/agenda/${turno._id}/corte-dos-amigos`, {
          vinoCon: nombres.trim(),
        });
        onListo({
          turno: {
            ...turno,
            estado: "completado",
            costoTotal: data.costoTotal,
            descuento: data.descuento,
            premio: { origen: "dos_amigos", tarjeta: null, descuento: data.descuento },
          },
          mensaje: `Corte gratis: −${guaranies(data.descuento)}`,
        });
      }
      setAbierto(false);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo aplicar la promo"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <Button size="sm" color="light" onClick={() => setAbierto(true)} disabled={deshabilitado}>
        Promo
      </Button>
      <Modal show={abierto} onClose={() => setAbierto(false)} size="md">
        <Modal.Header>Aplicar una promo</Modal.Header>
        <Modal.Body>
          <form id={`promo-${turno._id}`} className="flex flex-col gap-4" onSubmit={aplicar} noValidate>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm text-gray-700 mb-1">
                Turno de <strong>{turno.nombreCliente || "—"}</strong>, {turno.hora}
              </legend>
              {programa.promociones.amigo && (
                <label className="flex items-start gap-2 text-sm text-gray-900">
                  <input
                    type="radio"
                    name={`tipo-${turno._id}`}
                    checked={tipoVigente === "amigo"}
                    onChange={() => setTipo("amigo")}
                  />
                  <span>
                    <strong>Trajo un amigo</strong>: esta visita suma 2 sellos (en lugar de 1).
                  </span>
                </label>
              )}
              {programa.promociones.dosAmigos && (
                <label className="flex items-start gap-2 text-sm text-gray-900">
                  <input
                    type="radio"
                    name={`tipo-${turno._id}`}
                    checked={tipoVigente === "dosAmigos"}
                    onChange={() => setTipo("dosAmigos")}
                  />
                  <span>
                    <strong>Vino con dos amigos</strong>: el corte de hoy es gratis (no suma sello).
                  </span>
                </label>
              )}
            </fieldset>
            <div>
              <Label htmlFor={`nombres-${turno._id}`}>
                {tipoVigente === "amigo" ? "Trajo a" : "Vino con"}
              </Label>
              <TextInput
                id={`nombres-${turno._id}`}
                value={nombres}
                maxLength={80}
                autoComplete="off"
                placeholder={tipoVigente === "amigo" ? "Nombre del amigo" : "Nombres de los dos amigos"}
                onChange={(e) => setNombres(e.target.value)}
              />
            </div>
            {error && (
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
          </form>
        </Modal.Body>
        <Modal.Footer>
          <Button type="submit" form={`promo-${turno._id}`} color="purple" disabled={enviando}>
            {enviando ? "Aplicando…" : "Aplicar"}
          </Button>
          <Button color="gray" onClick={() => setAbierto(false)} disabled={enviando}>
            Cancelar
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
};

Promo.propTypes = {
  turno: PropTypes.object.isRequired,
  programa: PropTypes.object.isRequired,
  deshabilitado: PropTypes.bool,
  onListo: PropTypes.func.isRequired,
};

const SellarTurno = ({ turno, onActualizado }) => {
  const programa = useProgramaTarjeta();
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState(null); // { ok, texto }

  const listo = ({ turno: nuevo, mensaje: texto }) => {
    setMensaje({ ok: true, texto });
    onActualizado(nuevo);
  };

  const estadoMensaje = mensaje && (
    <span className={`text-xs ${mensaje.ok ? "text-green-700" : "text-red-700"}`} role="status">
      {mensaje.texto}
    </span>
  );

  if (turno.premio?.tarjeta || turno.premio?.origen === "dos_amigos") {
    return (
      <div className="flex flex-col gap-1">
        <Badge color="purple" className="w-fit">
          {turno.premio?.origen === "dos_amigos" ? "Corte gratis · dos amigos" : "Corte gratis"}
        </Badge>
        {estadoMensaje}
      </div>
    );
  }
  if (turno.estado === "disponible") return null;
  if (turno.selladoEn) {
    return (
      <div className="flex flex-col gap-1">
        <Badge color="success" className="w-fit">
          Sellado ✓
        </Badge>
        {/* Recién sellado: cómo quedó la tarjeta. */}
        {estadoMensaje}
      </div>
    );
  }
  if (!turno.cliente) return <AsociarCuenta turno={turno} onActualizado={onActualizado} />;

  const futuro = esDeUnDiaFuturo(turno.fecha);
  const pausada = !programa.activo;
  const motivo = pausada
    ? "La tarjeta de sellos está pausada"
    : futuro
    ? "Se sella el día del turno o después"
    : "Suma un sello a la tarjeta del cliente";

  const sellar = async () => {
    setEnviando(true);
    setMensaje(null);
    try {
      const { data } = await post(`/api/agenda/${turno._id}/sello`);
      listo({
        turno: { ...turno, estado: "completado", selladoEn: new Date().toISOString() },
        mensaje: textoTarjeta(data.tarjeta),
      });
    } catch (error) {
      setMensaje({ ok: false, texto: mensajeDeError(error, "No se pudo sellar") });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Button
          size="sm"
          color="purple"
          onClick={sellar}
          disabled={enviando || futuro || pausada}
          title={motivo}
        >
          {enviando ? "Sellando…" : "Sellar"}
        </Button>
        <Promo
          turno={turno}
          programa={programa}
          deshabilitado={enviando || futuro || pausada}
          onListo={listo}
        />
      </div>
      {estadoMensaje}
    </div>
  );
};

SellarTurno.propTypes = {
  turno: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    fecha: PropTypes.string,
    hora: PropTypes.string,
    estado: PropTypes.string,
    nombreCliente: PropTypes.string,
    cliente: PropTypes.string,
    selladoEn: PropTypes.string,
    premio: PropTypes.shape({ tarjeta: PropTypes.string, origen: PropTypes.string }),
  }).isRequired,
  onActualizado: PropTypes.func.isRequired,
};

export default SellarTurno;
