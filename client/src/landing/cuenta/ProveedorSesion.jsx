import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { obtenerCuenta, obtenerPrograma, salirDeCuenta } from "../datos/clienteCuenta";
import { PROGRAMA_POR_DEFECTO } from "../dominio/tarjeta";
import { SesionCliente } from "./sesion";

/** Pregunta al servidor por la sesión de cliente al montar y la comparte. */
const ProveedorSesion = ({ children }) => {
  const [estado, setEstado] = useState({ cargando: true, cliente: null, tarjeta: null });
  const [programa, setPrograma] = useState(PROGRAMA_POR_DEFECTO);

  const refrescar = useCallback(async () => {
    try {
      const cuenta = await obtenerCuenta();
      setEstado({ cargando: false, cliente: cuenta?.cliente || null, tarjeta: cuenta?.tarjeta || null });
    } catch {
      // Sin red o con el servidor caído la landing sigue igual, sin cuenta.
      setEstado((e) => ({ ...e, cargando: false }));
    }
  }, []);

  useEffect(() => {
    refrescar();
  }, [refrescar]);

  useEffect(() => {
    let vigente = true;
    obtenerPrograma().then((p) => vigente && setPrograma(p));
    return () => {
      vigente = false;
    };
  }, []);

  const actualizarTarjeta = useCallback((tarjeta) => {
    if (tarjeta) setEstado((e) => ({ ...e, tarjeta }));
  }, []);

  // Cambios que el servidor ya guardó (p. ej. el celular de la última reserva).
  const actualizarCliente = useCallback((campos) => {
    setEstado((e) => (e.cliente ? { ...e, cliente: { ...e.cliente, ...campos } } : e));
  }, []);

  const salir = useCallback(async () => {
    await salirDeCuenta();
    setEstado({ cargando: false, cliente: null, tarjeta: null });
  }, []);

  const valor = useMemo(
    () => ({ ...estado, programa, refrescar, actualizarTarjeta, actualizarCliente, salir }),
    [estado, programa, refrescar, actualizarTarjeta, actualizarCliente, salir]
  );

  return <SesionCliente.Provider value={valor}>{children}</SesionCliente.Provider>;
};

ProveedorSesion.propTypes = { children: PropTypes.node };

export default ProveedorSesion;
