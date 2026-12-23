import { afterEach, describe, expect, it } from "vitest";
import { DIAS_SIN_MOSTRAR, debeInvitar, guardarDescarte, leerDescarte } from "./invitacionCuenta";

const AHORA = Date.UTC(2026, 11, 23, 15);
const DIA = 24 * 60 * 60 * 1000;
const base = { cargando: false, cliente: null, paso: 1, confirmado: null, descartadaEn: null, ahora: AHORA };

describe("debeInvitar", () => {
  it("no invita con la tarjeta pausada desde el panel", () => {
    expect(debeInvitar({ ...base, programaActivo: false })).toBe(false);
  });

  it("invita a quien entra sin cuenta y todavía no reserva", () => {
    expect(debeInvitar(base)).toBe(true);
  });

  it("no invita mientras se averigua la sesión ni a quien ya tiene cuenta", () => {
    expect(debeInvitar({ ...base, cargando: true })).toBe(false);
    expect(debeInvitar({ ...base, cliente: { _id: "c1" } })).toBe(false);
  });

  it("no invita durante la reserva ni con el ticket a la vista", () => {
    expect(debeInvitar({ ...base, paso: 2 })).toBe(false);
    expect(debeInvitar({ ...base, confirmado: { _id: "t1" } })).toBe(false);
  });

  it("después de cerrarlo no vuelve hasta que pasan los días de pausa", () => {
    expect(debeInvitar({ ...base, descartadaEn: AHORA - DIA })).toBe(false);
    expect(debeInvitar({ ...base, descartadaEn: AHORA - (DIAS_SIN_MOSTRAR - 1) * DIA })).toBe(false);
    expect(debeInvitar({ ...base, descartadaEn: AHORA - DIAS_SIN_MOSTRAR * DIA })).toBe(true);
  });
});

describe("descarte guardado", () => {
  afterEach(() => window.localStorage.clear());

  it("guarda y lee el momento del descarte", () => {
    expect(leerDescarte()).toBeNull();
    guardarDescarte(AHORA);
    expect(leerDescarte()).toBe(AHORA);
  });

  it("ignora un valor que no es una fecha", () => {
    window.localStorage.setItem("invitacionCuenta:descartada", "basura");
    expect(leerDescarte()).toBeNull();
  });
});
