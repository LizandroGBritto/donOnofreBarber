import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as cuenta from "../datos/clienteCuenta";
import { DEMORA_MS } from "../dominio/invitacionCuenta";
import MiTarjeta from "../MiTarjeta";
import AvisoCuenta from "./AvisoCuenta";
import FormIngreso from "./FormIngreso";
import InvitacionTarjeta from "./InvitacionTarjeta";
import ProveedorSesion from "./ProveedorSesion";

vi.mock("../datos/clienteCuenta", () => ({
  obtenerCuenta: vi.fn(),
  obtenerPrograma: vi.fn(() => Promise.resolve({ activo: true, promociones: { amigo: true, dosAmigos: true } })),
  registrarCuenta: vi.fn(),
  ingresarConEmail: vi.fn(),
  ingresarConGoogle: vi.fn(),
  salirDeCuenta: vi.fn(),
  vincularTurno: vi.fn(),
  googleClientId: vi.fn(() => ""),
}));

vi.mock("../datos/clienteLanding", async (importOriginal) => ({
  ...(await importOriginal()),
  obtenerContacto: vi.fn(() => Promise.resolve({ whatsapp: "+595 983 974 440" })),
}));

const PROGRAMA = { activo: true, promociones: { amigo: true, dosAmigos: true } };

const CLIENTE = { _id: "c1", nombre: "Ana Pérez", email: "ana@gmail.com", celular: "", conGoogle: false };
const TARJETA = {
  estado: "abierta",
  sellosParaPremio: 5,
  sellos: [{ fecha: "2026-12-10T15:00:00.000Z", venceEl: "2027-03-10T15:00:00.000Z" }],
  premio: null,
};
const TURNO = { _id: "t1", fecha: "2026-12-26T03:00:00.000Z", hora: "10:00", editToken: "tk-secreto" };

beforeEach(() => {
  cuenta.obtenerCuenta.mockResolvedValue(null);
  cuenta.obtenerPrograma.mockResolvedValue(PROGRAMA);
  cuenta.googleClientId.mockReturnValue("");
});

describe("FormIngreso", () => {
  it("crea la cuenta mandando el turno a vincular", async () => {
    const usuario = userEvent.setup();
    const onListo = vi.fn();
    cuenta.registrarCuenta.mockResolvedValue({ cliente: CLIENTE, turnoVinculado: true });
    render(<FormIngreso turno={{ turnoId: "t1", editToken: "tk" }} onListo={onListo} />);

    await usuario.type(screen.getByLabelText("Nombre"), "Ana Pérez");
    await usuario.type(screen.getByLabelText("Email"), "ana@gmail.com");
    await usuario.type(screen.getByLabelText("Contraseña"), "clave-segura");
    await usuario.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(cuenta.registrarCuenta).toHaveBeenCalledWith({
      nombre: "Ana Pérez",
      email: "ana@gmail.com",
      password: "clave-segura",
      turno: { turnoId: "t1", editToken: "tk" },
    });
    expect(onListo).toHaveBeenCalledWith({ cliente: CLIENTE, turnoVinculado: true });
  });

  it("no manda una contraseña corta", async () => {
    const usuario = userEvent.setup();
    render(<FormIngreso onListo={vi.fn()} />);
    await usuario.type(screen.getByLabelText("Nombre"), "Ana Pérez");
    await usuario.type(screen.getByLabelText("Email"), "ana@gmail.com");
    await usuario.type(screen.getByLabelText("Contraseña"), "corta");
    await usuario.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(screen.getByRole("alert")).toHaveTextContent(/al menos 8/);
    expect(cuenta.registrarCuenta).not.toHaveBeenCalled();
  });

  it("muestra el mensaje del servidor si el ingreso falla", async () => {
    const usuario = userEvent.setup();
    cuenta.ingresarConEmail.mockRejectedValue({
      response: { status: 401, data: { message: "Email o contraseña incorrectos" } },
    });
    render(<FormIngreso modoInicial="entrar" onListo={vi.fn()} />);
    await usuario.type(screen.getByLabelText("Email"), "ana@gmail.com");
    await usuario.type(screen.getByLabelText("Contraseña"), "otra-clave");
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email o contraseña incorrectos");
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();
  });

  it("sin Client ID de Google no ofrece el botón de Google", () => {
    render(<FormIngreso onListo={vi.fn()} />);
    expect(screen.queryByText("o con tu email")).not.toBeInTheDocument();
  });
});

const conSesion = (ui) =>
  render(
    <MemoryRouter>
      <ProveedorSesion>{ui}</ProveedorSesion>
    </MemoryRouter>
  );

describe("InvitacionTarjeta (ticket)", () => {
  it("sin sesión invita; al crear la cuenta suma el turno y muestra la tarjeta", async () => {
    const usuario = userEvent.setup();
    cuenta.registrarCuenta.mockResolvedValue({ cliente: CLIENTE, turnoVinculado: true });
    conSesion(<InvitacionTarjeta turno={TURNO} />);

    await usuario.click(await screen.findByRole("button", { name: "Crear cuenta o entrar" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Después de registrarse, el servidor ya tiene sesión y tarjeta.
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    await usuario.type(screen.getByLabelText("Nombre"), "Ana Pérez");
    await usuario.type(screen.getByLabelText("Email"), "ana@gmail.com");
    await usuario.type(screen.getByLabelText("Contraseña"), "clave-segura");
    await usuario.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(cuenta.registrarCuenta.mock.calls[0][0].turno).toEqual({ turnoId: "t1", editToken: "tk-secreto" });
    expect(await screen.findByText("Este turno suma a tu tarjeta")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("1 de 5")).toBeInTheDocument();
  });

  it("Escape cierra la ventana", async () => {
    const usuario = userEvent.setup();
    conSesion(<InvitacionTarjeta turno={TURNO} />);
    await usuario.click(await screen.findByRole("button", { name: "Crear cuenta o entrar" }));
    await usuario.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reservado con la sesión: muestra la tarjeta que devolvió la reserva", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    conSesion(<InvitacionTarjeta turno={TURNO} resultado={{ tarjeta: TARJETA, premioAplicado: false }} />);
    expect(await screen.findByText("Este turno suma a tu tarjeta")).toBeInTheDocument();
    expect(screen.getByText(/El sello lo pone el barbero/)).toBeInTheDocument();
  });

  it("con sesión pero sin vincular: ofrece sumarlo", async () => {
    const usuario = userEvent.setup();
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    cuenta.vincularTurno.mockResolvedValue({ turnoVinculado: true, tarjeta: TARJETA });
    conSesion(<InvitacionTarjeta turno={TURNO} />);

    await usuario.click(await screen.findByRole("button", { name: "Sumar este turno a mi tarjeta" }));

    expect(cuenta.vincularTurno).toHaveBeenCalledWith({ turnoId: "t1", editToken: "tk-secreto" });
    expect(await screen.findByText("Este turno suma a tu tarjeta")).toBeInTheDocument();
  });

  it("con la tarjeta pausada desde el panel no invita ni promete sellos", async () => {
    cuenta.obtenerPrograma.mockResolvedValue({ ...PROGRAMA, activo: false });
    conSesion(<InvitacionTarjeta turno={TURNO} />);
    await waitFor(() => expect(cuenta.obtenerPrograma).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Crear cuenta o entrar" })).not.toBeInTheDocument()
    );
  });

  it("con la tarjeta suspendida, el ticket no dice que el turno suma", async () => {
    const suspendida = { ...TARJETA, suspendida: true };
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: suspendida });
    conSesion(<InvitacionTarjeta turno={TURNO} resultado={{ tarjeta: suspendida, premioAplicado: false }} />);
    await waitFor(() => expect(cuenta.obtenerCuenta).toHaveBeenCalled());
    expect(screen.queryByText("Este turno suma a tu tarjeta")).not.toBeInTheDocument();
  });
});

describe("/mi-tarjeta", () => {
  const pagina = () =>
    render(
      <MemoryRouter>
        <MiTarjeta />
      </MemoryRouter>
    );

  it("sin sesión muestra el ingreso", async () => {
    pagina();
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("con sesión muestra los sellos y cuándo vencen", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    pagina();
    expect(await screen.findByText("Hola, Ana Pérez.")).toBeInTheDocument();
    expect(screen.getByText("Te faltan 4 sellos para el corte gratis.")).toBeInTheDocument();
    expect(screen.getByText("Sello · 10 de diciembre")).toBeInTheDocument();
    expect(screen.getByText("vence el 10 de marzo")).toBeInTheDocument();
  });

  it("muestra las promociones activas, con «Sujeto a revisión»", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    pagina();
    expect(await screen.findByRole("heading", { name: "Promociones activas" })).toBeInTheDocument();
    expect(screen.getByText("Cada visita suma un sello")).toBeInTheDocument();
    expect(screen.getByText("Traé un amigo")).toBeInTheDocument();
    expect(screen.getByText("Vení con dos amigos")).toBeInTheDocument();
    expect(screen.getByText(/Sujeto a revisión/)).toBeInTheDocument();
  });

  it("una promo apagada desde el panel no se muestra", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    cuenta.obtenerPrograma.mockResolvedValue({ activo: true, promociones: { amigo: false, dosAmigos: true } });
    pagina();
    expect(await screen.findByText("Vení con dos amigos")).toBeInTheDocument();
    expect(screen.queryByText("Traé un amigo")).not.toBeInTheDocument();
  });

  it("con la tarjeta pausada avisa que no suma y no muestra promos", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    cuenta.obtenerPrograma.mockResolvedValue({ ...PROGRAMA, activo: false });
    pagina();
    expect(await screen.findByText(/está en pausa/)).toBeInTheDocument();
    expect(screen.queryByText("Promociones activas")).not.toBeInTheDocument();
    // La tarjeta se sigue viendo.
    expect(screen.getByText("1 de 5")).toBeInTheDocument();
  });

  it("suspendida: muestra el aviso con el contacto en lugar de los sellos", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: { ...TARJETA, suspendida: true } });
    pagina();
    expect(await screen.findByText("Tu tarjeta está suspendida")).toBeInTheDocument();
    expect(screen.getByText(/contactá a administración/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Escribir a administración" })).toHaveAttribute(
      "href",
      "https://wa.me/595983974440"
    );
    expect(screen.queryByText("1 de 5")).not.toBeInTheDocument();
    expect(screen.queryByText("Promociones activas")).not.toBeInTheDocument();
  });

  it("los sellos de promo y los que esperan la próxima tarjeta se explican", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({
      cliente: CLIENTE,
      tarjeta: {
        ...TARJETA,
        enEspera: 1,
        sellos: [{ ...TARJETA.sellos[0], origen: "promo_amigo" }],
      },
    });
    pagina();
    expect(await screen.findByText("Promo: trajiste un amigo · 10 de diciembre")).toBeInTheDocument();
    expect(screen.getByText(/1 sello esperando/)).toBeInTheDocument();
  });

  it("con el premio disponible muestra hasta cuándo vale", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({
      cliente: CLIENTE,
      tarjeta: {
        ...TARJETA,
        estado: "completa",
        sellos: Array.from({ length: 5 }, () => TARJETA.sellos[0]),
        premio: { venceEl: "2027-03-20T15:00:00.000Z", reservado: false },
      },
    });
    pagina();
    expect(await screen.findByText("Disponible")).toBeInTheDocument();
    expect(screen.getByText("20 de marzo")).toBeInTheDocument();
  });

  it("salir cierra la sesión y vuelve al ingreso", async () => {
    const usuario = userEvent.setup();
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    cuenta.salirDeCuenta.mockResolvedValue(null);
    pagina();
    await usuario.click(await screen.findByRole("button", { name: "Salir de mi cuenta" }));
    await waitFor(() => expect(cuenta.salirDeCuenta).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });
});

describe("AvisoCuenta (invitación en la landing)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  const usuarioConReloj = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const esperarDemora = () => act(() => vi.advanceTimersByTime(DEMORA_MS + 10));

  it("aparece unos segundos después, sin tomar el foco; «Ahora no» lo cierra y no vuelve", async () => {
    const usuario = usuarioConReloj();
    const { unmount } = conSesion(<AvisoCuenta paso={1} confirmado={null} />);
    await waitFor(() => expect(cuenta.obtenerCuenta).toHaveBeenCalled());
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();

    await esperarDemora();
    expect(await screen.findByText("Tu corte gratis te espera")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();
    unmount();

    // Otra visita en el mismo dispositivo: sigue cerrado.
    conSesion(<AvisoCuenta paso={1} confirmado={null} />);
    await esperarDemora();
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();
  });

  it("no aparece a quien ya tiene cuenta", async () => {
    cuenta.obtenerCuenta.mockResolvedValue({ cliente: CLIENTE, tarjeta: TARJETA });
    conSesion(<AvisoCuenta paso={1} confirmado={null} />);
    await waitFor(() => expect(cuenta.obtenerCuenta).toHaveBeenCalled());
    await esperarDemora();
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();
  });

  it("no aparece con la tarjeta pausada desde el panel", async () => {
    cuenta.obtenerPrograma.mockResolvedValue({ ...PROGRAMA, activo: false });
    conSesion(<AvisoCuenta paso={1} confirmado={null} />);
    await waitFor(() => expect(cuenta.obtenerPrograma).toHaveBeenCalled());
    await esperarDemora();
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();
  });

  it("nombra las promos de amigos solo si hay alguna activa", async () => {
    cuenta.obtenerPrograma.mockResolvedValue({ activo: true, promociones: { amigo: false, dosAmigos: false } });
    conSesion(<AvisoCuenta paso={1} confirmado={null} />);
    await waitFor(() => expect(cuenta.obtenerPrograma).toHaveBeenCalled());
    await esperarDemora();
    expect(await screen.findByText("Tu corte gratis te espera")).toBeInTheDocument();
    expect(screen.queryByText(/promos para cuando venís con amigos/)).not.toBeInTheDocument();
  });

  it("no aparece mientras está reservando", async () => {
    conSesion(<AvisoCuenta paso={2} confirmado={null} />);
    await esperarDemora();
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();
  });

  it("«Crear cuenta» abre la ventana en la pestaña de crear", async () => {
    const usuario = usuarioConReloj();
    conSesion(<AvisoCuenta paso={1} confirmado={null} />);
    await esperarDemora();
    await usuario.click(await screen.findByRole("button", { name: "Crear cuenta" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toBeInTheDocument();
    await usuario.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Tu corte gratis te espera")).not.toBeInTheDocument();
  });
});
