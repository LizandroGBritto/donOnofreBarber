import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Alert, Card, ToggleSwitch } from "flowbite-react";
import axios from "axios";
import config from "../../config/api.config";
import { guaranies, mensajeDeError, olvidarPrograma } from "./tarjetaPanel";

/**
 * Sección "Sellos" del panel (solo admin): el interruptor de la tarjeta, el de
 * cada promo y los números del programa.
 */
const conCookie = { withCredentials: true };

const Numero = ({ titulo, valor, detalle }) => (
  <div className="rounded-lg bg-white p-4">
    <p className="text-sm text-gray-600">{titulo}</p>
    <p className="text-2xl font-bold text-gray-900 tabular-nums">{valor}</p>
    {detalle && <p className="text-xs text-gray-600">{detalle}</p>}
  </div>
);

Numero.propTypes = {
  titulo: PropTypes.string.isRequired,
  valor: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  detalle: PropTypes.string,
};

const SeccionSellos = () => {
  const [programa, setPrograma] = useState(null);
  const [metricas, setMetricas] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setError("");
    try {
      const [p, m] = await Promise.all([
        axios.get(config.getApiUrl("/api/programa-tarjeta"), conCookie),
        axios.get(config.getApiUrl("/api/programa-tarjeta/metricas"), conCookie),
      ]);
      setPrograma(p.data.programa);
      setMetricas(m.data);
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo cargar la tarjeta de sellos"));
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cambiar = async (cambios) => {
    setGuardando(true);
    setError("");
    try {
      const { data } = await axios.put(config.getApiUrl("/api/programa-tarjeta"), cambios, conCookie);
      setPrograma(data.programa);
      olvidarPrograma();
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo guardar"));
    } finally {
      setGuardando(false);
    }
  };

  const m = metricas;
  return (
    <Card style={{ backgroundColor: "rgb(77, 55, 119)" }}>
      <h2 className="text-xl font-bold text-white">Tarjeta de sellos</h2>
      {error && <Alert color="failure">{error}</Alert>}
      {!programa ? (
        !error && <p className="text-white">Cargando…</p>
      ) : (
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-4 rounded-lg bg-white p-4">
            <ToggleSwitch
              checked={programa.activo}
              label="Tarjeta de sellos activa"
              disabled={guardando}
              onChange={(v) => cambiar({ activo: v })}
            />
            <p className="text-xs text-gray-600 -mt-2">
              Apagada: no se dan sellos nuevos y la página deja de invitar a crear cuenta. Los cortes
              gratis ya ganados se respetan hasta que vencen y cada cliente sigue viendo su tarjeta.
            </p>
            <ToggleSwitch
              checked={programa.promociones.amigo}
              label="Promo «Trajo un amigo» (la visita suma 2 sellos)"
              disabled={guardando}
              onChange={(v) => cambiar({ promociones: { amigo: v } })}
            />
            <ToggleSwitch
              checked={programa.promociones.dosAmigos}
              label="Promo «Vino con dos amigos» (el corte de esa visita es gratis)"
              disabled={guardando}
              onChange={(v) => cambiar({ promociones: { dosAmigos: v } })}
            />
            <p className="text-xs text-gray-600 -mt-2">
              Una promo apagada no se ve en «Mi tarjeta» ni se puede aplicar desde Turnos.
            </p>
          </section>

          {m && (
            <section className="flex flex-col gap-3">
              <h3 className="text-lg font-semibold text-white">Números</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Numero
                  titulo="Cortes gratis canjeados (tarjeta)"
                  valor={m.cortesGratis.tarjeta.total}
                  detalle={`${m.cortesGratis.tarjeta.mes} este mes`}
                />
                <Numero
                  titulo="Cortes gratis por «dos amigos»"
                  valor={m.cortesGratis.dosAmigos.total}
                  detalle={`${m.cortesGratis.dosAmigos.mes} este mes`}
                />
                <Numero titulo="Descontado en cortes gratis" valor={guaranies(m.cortesGratis.descuentoTotal)} />
                <Numero
                  titulo="Tarjetas completas sin canjear"
                  valor={m.tarjetas.completasSinCanjear}
                  detalle={`${m.tarjetas.premiosVencidos} premios vencidos sin usar`}
                />
                <Numero
                  titulo="Sellos dados"
                  valor={m.sellos.porVisita + m.sellos.porPromoAmigo + m.sellos.manuales}
                  detalle={`${m.sellos.porVisita} por visita · ${m.sellos.porPromoAmigo} por promo · ${m.sellos.manuales} a mano · ${m.sellos.quitados} quitados`}
                />
                <Numero
                  titulo="Promo «trajo un amigo»"
                  valor={m.promos.amigo.total}
                  detalle={`${m.promos.amigo.mes} este mes`}
                />
                <Numero
                  titulo="Clientes con cuenta"
                  valor={m.clientes.conCuenta}
                  detalle={`${m.clientes.suspendidos} con la tarjeta suspendida`}
                />
              </div>
            </section>
          )}
        </div>
      )}
    </Card>
  );
};

export default SeccionSellos;
