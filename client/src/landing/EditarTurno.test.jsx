import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as datos from "./datos/clienteLanding";
import EditarTurno from "./EditarTurno";

vi.mock("./datos/clienteLanding", () => ({
  obtenerMiTurno: vi.fn(),
  editarMiTurno: vi.fn(),
  liberarMiTurno: vi.fn(),
  listarServiciosDeBarbero: vi.fn(),
  invalidarTurnos: vi.fn(),
  urlDeArchivo: (nombre) => (nombre ? `/uploads/${nombre}` : null),
}));

const TURNO_ID = "64b000000000000000000001";

// Un turno de pasado mañana a las 10:00, para que siga abierto.
const pasadoManana = () => {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString();
};

const CORTE = { _id: "s-corte", nombre: "Corte", precio: 50000, incluyeCorte: true, esCortePremio: true };
const BARBA = { _id: "s-barba", nombre: "Barba", precio: 30000 };

const turno = (extra = {}) => ({
  _id: TURNO_ID,
  estado: "reservado",
  nombreCliente: "Ana Pérez",
  numeroCliente: "0981000000",
  fecha: pasadoManana(),
  hora: "10:00",
  barbero: { _id: "b1", nombre: "Barbero 1" },
  servicios: [{ servicioId: "s-corte", nombre: "Corte", precio: 50000 }],
  ...extra,
});

const abrir = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/editar-turno/:turnoId" element={<EditarTurno />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  datos.obtenerMiTurno.mockResolvedValue(turno());
  datos.listarServiciosDeBarbero.mockResolvedValue([CORTE, BARBA]);
});

/**
 * GET /api/agenda/:id ya no es pública (S-09): sin el editToken el servidor no
 * entrega el turno. La página tiene que mandarlo y, sin token, ni pedirlo.
 */
describe("EditarTurno: lectura del turno con el token", () => {
  it("manda el token del enlace al pedir el turno y lo guarda en el dispositivo", async () => {
    abrir(`/editar-turno/${TURNO_ID}?t=token-del-enlace`);
    await waitFor(() => expect(datos.obtenerMiTurno).toHaveBeenCalledWith(TURNO_ID, "token-del-enlace"));
    expect(await screen.findByText("Barbero 1")).toBeInTheDocument();
    expect(localStorage.getItem(`editToken:${TURNO_ID}`)).toBe("token-del-enlace");
  });

  it("usa el token guardado en el dispositivo si no viene en el enlace", async () => {
    localStorage.setItem(`editToken:${TURNO_ID}`, "token-guardado");
    abrir(`/editar-turno/${TURNO_ID}`);
    await waitFor(() => expect(datos.obtenerMiTurno).toHaveBeenCalledWith(TURNO_ID, "token-guardado"));
  });

  it("sin token no pide el turno y avisa que el enlace no sirve", async () => {
    abrir(`/editar-turno/${TURNO_ID}`);
    expect(await screen.findByText(/Este enlace no es válido o ya expiró/)).toBeInTheDocument();
    expect(datos.obtenerMiTurno).not.toHaveBeenCalled();
  });

  it("si el servidor responde 404, avisa que el enlace no sirve", async () => {
    datos.obtenerMiTurno.mockRejectedValue({ response: { status: 404 } });
    abrir(`/editar-turno/${TURNO_ID}?t=token-viejo`);
    expect(await screen.findByText(/Este enlace no es válido o ya expiró/)).toBeInTheDocument();
  });
});

describe("EditarTurno: cambios", () => {
  it("usa los servicios y precios del barbero del turno, con los del turno ya elegidos", async () => {
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    await waitFor(() => expect(datos.listarServiciosDeBarbero).toHaveBeenCalledWith("b1"));
    const corte = await screen.findByRole("checkbox", { name: /Corte/ });
    expect(corte).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: /Barba/ })).toHaveAttribute("aria-checked", "false");
  });

  it("guarda servicios, nombre y celular con el token", async () => {
    const usuario = userEvent.setup();
    datos.editarMiTurno.mockResolvedValue(turno());
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    await usuario.click(await screen.findByRole("checkbox", { name: /Barba/ }));
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(datos.editarMiTurno).toHaveBeenCalledWith(TURNO_ID, "tk", {
      nombreCliente: "Ana Pérez",
      numeroCliente: "0981000000",
      servicios: ["s-corte", "s-barba"],
    });
    expect(await screen.findByText(/guardamos los cambios/)).toBeInTheDocument();
  });

  it("no manda un celular inválido ni un nombre con números", async () => {
    const usuario = userEvent.setup();
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    const celular = await screen.findByLabelText("Celular");
    await usuario.clear(celular);
    await usuario.type(celular, "123");
    const nombre = screen.getByLabelText("Nombre completo");
    await usuario.clear(nombre);
    await usuario.type(nombre, "Ana 123");
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(datos.editarMiTurno).not.toHaveBeenCalled();
    expect(screen.getByText(/Revisá el número/)).toBeInTheDocument();
    expect(screen.getByText(/Escribí tu nombre/)).toBeInTheDocument();
  });

  it("sin servicios elegidos no guarda", async () => {
    const usuario = userEvent.setup();
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    await usuario.click(await screen.findByRole("checkbox", { name: /Corte/ }));
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(datos.editarMiTurno).not.toHaveBeenCalled();
    expect(screen.getByText("Elegí al menos un servicio.")).toBeInTheDocument();
  });

  it("muestra el mensaje del servidor cuando rechaza el cambio", async () => {
    const usuario = userEvent.setup();
    datos.editarMiTurno.mockRejectedValue({
      response: { status: 409, data: { message: "El horario de este turno ya pasó" } },
    });
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    await usuario.click(await screen.findByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("El horario de este turno ya pasó")).toBeInTheDocument();
  });

  it("con el corte gratis lo descuenta; si saca el corte avisa que vuelve a la tarjeta", async () => {
    const usuario = userEvent.setup();
    datos.obtenerMiTurno.mockResolvedValue(turno({ premio: { tarjeta: "t1", descuento: 50000 } }));
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    expect(await screen.findByText("Corte gratis de tu tarjeta")).toBeInTheDocument();
    await usuario.click(screen.getByRole("checkbox", { name: /Barba/ }));
    await usuario.click(screen.getByRole("checkbox", { name: /Corte/ }));
    expect(screen.queryByText("Corte gratis de tu tarjeta")).not.toBeInTheDocument();
    expect(screen.getByText(/vuelve a tu tarjeta/)).toBeInTheDocument();
  });
});

describe("EditarTurno: liberar y turnos cerrados", () => {
  it("libera con una confirmación propia (sin window.confirm) y borra el token guardado", async () => {
    const usuario = userEvent.setup();
    const confirmar = vi.spyOn(window, "confirm");
    datos.liberarMiTurno.mockResolvedValue({});
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    await usuario.click(await screen.findByRole("button", { name: /liberar el turno/ }));
    expect(screen.getByText("¿Liberar el turno?")).toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "Sí, liberar" }));
    expect(datos.liberarMiTurno).toHaveBeenCalledWith(TURNO_ID, "tk");
    expect(await screen.findByText("Liberaste tu turno")).toBeInTheDocument();
    expect(localStorage.getItem(`editToken:${TURNO_ID}`)).toBeNull();
    expect(datos.invalidarTurnos).toHaveBeenCalledWith("b1");
    expect(confirmar).not.toHaveBeenCalled();
  });

  it("«No, mantener» cierra la confirmación sin liberar", async () => {
    const usuario = userEvent.setup();
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    await usuario.click(await screen.findByRole("button", { name: /liberar el turno/ }));
    await usuario.click(screen.getByRole("button", { name: "No, mantener" }));
    expect(datos.liberarMiTurno).not.toHaveBeenCalled();
    expect(screen.queryByText("¿Liberar el turno?")).not.toBeInTheDocument();
  });

  it("un turno que ya pasó se ve, pero sin formulario", async () => {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    datos.obtenerMiTurno.mockResolvedValue(turno({ fecha: ayer.toISOString() }));
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    expect(await screen.findByText(/ya pasó/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /liberar el turno/ })).not.toBeInTheDocument();
  });

  it("un turno ya sellado o completado no se puede cambiar", async () => {
    datos.obtenerMiTurno.mockResolvedValue(turno({ estado: "completado", selladoEn: new Date().toISOString() }));
    abrir(`/editar-turno/${TURNO_ID}?t=tk`);
    expect(await screen.findByText(/ya fue atendido/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
  });
});
