import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Alert, Badge, Button, Card, Label, TextInput } from "flowbite-react";
import axios from "axios";
import config from "../../config/api.config";
import DetalleCliente from "./DetalleCliente";

/**
 * Cuentas de cliente de la tarjeta de sellos. Admin y barberos buscan y ven la
 * tarjeta de cada uno; solo el admin resetea la contraseña (el servidor lo
 * exige igual: requireAdmin). La contraseña nueva se muestra una sola vez.
 */
const estadoTarjeta = (tarjeta) => {
  if (!tarjeta) return "—";
  if (tarjeta.suspendida) return "Tarjeta suspendida";
  if (tarjeta.estado === "completa") {
    return tarjeta.premio?.reservado ? "Corte gratis reservado" : "Corte gratis disponible";
  }
  return `${tarjeta.sellos.length} de ${tarjeta.sellosParaPremio || 5} sellos`;
};

const FilaCliente = ({ cliente, esAdmin, onVerDetalle }) => {
  const [confirmando, setConfirmando] = useState(false);
  const [reseteando, setReseteando] = useState(false);
  const [nueva, setNueva] = useState(null);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);

  const resetear = async () => {
    setReseteando(true);
    setError("");
    try {
      const { data } = await axios.post(
        config.getApiUrl(`/api/clientes/${cliente._id}/resetear-password`),
        {},
        { withCredentials: true }
      );
      setNueva(data.password);
      setConfirmando(false);
    } catch (e) {
      setError(e.response?.data?.message || "No se pudo resetear la contraseña");
    } finally {
      setReseteando(false);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(nueva);
      setCopiado(true);
    } catch {
      /* sin portapapeles: queda a la vista para dictarla */
    }
  };

  return (
    <li className="bg-white rounded-lg border border-gray-200 p-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">{cliente.nombre}</p>
          <p className="text-sm text-gray-600 break-all">{cliente.email}</p>
          {cliente.celular && <p className="text-sm text-gray-600">{cliente.celular}</p>}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge
            color={
              cliente.tarjeta?.suspendida ? "failure" : cliente.tarjeta?.estado === "completa" ? "purple" : "gray"
            }
          >
            {estadoTarjeta(cliente.tarjeta)}
          </Badge>
          <span className="text-xs text-gray-500">{cliente.conGoogle ? "Entra con Google" : "Entra con email"}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" color="purple" onClick={() => onVerDetalle(cliente._id)}>
          Ver detalle
        </Button>
      </div>

      {esAdmin && !nueva && (
        <div className="flex flex-wrap items-center gap-2">
          {confirmando ? (
            <>
              <span className="text-sm text-gray-700">¿Generar una contraseña nueva? La actual deja de servir.</span>
              <Button size="xs" color="failure" onClick={resetear} disabled={reseteando}>
                {reseteando ? "Generando…" : "Sí, resetear"}
              </Button>
              <Button size="xs" color="gray" onClick={() => setConfirmando(false)} disabled={reseteando}>
                Cancelar
              </Button>
            </>
          ) : (
            <Button size="xs" color="light" onClick={() => setConfirmando(true)}>
              Resetear contraseña
            </Button>
          )}
        </div>
      )}

      {nueva && (
        <Alert color="warning">
          <p className="text-sm">
            Contraseña nueva de {cliente.nombre}: <strong className="font-mono select-all">{nueva}</strong>
          </p>
          <p className="text-xs mt-1">Pasásela al cliente ahora: no se vuelve a mostrar.</p>
          <Button size="xs" className="mt-2" onClick={copiar}>
            {copiado ? "Copiada" : "Copiar"}
          </Button>
        </Alert>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </li>
  );
};

FilaCliente.propTypes = {
  cliente: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    nombre: PropTypes.string,
    email: PropTypes.string,
    celular: PropTypes.string,
    conGoogle: PropTypes.bool,
    tarjeta: PropTypes.object,
  }).isRequired,
  esAdmin: PropTypes.bool,
  onVerDetalle: PropTypes.func.isRequired,
};

const Clientes = ({ esAdmin }) => {
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState({ cargando: true, clientes: [], error: "" });
  const [detalle, setDetalle] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(async () => {
      setEstado((e) => ({ ...e, cargando: true, error: "" }));
      try {
        const { data } = await axios.get(config.getApiUrl("/api/clientes"), {
          params: busqueda.trim() ? { q: busqueda.trim() } : {},
          withCredentials: true,
        });
        if (vigente) setEstado({ cargando: false, clientes: data.clientes || [], error: "" });
      } catch (e) {
        if (vigente) setEstado({ cargando: false, clientes: [], error: e.response?.data?.message || "No se pudieron cargar los clientes" });
      }
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [busqueda, version]);

  return (
    <Card style={{ backgroundColor: "rgb(77, 55, 119)" }}>
      <h2 className="text-xl font-bold text-white">Clientes con tarjeta de sellos</h2>
      <p className="text-sm text-gray-200">
        Cuentas creadas desde la página. El sello y las promos se ponen desde Turnos, en el turno del
        cliente; en el detalle se cargan sellos a mano.
      </p>
      <div>
        <Label htmlFor="buscar-cliente" className="text-white">
          Buscar
        </Label>
        <TextInput
          id="buscar-cliente"
          type="search"
          placeholder="Nombre, email o celular"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>
      {estado.error && <Alert color="failure">{estado.error}</Alert>}
      {estado.cargando ? (
        <p className="text-white">Cargando…</p>
      ) : estado.clientes.length === 0 ? (
        <p className="text-white">{busqueda ? "Ningún cliente coincide con la búsqueda." : "Todavía no hay cuentas de cliente."}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {estado.clientes.map((c) => (
            <FilaCliente key={c._id} cliente={c} esAdmin={esAdmin} onVerDetalle={setDetalle} />
          ))}
        </ul>
      )}
      {detalle && (
        <DetalleCliente
          clienteId={detalle}
          esAdmin={esAdmin}
          onCerrar={() => setDetalle(null)}
          onCambio={() => setVersion((v) => v + 1)}
        />
      )}
    </Card>
  );
};

Clientes.propTypes = { esAdmin: PropTypes.bool };

export default Clientes;
