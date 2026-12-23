import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { obtenerCuenta, salirDeCuenta } from "../datos/clienteCuenta";
import { SesionCliente } from "./sesion";

/** Pregunta al servidor por la sesión de cliente al montar y la comparte. */
const ProveedorSesion = ({ children }) => {
  const [estado, setEstado] = useState({ cargando: true, cliente: null, tarjeta: null });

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

  const actualizarTarjeta = useCallback((tarjeta) => {
    if (tarjeta) setEstado((e) => ({ ...e, tarjeta }));
  }, []);

  const salir = useCallback(async () => {
    await salirDeCuenta();
    setEstado({ cargando: false, cliente: null, tarjeta: null });
  }, []);

  const valor = useMemo(
    () => ({ ...estado, refrescar, actualizarTarjeta, salir }),
    [estado, refrescar, actualizarTarjeta, salir]
  );

  return <SesionCliente.Provider value={valor}>{children}</SesionCliente.Provider>;
};

ProveedorSesion.propTypes = { children: PropTypes.node };

export default ProveedorSesion;
