import { describe, expect, it } from "vitest";
import {
  anticiparPremio,
  casilleros,
  fechaCorta,
  hayPromosDeAmigos,
  premioDisponible,
  progreso,
  promocionesActivas,
  resumenTarjeta,
} from "./tarjeta";

const abierta = (n) => ({
  estado: "abierta",
  sellosParaPremio: 5,
  sellos: Array.from({ length: n }, (_, i) => ({
    fecha: `2026-12-0${i + 1}T15:00:00.000Z`,
    venceEl: `2027-03-0${i + 1}T15:00:00.000Z`,
  })),
  premio: null,
});
const completa = (reservado = false) => ({
  ...abierta(5),
  estado: "completa",
  premio: { venceEl: "2027-03-10T15:00:00.000Z", reservado },
});

const CORTE = { _id: "c", nombre: "Corte", precio: 50000, incluyeCorte: true, esCortePremio: true };
const COMBO = { _id: "k", nombre: "Combo", precio: 80000, incluyeCorte: true };
const CEJA = { _id: "e", nombre: "Ceja", precio: 20000 };

describe("tarjeta de sellos (vista)", () => {
  it("arma 5 casilleros con los sellos primero", () => {
    const c = casilleros(abierta(2));
    expect(c).toHaveLength(5);
    expect(c.map((x) => x.lleno)).toEqual([true, true, false, false, false]);
    expect(c[0].venceEl).toBe("2027-03-01T15:00:00.000Z");
    expect(progreso(abierta(2))).toBe("2 de 5");
  });

  it("el premio está disponible solo con la tarjeta completa y sin reservar", () => {
    expect(premioDisponible(abierta(4))).toBe(false);
    expect(premioDisponible(completa())).toBe(true);
    expect(premioDisponible(completa(true))).toBe(false);
    expect(premioDisponible(null)).toBe(false);
  });

  it("resume lo que falta o el premio", () => {
    expect(resumenTarjeta(abierta(4))).toBe("Te falta 1 sello para el corte gratis.");
    expect(resumenTarjeta(abierta(1))).toBe("Te faltan 4 sellos para el corte gratis.");
    expect(resumenTarjeta(completa())).toMatch(/Tenés un corte gratis/);
    expect(resumenTarjeta(completa(true))).toMatch(/reservado/);
  });

  describe("anticipar el corte gratis en la reserva", () => {
    it("con corte: descuenta el precio del corte con este barbero", () => {
      expect(anticiparPremio(completa(), [CORTE], [CORTE, COMBO, CEJA])).toEqual({ descuento: 50000 });
    });

    it("con combo: el mismo descuento", () => {
      expect(anticiparPremio(completa(), [COMBO], [CORTE, COMBO])).toEqual({ descuento: 50000 });
    });

    it("el descuento no pasa del total", () => {
      const corteCaro = { ...CORTE, precio: 90000 };
      expect(anticiparPremio(completa(), [COMBO], [corteCaro, COMBO])).toEqual({ descuento: 80000 });
    });

    it("solo ceja: no se aplica (queda guardado)", () => {
      expect(anticiparPremio(completa(), [CEJA], [CORTE, CEJA])).toBeNull();
    });

    it("sin premio disponible: nada", () => {
      expect(anticiparPremio(abierta(3), [CORTE], [CORTE])).toBeNull();
      expect(anticiparPremio(completa(true), [CORTE], [CORTE])).toBeNull();
    });

    it("si el barbero no tiene el corte en su lista, el monto lo decide el servidor", () => {
      expect(anticiparPremio(completa(), [COMBO], [COMBO])).toEqual({ descuento: null });
    });
  });

  it("formatea la fecha en Asunción", () => {
    // 02:00 UTC del 1 de marzo = 23:00 del 28 de febrero en Asunción.
    expect(fechaCorta("2027-03-01T02:00:00.000Z")).toBe("28 de febrero");
  });
});

describe("promociones", () => {
  const programa = (activo, amigo, dosAmigos) => ({ activo, promociones: { amigo, dosAmigos } });

  it("con todo activo: la regla base y las dos promos, en ese orden", () => {
    expect(promocionesActivas(programa(true, true, true)).map((p) => p.clave)).toEqual([
      "visita",
      "amigo",
      "dosAmigos",
    ]);
  });

  it("cada promo se apaga por separado; la regla base queda", () => {
    expect(promocionesActivas(programa(true, false, true)).map((p) => p.clave)).toEqual(["visita", "dosAmigos"]);
    expect(promocionesActivas(programa(true, false, false)).map((p) => p.clave)).toEqual(["visita"]);
    expect(hayPromosDeAmigos(programa(true, false, false))).toBe(false);
  });

  it("con la tarjeta pausada no hay promociones", () => {
    expect(promocionesActivas(programa(false, true, true))).toEqual([]);
    expect(hayPromosDeAmigos(programa(false, true, true))).toBe(false);
  });
});
