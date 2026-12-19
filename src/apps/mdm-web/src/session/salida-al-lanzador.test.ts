import { describe, expect, it } from "vitest";
import {
  lanzadorDeVuelta,
  lanzadorDelReferrer,
  salidaDeLaSuite,
  lanzadoresPermitidos,
} from "./salida-al-lanzador.ts";

const REAL = "http://suite.localhost:4210/";
const PROTOTIPO = "http://127.0.0.1:4200/";
const PERMITIDOS = lanzadoresPermitidos(
  `${REAL}, ${PROTOTIPO}, javascript:alert(1)`,
);

describe("salida de MDM al lanzador de la suite (D-031 de SSM)", () => {
  it("lee la lista de lanzadores permitidos y descarta lo que no es http(s)", () => {
    expect(PERMITIDOS).toEqual([REAL, PROTOTIPO]);
    expect(lanzadoresPermitidos(undefined)).toEqual([]);
  });

  it("el referrer elige en la lista, por origen; fuera de ella no cuenta", () => {
    expect(
      lanzadorDelReferrer("http://127.0.0.1:4200/inicio", PERMITIDOS),
    ).toBe(PROTOTIPO);
    expect(
      lanzadorDelReferrer("https://malicioso.example/", PERMITIDOS),
    ).toBeNull();
  });

  it("vuelve al recordado si sigue permitido; si no, al primero; sin lista, a ninguno", () => {
    expect(lanzadorDeVuelta(PROTOTIPO, PERMITIDOS)).toBe(PROTOTIPO);
    expect(lanzadorDeVuelta("https://otro.example/", PERMITIDOS)).toBe(REAL);
    expect(lanzadorDeVuelta(null, [])).toBeNull();
  });

  it("cerrar sesión va a la salida de la suite, que hace el cierre global (D-039)", () => {
    expect(salidaDeLaSuite(PROTOTIPO, PERMITIDOS)).toBe(`${PROTOTIPO}salir`);
    expect(salidaDeLaSuite("https://otro.example/", PERMITIDOS)).toBe(`${REAL}salir`);
    expect(salidaDeLaSuite(null, [])).toBeNull();
  });
});
