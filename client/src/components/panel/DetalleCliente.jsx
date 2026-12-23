import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Alert, Badge, Button, Label, Modal, Select, TextInput } from "flowbite-react";
import axios from "axios";
import config from "../../config/api.config";
import {
  ORIGEN_SELLO,
  TIPO_MOVIMIENTO,
  fechaCorta,
  guaranies,
  mensajeDeError,
} from "./tarjetaPanel";

/**
 * Detalle de una cuenta de cliente: la tarjeta (cada sello con su origen y
 * vencimiento, los que esperan la próxima), las tarjetas anteriores, los
 * últimos turnos y el historial de ajustes.
 *
 * Admin y barberos cargan sellos. Solo el admin quita sellos y suspende o
 * reactiva (el servidor lo exige igual: requireAdmin).
 */
const api = (ruta) => config.getApiUrl(ruta);
const conCookie = { withCredentials: true };

const ESTADO_TARJETA = {
  abierta: "Juntando sellos",
  completa: "Corte gratis disponible",
  canjeada: "Canjeada",
  vencida: "Premio vencido",
};

const ESTADO_TURNO = {
  reservado: "Reservado",
  pagado: "Pagado",
  en_proceso: "En proceso",
  completado: "Completado",
  no_show: "No vino",
  disponible: "Liberado",
};

const Seccion = ({ titulo, children }) => (
  <section className="flex flex-col gap-2">
    <h3 className="text-base font-semibold text-gray-900">{titulo}</h3>
    {children}
  </section>
);

Seccion.propTypes = { titulo: PropTypes.string.isRequired, children: PropTypes.node };

const CargarSellos = ({ clienteId, deshabilitado, onListo }) => {
  const [cantidad, setCantidad] = useState("1");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      const { data } = await axios.post(
        api(`/api/clientes/${clienteId}/sellos`),
        { cantidad: Number(cantidad), nota: nota.trim() },
        conCookie
      );
      setNota("");
      onListo(data.tarjeta, `Se cargaron ${cantidad} sello${cantidad === "1" ? "" : "s"}`);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudieron cargar los sellos"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={enviar}>
      <div>
        <Label htmlFor="cargar-cantidad">Sellos</Label>
        <Select
          id="cargar-cantidad"
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          disabled={deshabilitado}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={String(n)}>
              {n}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex-1 min-w-[12rem]">
        <Label htmlFor="cargar-nota">Motivo (opcional)</Label>
        <TextInput
          id="cargar-nota"
          value={nota}
          maxLength={120}
          placeholder="Ej.: visita sin turno, compensación"
          onChange={(e) => setNota(e.target.value)}
          disabled={deshabilitado}
        />
      </div>
      <Button type="submit" color="purple" disabled={deshabilitado || enviando}>
        {enviando ? "Cargando…" : "Cargar"}
      </Button>
      {error && (
        <p className="w-full text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </form>
  );
};

CargarSellos.propTypes = {
  clienteId: PropTypes.string.isRequired,
  deshabilitado: PropTypes.bool,
  onListo: PropTypes.func.isRequired,
};

/** Confirmación en línea (sin `window.confirm`) con un motivo opcional. */
const Confirmar = ({ pregunta, etiqueta, color = "failure", onConfirmar, onCancelar }) => {
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <p className="text-sm text-gray-800">{pregunta}</p>
      <TextInput
        aria-label="Motivo (opcional)"
        placeholder="Motivo (opcional)"
        value={nota}
        maxLength={120}
        onChange={(e) => setNota(e.target.value)}
      />
      <div className="flex gap-2">
        <Button
          size="xs"
          color={color}
          disabled={enviando}
          onClick={async () => {
            setEnviando(true);
            try {
              await onConfirmar(nota.trim());
            } finally {
              setEnviando(false);
            }
          }}
        >
          {enviando ? "Un momento…" : etiqueta}
        </Button>
        <Button size="xs" color="gray" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Button>
      </div>
    </div>
  );
};

Confirmar.propTypes = {
  pregunta: PropTypes.string.isRequired,
  etiqueta: PropTypes.string.isRequired,
  color: PropTypes.string,
  onConfirmar: PropTypes.func.isRequired,
  onCancelar: PropTypes.func.isRequired,
};

const FilaSello = ({ sello, enEspera, esAdmin, confirmando, onPedirQuitar, onQuitar, onCancelar }) => (
  <li className="flex flex-col gap-2 border-b border-gray-100 py-2 last:border-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="text-sm">
        <span className="font-medium text-gray-900">{ORIGEN_SELLO[sello.origen] || "Sello"}</span>
        <span className="text-gray-600"> · {fechaCorta(sello.fecha)}</span>
        {enEspera ? (
          <span className="text-gray-600"> · para la próxima tarjeta</span>
        ) : (
          sello.venceEl && <span className="text-gray-600"> · vence {fechaCorta(sello.venceEl)}</span>
        )}
        {sello.nota && <p className="text-xs text-gray-600">{sello.nota}</p>}
      </div>
      {esAdmin && !confirmando && (
        <Button size="xs" color="light" onClick={onPedirQuitar}>
          Quitar
        </Button>
      )}
    </div>
    {confirmando && (
      <Confirmar
        pregunta="¿Quitar este sello? Queda en el historial."
        etiqueta="Sí, quitar"
        onConfirmar={onQuitar}
        onCancelar={onCancelar}
      />
    )}
  </li>
);

FilaSello.propTypes = {
  sello: PropTypes.object.isRequired,
  enEspera: PropTypes.bool,
  esAdmin: PropTypes.bool,
  confirmando: PropTypes.bool,
  onPedirQuitar: PropTypes.func.isRequired,
  onQuitar: PropTypes.func.isRequired,
  onCancelar: PropTypes.func.isRequired,
};

const DetalleCliente = ({ clienteId, esAdmin, onCerrar, onCambio }) => {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState(null); // { ok, texto }
  const [confirmando, setConfirmando] = useState(null); // selloId | "suspender" | "reactivar"

  const cargar = useCallback(async () => {
    setError("");
    try {
      const { data } = await axios.get(api(`/api/clientes/${clienteId}`), conCookie);
      setDatos(data);
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo cargar el cliente"));
    }
  }, [clienteId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const despues = async (texto) => {
    setConfirmando(null);
    setAviso({ ok: true, texto });
    await cargar();
    onCambio?.();
  };

  const accion = async (promesa, texto, porDefecto) => {
    try {
      await promesa;
      await despues(texto);
    } catch (e) {
      setAviso({ ok: false, texto: mensajeDeError(e, porDefecto) });
    }
  };

  const quitar = (selloId) => (nota) =>
    accion(
      axios.delete(api(`/api/clientes/${clienteId}/sellos/${selloId}`), { ...conCookie, data: { nota } }),
      "Sello quitado",
      "No se pudo quitar el sello"
    );

  const suspender = (nota) =>
    accion(
      axios.post(api(`/api/clientes/${clienteId}/suspender`), { nota }, conCookie),
      "Tarjeta suspendida",
      "No se pudo suspender"
    );

  const reactivar = (nota) =>
    accion(
      axios.post(api(`/api/clientes/${clienteId}/reactivar`), { nota }, conCookie),
      "Tarjeta reactivada",
      "No se pudo reactivar"
    );

  const tarjeta = datos?.tarjeta;
  const suspendida = Boolean(tarjeta?.suspendida);

  return (
    <Modal show onClose={onCerrar} size="3xl">
      <Modal.Header>{datos?.cliente?.nombre || "Cliente"}</Modal.Header>
      <Modal.Body>
        {error && <Alert color="failure">{error}</Alert>}
        {!datos && !error && <p className="text-gray-700">Cargando…</p>}
        {datos && (
          <div className="flex flex-col gap-6">
            <Seccion titulo="Cuenta">
              <p className="text-sm text-gray-700 break-all">
                {datos.cliente.email}
                {datos.cliente.celular ? ` · ${datos.cliente.celular}` : ""}
              </p>
              <p className="text-xs text-gray-600">
                {datos.cliente.conGoogle ? "Entra con Google" : "Entra con email"} · cuenta creada el{" "}
                {fechaCorta(datos.cliente.creadoEl)}
              </p>
            </Seccion>

            {aviso && (
              <Alert color={aviso.ok ? "success" : "failure"} onDismiss={() => setAviso(null)}>
                <span role="status">{aviso.texto}</span>
              </Alert>
            )}

            <Seccion titulo="Tarjeta actual">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color={suspendida ? "failure" : tarjeta.estado === "completa" ? "purple" : "gray"}>
                  {suspendida ? "Suspendida" : ESTADO_TARJETA[tarjeta.estado] || tarjeta.estado}
                </Badge>
                <span className="text-sm text-gray-700">
                  {tarjeta.sellos.length} de {tarjeta.sellosParaPremio} sellos
                  {tarjeta.enEspera ? ` · ${tarjeta.enEspera} para la próxima` : ""}
                </span>
                {tarjeta.premio && (
                  <span className="text-sm text-gray-700">
                    · {tarjeta.premio.reservado ? "corte gratis reservado en un turno" : "corte gratis sin usar"}
                    {tarjeta.premio.venceEl ? `, vence ${fechaCorta(tarjeta.premio.venceEl)}` : ""}
                  </span>
                )}
              </div>
              {suspendida && (
                <p className="text-sm text-red-700">
                  Suspendida desde el {fechaCorta(datos.cliente.tarjetaSuspendidaEn)}: no suma sellos ni
                  canjea, y nada vence mientras dure.
                </p>
              )}

              {tarjeta.sellos.length + (tarjeta.arrastre?.length || 0) === 0 ? (
                <p className="text-sm text-gray-600">Todavía no tiene sellos.</p>
              ) : (
                <ul aria-label="Sellos de la tarjeta">
                  {tarjeta.sellos.map((s) => (
                    <FilaSello
                      key={s._id}
                      sello={s}
                      esAdmin={esAdmin}
                      confirmando={confirmando === s._id}
                      onPedirQuitar={() => setConfirmando(s._id)}
                      onQuitar={quitar(s._id)}
                      onCancelar={() => setConfirmando(null)}
                    />
                  ))}
                  {(tarjeta.arrastre || []).map((s) => (
                    <FilaSello
                      key={s._id}
                      sello={s}
                      enEspera
                      esAdmin={esAdmin}
                      confirmando={confirmando === s._id}
                      onPedirQuitar={() => setConfirmando(s._id)}
                      onQuitar={quitar(s._id)}
                      onCancelar={() => setConfirmando(null)}
                    />
                  ))}
                </ul>
              )}
            </Seccion>

            <Seccion titulo="Cargar sellos">
              {suspendida ? (
                <p className="text-sm text-gray-600">Con la tarjeta suspendida no se cargan sellos.</p>
              ) : (
                <CargarSellos clienteId={clienteId} onListo={(_, texto) => despues(texto)} />
              )}
              <p className="text-xs text-gray-600">
                Las promos de amigos se aplican desde Turnos, en el turno de esa visita.
              </p>
            </Seccion>

            {esAdmin && (
              <Seccion titulo="Suspensión">
                {confirmando === "suspender" || confirmando === "reactivar" ? (
                  <Confirmar
                    pregunta={
                      confirmando === "suspender"
                        ? "¿Suspender la tarjeta? Queda congelada y el cliente ve un aviso para contactar a administración."
                        : "¿Reactivar la tarjeta? Los vencimientos se corren lo que duró la suspensión."
                    }
                    etiqueta={confirmando === "suspender" ? "Sí, suspender" : "Sí, reactivar"}
                    color={confirmando === "suspender" ? "failure" : "success"}
                    onConfirmar={confirmando === "suspender" ? suspender : reactivar}
                    onCancelar={() => setConfirmando(null)}
                  />
                ) : suspendida ? (
                  <Button size="sm" color="success" className="w-fit" onClick={() => setConfirmando("reactivar")}>
                    Reactivar tarjeta
                  </Button>
                ) : (
                  <Button size="sm" color="failure" className="w-fit" onClick={() => setConfirmando("suspender")}>
                    Suspender tarjeta
                  </Button>
                )}
              </Seccion>
            )}

            <Seccion titulo="Últimos turnos">
              {datos.turnos.length === 0 ? (
                <p className="text-sm text-gray-600">Sin turnos con esta cuenta.</p>
              ) : (
                <ul className="text-sm text-gray-800">
                  {datos.turnos.map((t) => (
                    <li key={t._id} className="border-b border-gray-100 py-1 last:border-0">
                      {fechaCorta(t.fecha)} {t.hora} · {t.barbero || "—"} · {ESTADO_TURNO[t.estado] || t.estado}
                      {t.servicios.length > 0 && ` · ${t.servicios.join(", ")}`} · {guaranies(t.costoTotal)}
                      {t.corteGratis && (
                        <Badge color="purple" className="ml-2 inline-flex">
                          {t.corteGratis === "dos_amigos" ? "Gratis · dos amigos" : "Corte gratis"}
                        </Badge>
                      )}
                      {t.sellado && (
                        <Badge color="success" className="ml-2 inline-flex">
                          Sellado
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Seccion>

            {datos.anteriores.length > 0 && (
              <Seccion titulo="Tarjetas anteriores">
                <ul className="text-sm text-gray-800">
                  {datos.anteriores.map((t) => (
                    <li key={t._id}>
                      {ESTADO_TARJETA[t.estado] || t.estado} · abierta el {fechaCorta(t.abiertaEl)}
                      {t.canjeadaEn && `, canjeada el ${fechaCorta(t.canjeadaEn)}`}
                      {t.vencidaEn && `, venció el ${fechaCorta(t.vencidaEn)}`}
                    </li>
                  ))}
                </ul>
              </Seccion>
            )}

            <Seccion titulo="Historial">
              {datos.movimientos.length === 0 ? (
                <p className="text-sm text-gray-600">Sin movimientos todavía.</p>
              ) : (
                <ul className="text-sm text-gray-800" aria-label="Historial de la tarjeta">
                  {datos.movimientos.map((m) => (
                    <li key={m._id} className="border-b border-gray-100 py-1 last:border-0">
                      <span className="text-gray-600">{fechaCorta(m.fecha)}</span> ·{" "}
                      {TIPO_MOVIMIENTO[m.tipo] || m.tipo}
                      {m.cantidad > 1 && ` (+${m.cantidad})`}
                      {m.descuento > 0 && ` (−${guaranies(m.descuento)})`}
                      {m.nota && ` · ${m.nota}`}
                      {m.usuario && <span className="text-gray-600"> · por {m.usuario}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Seccion>
          </div>
        )}
      </Modal.Body>
    </Modal>
  );
};

DetalleCliente.propTypes = {
  clienteId: PropTypes.string.isRequired,
  esAdmin: PropTypes.bool,
  onCerrar: PropTypes.func.isRequired,
  onCambio: PropTypes.func,
};

export default DetalleCliente;
