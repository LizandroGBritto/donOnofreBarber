import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BarraAccion from "./BarraAccion";

const props = { visible: true, etiqueta: "Horario", resumen: "Jue 24, 10:00", habilitado: true, onAtras: vi.fn(), onSeguir: vi.fn() };

describe("BarraAccion", () => {
  it("«Continuar» y «Confirmar» son botones distintos: el de seguir nunca se vuelve submit", () => {
    // Si React reusara el mismo botón, el clic en «Continuar» lo convertía en
    // submit antes de que el navegador terminara el clic y se enviaba el
    // formulario de la reserva.
    const { rerender } = render(<BarraAccion {...props} textoBoton="Continuar" />);
    const seguir = screen.getByRole("button", { name: "Continuar" });
    expect(seguir).toHaveAttribute("type", "button");

    rerender(<BarraAccion {...props} textoBoton="Confirmar" formulario="form-reserva" />);
    const enviar = screen.getByRole("button", { name: "Confirmar" });
    expect(enviar).toHaveAttribute("type", "submit");
    expect(enviar).toHaveAttribute("form", "form-reserva");
    expect(enviar).not.toBe(seguir);
    expect(seguir.isConnected).toBe(false);
    expect(seguir).toHaveAttribute("type", "button");
  });
});
