import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Button, Label, TextInput } from "flowbite-react";
import axios from "axios";
import config from "../../config/api.config";
import { mensajeDeError } from "./tarjetaPanel";

/**
 * Buscador de cuentas de cliente (nombre, email o celular) para elegir una.
 * Lo usa "Asociar cuenta" en Turnos.
 */
const BuscarCliente = ({ onElegir, ocupado = false }) => {
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState({ cargando: false, clientes: [], error: "" });

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setEstado({ cargando: false, clientes: [], error: "" });
      return undefined;
    }
    let vigente = true;
    const espera = setTimeout(async () => {
      setEstado((e) => ({ ...e, cargando: true, error: "" }));
      try {
        const { data } = await axios.get(config.getApiUrl("/api/clientes"), {
          params: { q },
          withCredentials: true,
        });
        if (vigente) setEstado({ cargando: false, clientes: data.clientes || [], error: "" });
      } catch (e) {
        if (vigente) {
          setEstado({ cargando: false, clientes: [], error: mensajeDeError(e, "No se pudo buscar") });
        }
      }
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [texto]);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Label htmlFor="buscar-cuenta">Buscar la cuenta del cliente</Label>
        <TextInput
          id="buscar-cuenta"
          type="search"
          placeholder="Nombre, email o celular"
          value={texto}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      {estado.error && <p className="text-sm text-red-700">{estado.error}</p>}
      {estado.cargando && <p className="text-sm text-gray-600">Buscando…</p>}
      {!estado.cargando && texto.trim().length >= 2 && estado.clientes.length === 0 && !estado.error && (
        <p className="text-sm text-gray-600">Ninguna cuenta coincide.</p>
      )}
      {estado.clientes.length > 0 && (
        <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto" aria-label="Cuentas encontradas">
          {estado.clientes.map((c) => (
            <li
              key={c._id}
              className="flex items-center justify-between gap-2 border border-gray-200 rounded-lg p-2"
            >
              <div className="min-w-0">
                <p className="font-medium text-gray-900">{c.nombre}</p>
                <p className="text-xs text-gray-600 break-all">
                  {c.email}
                  {c.celular ? ` · ${c.celular}` : ""}
                </p>
              </div>
              <Button size="xs" onClick={() => onElegir(c)} disabled={ocupado}>
                Elegir
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

BuscarCliente.propTypes = {
  onElegir: PropTypes.func.isRequired,
  ocupado: PropTypes.bool,
};

export default BuscarCliente;
