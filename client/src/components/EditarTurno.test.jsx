import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EditarTurno from "./EditarTurno";

vi.mock("axios");

const TURNO_ID = "64b000000000000000000001";

const abrir = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/editar-turno/:turnoId" element={<EditarTurno />} />
      </Routes>
    </MemoryRouter>
  );

const pedidosDelTurno = () =>
  axios.get.mock.calls.filter(([url]) => url.endsWith(`/api/agenda/${TURNO_ID}`));

/**
 * GET /api/agenda/:id ya no es pública (S-09): sin el editToken el servidor no
 * entrega el turno. La página tiene que mandarlo y, sin token, ni pedirlo.
 */
describe("EditarTurno: lectura del turno con el token", () => {
  beforeEach(() => {
    axios.get.mockImplementation((url) =>
      url.includes("/api/servicios")
        ? Promise.resolve({ data: { servicios: [] } })
        : Promise.resolve({
            data: {
              agenda: {
                _id: TURNO_ID,
                nombreCliente: "Cliente",
                numeroCliente: "0981000000",
                fecha: new Date().toISOString(),
                hora: "10:00",
                servicios: [],
              },
            },
          })
    );
  });

  it("manda el token del enlace al pedir el turno", async () => {
    abrir(`/editar-turno/${TURNO_ID}?t=token-del-enlace`);

    await vi.waitFor(() => expect(pedidosDelTurno()).toHaveLength(1));
    expect(pedidosDelTurno()[0][1]).toEqual({ params: { t: "token-del-enlace" } });
  });

  it("usa el token guardado en el dispositivo si no viene en el enlace", async () => {
    localStorage.setItem(`editToken:${TURNO_ID}`, "token-guardado");
    abrir(`/editar-turno/${TURNO_ID}`);

    await vi.waitFor(() => expect(pedidosDelTurno()).toHaveLength(1));
    expect(pedidosDelTurno()[0][1]).toEqual({ params: { t: "token-guardado" } });
  });

  it("sin token no pide el turno y avisa que el enlace no sirve", async () => {
    abrir(`/editar-turno/${TURNO_ID}`);

    expect(await screen.findByText(/Este enlace no es válido o ya expiró/)).toBeInTheDocument();
    expect(pedidosDelTurno()).toHaveLength(0);
  });

  it("si el servidor responde 404, avisa que el enlace no sirve", async () => {
    axios.get.mockImplementation((url) =>
      url.includes("/api/servicios")
        ? Promise.resolve({ data: { servicios: [] } })
        : Promise.reject({ response: { status: 404 } })
    );
    abrir(`/editar-turno/${TURNO_ID}?t=token-viejo`);

    expect(await screen.findByText(/Este enlace no es válido o ya expiró/)).toBeInTheDocument();
  });
});
