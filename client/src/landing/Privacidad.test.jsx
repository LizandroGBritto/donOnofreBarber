import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import * as cliente from "./datos/clienteLanding";
import Privacidad from "./Privacidad";

vi.mock("./datos/clienteLanding", () => ({
  obtenerContacto: vi.fn(),
  obtenerUbicacion: vi.fn(),
}));

const mostrar = () =>
  render(
    <MemoryRouter>
      <Privacidad />
    </MemoryRouter>
  );

describe("Privacidad", () => {
  it("dice qué datos se piden y toma el contacto del panel", async () => {
    cliente.obtenerContacto.mockResolvedValue({ whatsapp: "0981 123 456", correo: "hola@ejemplo.com" });
    cliente.obtenerUbicacion.mockResolvedValue({ direccion: "Sobre Calle Falsa 123" });

    mostrar();

    expect(screen.getByRole("heading", { level: 1, name: "Política de privacidad" })).toBeInTheDocument();
    expect(screen.getByText(/Nombre y celular/)).toBeInTheDocument();
    expect(await screen.findByText("WhatsApp: 0981 123 456")).toBeInTheDocument();
    expect(screen.getByText("Correo: hola@ejemplo.com")).toBeInTheDocument();
    expect(await screen.findByText("Dirección: Sobre Calle Falsa 123.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Volver/ })).toHaveAttribute("href", "/");
  });

  it("sin contacto cargado, manda al local", async () => {
    cliente.obtenerContacto.mockResolvedValue(null);
    cliente.obtenerUbicacion.mockResolvedValue(null);

    mostrar();

    expect(await screen.findByText(/En el local, a cualquier barbero/)).toBeInTheDocument();
  });
});
