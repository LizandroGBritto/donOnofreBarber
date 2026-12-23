import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import ParaguayDateUtil from "../../utils/paraguayDate";
import Clientes from "./Clientes";
import SellarTurno from "./SellarTurno";
import DetalleCliente from "./DetalleCliente";
import SeccionSellos from "./SeccionSellos";
import { olvidarPrograma } from "./tarjetaPanel";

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

const PROGRAMA = { activo: true, promociones: { amigo: true, dosAmigos: true } };

/** axios.get por ruta: el programa y lo que pida cada prueba. */
const rutasGet = (extra = {}) => {
  axios.get.mockImplementation((url) => {
    if (/\/api\/programa-tarjeta$/.test(url)) {
      return Promise.resolve({ data: { programa: extra.programa || PROGRAMA } });
    }
    for (const [patron, data] of Object.entries(extra)) {
      if (patron !== "programa" && url.includes(patron)) return Promise.resolve({ data });
    }
    return Promise.resolve({ data: {} });
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  olvidarPrograma();
  rutasGet();
});

describe("Sellar un turno", () => {
  it("sella el turno de un cliente con cuenta y avisa cómo quedó la tarjeta", async () => {
    const usuario = userEvent.setup();
    const onSellado = vi.fn();
    axios.post.mockResolvedValue({ data: { tarjeta: { estado: "abierta", sellos: [{}, {}], sellosParaPremio: 5 } } });
    render(<SellarTurno turno={turno()} onActualizado={onSellado} />);

    await usuario.click(screen.getByRole("button", { name: "Sellar" }));

    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/agenda\/t1\/sello$/);
    expect(await screen.findByRole("status")).toHaveTextContent("Sellado: 2 de 5");
    expect(onSellado).toHaveBeenCalledWith(expect.objectContaining({ _id: "t1", estado: "completado" }));
  });

  it("muestra el motivo si el servidor lo rechaza", async () => {
    const usuario = userEvent.setup();
    axios.post.mockRejectedValue({ response: { status: 409, data: { message: "Este turno ya sumó su sello" } } });
    render(<SellarTurno turno={turno()} onActualizado={vi.fn()} />);

    await usuario.click(screen.getByRole("button", { name: "Sellar" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Este turno ya sumó su sello");
  });

  it("no ofrece sellar un turno de un día futuro", () => {
    render(<SellarTurno turno={turno({ fecha: MANANA })} onActualizado={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Sellar" })).toBeDisabled();
  });

  it("un turno libre no muestra nada", () => {
    const { container } = render(
      <SellarTurno turno={turno({ cliente: null, estado: "disponible" })} onActualizado={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("sin cuenta: busca la cuenta del cliente y la asocia al turno", async () => {
    const usuario = userEvent.setup();
    const onActualizado = vi.fn();
    rutasGet({
      "/api/clientes": { clientes: [{ _id: "c9", nombre: "Ana Pérez", email: "ana@gmail.com" }] },
    });
    axios.post.mockResolvedValue({ data: { turnoId: "t1", cliente: "c9" } });
    render(<SellarTurno turno={turno({ cliente: null })} onActualizado={onActualizado} />);

    await usuario.click(screen.getByRole("button", { name: "Asociar cuenta" }));
    await usuario.type(screen.getByLabelText("Buscar la cuenta del cliente"), "ana");
    await usuario.click(await screen.findByRole("button", { name: "Elegir" }));

    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/agenda\/t1\/asociar-cliente$/);
    expect(axios.post.mock.calls[0][1]).toEqual({ clienteId: "c9" });
    await waitFor(() => expect(onActualizado).toHaveBeenCalledWith(expect.objectContaining({ cliente: "c9" })));
  });

  it("promo «trajo un amigo»: pide el nombre y manda la promo", async () => {
    const usuario = userEvent.setup();
    const onActualizado = vi.fn();
    axios.post.mockResolvedValue({ data: { tarjeta: { estado: "abierta", sellos: [{}, {}], sellosParaPremio: 5 } } });
    render(<SellarTurno turno={turno()} onActualizado={onActualizado} />);

    await usuario.click(screen.getByRole("button", { name: "Promo" }));
    await usuario.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Anotá a quién trajo");
    expect(axios.post).not.toHaveBeenCalled();

    await usuario.type(screen.getByLabelText("Trajo a"), "Juan");
    await usuario.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/agenda\/t1\/sello$/);
    expect(axios.post.mock.calls[0][1]).toEqual({ promo: "amigo", trajoA: "Juan" });
    expect(await screen.findByRole("status")).toHaveTextContent("Trajo un amigo: +2");
  });

  it("promo «vino con dos amigos»: aplica el corte gratis y marca el turno", async () => {
    const usuario = userEvent.setup();
    const onActualizado = vi.fn();
    axios.post.mockResolvedValue({ data: { descuento: 50000, costoTotal: 0 } });
    render(<SellarTurno turno={turno()} onActualizado={onActualizado} />);

    await usuario.click(screen.getByRole("button", { name: "Promo" }));
    await usuario.click(screen.getByLabelText(/Vino con dos amigos/));
    await usuario.type(screen.getByLabelText("Vino con"), "Juan y Pedro");
    await usuario.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/agenda\/t1\/corte-dos-amigos$/);
    await waitFor(() =>
      expect(onActualizado).toHaveBeenCalledWith(
        expect.objectContaining({ premio: expect.objectContaining({ origen: "dos_amigos" }) })
      )
    );
  });

  it("con la tarjeta pausada no ofrece sellar ni promos", async () => {
    rutasGet({ programa: { activo: false, promociones: { amigo: true, dosAmigos: true } } });
    render(<SellarTurno turno={turno()} onActualizado={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Sellar" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Promo" })).toBeDisabled();
  });

  it("con las dos promos apagadas no aparece el botón Promo", async () => {
    rutasGet({ programa: { activo: true, promociones: { amigo: false, dosAmigos: false } } });
    render(<SellarTurno turno={turno()} onActualizado={vi.fn()} />);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Promo" })).not.toBeInTheDocument());
  });

  it("marca el corte gratis y el turno ya sellado", () => {
    const { rerender } = render(
      <SellarTurno turno={turno({ premio: { tarjeta: "tj1", descuento: 50000 } })} onActualizado={vi.fn()} />
    );
    expect(screen.getByText("Corte gratis")).toBeInTheDocument();
    rerender(
      <SellarTurno turno={turno({ premio: { origen: "dos_amigos", tarjeta: null } })} onActualizado={vi.fn()} />
    );
    expect(screen.getByText("Corte gratis · dos amigos")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<SellarTurno turno={turno({ selladoEn: HOY })} onActualizado={vi.fn()} />);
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
    rutasGet({ "/api/clientes": { clientes: CLIENTES } });
    render(<Clientes esAdmin={false} />);

    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("3 de 5 sellos")).toBeInTheDocument();
    // Un barbero no resetea contraseñas.
    expect(screen.queryByRole("button", { name: "Resetear contraseña" })).not.toBeInTheDocument();
  });

  it("busca con lo que se escribe", async () => {
    const usuario = userEvent.setup();
    rutasGet({ "/api/clientes": { clientes: CLIENTES } });
    render(<Clientes esAdmin={false} />);
    await screen.findByText("Ana Pérez");

    await usuario.type(screen.getByLabelText("Buscar"), "ana");
    await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ params: { q: "ana" } })));
  });

  it("el admin resetea la contraseña, con confirmación, y la ve una vez", async () => {
    const usuario = userEvent.setup();
    rutasGet({ "/api/clientes": { clientes: CLIENTES } });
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

const DETALLE = {
  cliente: { _id: "c1", nombre: "Ana Pérez", email: "ana@gmail.com", celular: "", conGoogle: true, creadoEl: HOY },
  tarjeta: {
    estado: "abierta",
    suspendida: false,
    sellosParaPremio: 5,
    enEspera: 0,
    arrastre: [],
    premio: null,
    sellos: [
      { _id: "s1", origen: "turno", fecha: HOY, venceEl: MANANA, nota: "" },
      { _id: "s2", origen: "promo_amigo", fecha: HOY, venceEl: MANANA, nota: "Trajo a: Juan" },
    ],
  },
  anteriores: [],
  turnos: [],
  movimientos: [{ _id: "m1", tipo: "promo_amigo", cantidad: 2, nota: "Trajo a: Juan", fecha: HOY, usuario: "dueno" }],
};

describe("Detalle del cliente", () => {
  it("muestra los sellos con su origen y el historial", async () => {
    rutasGet({ "/api/clientes/c1": DETALLE });
    render(<DetalleCliente clienteId="c1" esAdmin={false} onCerrar={vi.fn()} />);

    expect(await screen.findByText("2 de 5 sellos")).toBeInTheDocument();
    expect(screen.getAllByText("Trajo a: Juan").length).toBeGreaterThan(0);
    expect(screen.getByText(/Promo: trajo un amigo/)).toBeInTheDocument();
  });

  it("el barbero carga sellos pero no ve quitar ni suspender", async () => {
    const usuario = userEvent.setup();
    rutasGet({ "/api/clientes/c1": DETALLE });
    axios.post.mockResolvedValue({ data: { tarjeta: DETALLE.tarjeta } });
    render(<DetalleCliente clienteId="c1" esAdmin={false} onCerrar={vi.fn()} />);
    await screen.findByText("2 de 5 sellos");

    expect(screen.queryByRole("button", { name: "Quitar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Suspender tarjeta" })).not.toBeInTheDocument();

    await usuario.selectOptions(screen.getByLabelText("Sellos"), "2");
    await usuario.type(screen.getByLabelText("Motivo (opcional)"), "Visita sin turno");
    await usuario.click(screen.getByRole("button", { name: "Cargar" }));
    expect(axios.post.mock.calls[0][0]).toMatch(/\/api\/clientes\/c1\/sellos$/);
    expect(axios.post.mock.calls[0][1]).toEqual({ cantidad: 2, nota: "Visita sin turno" });
  });

  it("el admin quita un sello con confirmación y suspende la tarjeta", async () => {
    const usuario = userEvent.setup();
    rutasGet({ "/api/clientes/c1": DETALLE });
    axios.delete.mockResolvedValue({ data: {} });
    axios.post.mockResolvedValue({ data: {} });
    render(<DetalleCliente clienteId="c1" esAdmin onCerrar={vi.fn()} />);
    await screen.findByText("2 de 5 sellos");

    await usuario.click(screen.getAllByRole("button", { name: "Quitar" })[0]);
    expect(axios.delete).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("button", { name: "Sí, quitar" }));
    expect(axios.delete.mock.calls[0][0]).toMatch(/\/api\/clientes\/c1\/sellos\/s1$/);

    await usuario.click(await screen.findByRole("button", { name: "Suspender tarjeta" }));
    await usuario.click(screen.getByRole("button", { name: "Sí, suspender" }));
    expect(axios.post.mock.calls.at(-1)[0]).toMatch(/\/api\/clientes\/c1\/suspender$/);
  });
});

describe("Sección Sellos", () => {
  const METRICAS = {
    cortesGratis: { tarjeta: { total: 3, mes: 1 }, dosAmigos: { total: 2, mes: 2 }, descuentoTotal: 250000 },
    tarjetas: { completasSinCanjear: 4, premiosVencidos: 1 },
    sellos: { porVisita: 10, porPromoAmigo: 4, manuales: 1, quitados: 0 },
    promos: { amigo: { total: 2, mes: 1 }, dosAmigos: { total: 2, mes: 2 } },
    clientes: { conCuenta: 12, suspendidos: 1 },
  };

  it("muestra los números y apaga una promo", async () => {
    const usuario = userEvent.setup();
    rutasGet({ "/metricas": METRICAS });
    axios.put.mockResolvedValue({
      data: { programa: { activo: true, promociones: { amigo: false, dosAmigos: true } } },
    });
    render(<SeccionSellos />);

    expect(await screen.findByText("Cortes gratis canjeados (tarjeta)")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();

    await usuario.click(screen.getByRole("switch", { name: /Trajo un amigo/ }));
    expect(axios.put.mock.calls[0][1]).toEqual({ promociones: { amigo: false } });
  });
});
