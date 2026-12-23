import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import ParaguayDateUtil from "../../utils/paraguayDate";
import Clientes from "./Clientes";
import SellarTurno from "./SellarTurno";

vi.mock("axios");

const HOY = ParaguayDateUtil.startOfDay().toISOString();
const MANANA = ParaguayDateUtil.startOfDay().add(1, "day").toISOString();
const turno = (extra = {}) => ({
  _id: "t1",
  fecha: HOY,
  hora: "10:00",
  estado: "reservado",
  cliente: "c1",
  selladoEn: null,
  premio: { tarjeta: null, descuento: 0 },
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Sellar un turno", () => {
  it("sella el turno de un cliente con cuenta y avisa cómo quedó la tarjeta", async () => {
    const usuario = userEvent.setup();
    const onSellado = vi.fn();
    axios.post.mockResolvedValue({ data: { tarjeta: { estado: "abierta", sellos: [{}, {}], sellosParaPremio: 5 } } });
    render(<SellarTurno turno={turno()} onSellado={onSellado} />);

    await usuario.click(screen.getByRole("button", { name: "Sellar" }));

    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/agenda\/t1\/sello$/);
    expect(await screen.findByRole("status")).toHaveTextContent("Sellado: 2 de 5");
    expect(onSellado).toHaveBeenCalledWith(expect.objectContaining({ _id: "t1", estado: "completado" }));
  });

  it("muestra el motivo si el servidor lo rechaza", async () => {
    const usuario = userEvent.setup();
    axios.post.mockRejectedValue({ response: { status: 409, data: { message: "Este turno ya sumó su sello" } } });
    render(<SellarTurno turno={turno()} onSellado={vi.fn()} />);

    await usuario.click(screen.getByRole("button", { name: "Sellar" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Este turno ya sumó su sello");
  });

  it("no ofrece sellar un turno de un día futuro", () => {
    render(<SellarTurno turno={turno({ fecha: MANANA })} onSellado={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Sellar" })).toBeDisabled();
  });

  it("sin cuenta de cliente no muestra nada", () => {
    const { container } = render(<SellarTurno turno={turno({ cliente: null })} onSellado={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("marca el corte gratis y el turno ya sellado", () => {
    const { rerender } = render(
      <SellarTurno turno={turno({ premio: { tarjeta: "tj1", descuento: 50000 } })} onSellado={vi.fn()} />
    );
    expect(screen.getByText("Corte gratis")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<SellarTurno turno={turno({ selladoEn: HOY })} onSellado={vi.fn()} />);
    expect(screen.getByText("Sellado ✓")).toBeInTheDocument();
  });
});

describe("Clientes", () => {
  const CLIENTES = [
    {
      _id: "c1",
      nombre: "Ana Pérez",
      email: "ana@gmail.com",
      celular: "0981123456",
      conGoogle: false,
      tarjeta: { estado: "abierta", sellos: [{}, {}, {}], sellosParaPremio: 5 },
    },
  ];

  it("lista las cuentas con su tarjeta", async () => {
    axios.get.mockResolvedValue({ data: { clientes: CLIENTES } });
    render(<Clientes esAdmin={false} />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("3 de 5 sellos")).toBeInTheDocument();
    // Un barbero no resetea contraseñas.
    expect(screen.queryByRole("button", { name: "Resetear contraseña" })).not.toBeInTheDocument();
  });

  it("busca con lo que se escribe", async () => {
    const usuario = userEvent.setup();
    axios.get.mockResolvedValue({ data: { clientes: CLIENTES } });
    render(<Clientes esAdmin={false} />);
    await screen.findByText("Ana Pérez");

    await usuario.type(screen.getByLabelText("Buscar"), "ana");
    await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ params: { q: "ana" } })));
  });

  it("el admin resetea la contraseña, con confirmación, y la ve una vez", async () => {
    const usuario = userEvent.setup();
    axios.get.mockResolvedValue({ data: { clientes: CLIENTES } });
    axios.post.mockResolvedValue({ data: { password: "abcd-efgh-jkmn" } });
    render(<Clientes esAdmin />);

    await usuario.click(await screen.findByRole("button", { name: "Resetear contraseña" }));
    expect(axios.post).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("button", { name: "Sí, resetear" }));

    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/clientes\/c1\/resetear-password$/);
    expect(await screen.findByText("abcd-efgh-jkmn")).toBeInTheDocument();
    expect(screen.getByText(/no se vuelve a mostrar/)).toBeInTheDocument();
  });
});
