/* Cuentas de mapa: distancias y cómo se mueve el pin al tocar el mapa. */
import { distanciaKm, puntoTocado, textoDistancia } from "../src/util/geo";
import { porCercania } from "../src/data/repositorio/duenoRepo";

const OBELISCO = { latitud: -34.6037, longitud: -58.3816 };
const CONGRESO = { latitud: -34.6098, longitud: -58.3926 };

describe("geo", () => {
  it("la distancia entre el Obelisco y el Congreso es de poco más de un kilómetro", () => {
    expect(distanciaKm(OBELISCO, CONGRESO)).toBeCloseTo(1.19, 1);
    expect(distanciaKm(OBELISCO, OBELISCO)).toBe(0);
  });

  it("la distancia se lee en metros de cerca y en kilómetros de lejos", () => {
    expect(textoDistancia(0.354)).toBe("a 350 m");
    expect(textoDistancia(0.001)).toBe("a 10 m");
    expect(textoDistancia(2.44)).toBe("a 2,4 km");
    expect(textoDistancia(15.6)).toBe("a 16 km");
  });

  it("tocar el centro no mueve el pin; a la derecha va al este y abajo va al sur", () => {
    const quieto = puntoTocado(OBELISCO, 0, 0, 17);
    expect(quieto.latitud).toBeCloseTo(OBELISCO.latitud, 8);
    expect(quieto.longitud).toBeCloseTo(OBELISCO.longitud, 8);
    const movido = puntoTocado(OBELISCO, 100, 100, 17);
    expect(movido.longitud).toBeGreaterThan(OBELISCO.longitud);
    expect(movido.latitud).toBeLessThan(OBELISCO.latitud);
    // A zoom 17, 100 puntos son unos 100 m (en Buenos Aires, ~0,98 m por punto)
    expect(distanciaKm(OBELISCO, { latitud: OBELISCO.latitud, longitud: movido.longitud })).toBeCloseTo(0.098, 2);
  });

  it("por cercanía: primero lo más cerca y lo que no está en el mapa al final, por nombre", () => {
    const lista = [
      { n: "Zeta", d: null }, { n: "Lejos", d: 8 }, { n: "Alfa", d: null }, { n: "Cerca", d: 0.5 },
    ];
    expect(porCercania(lista, (x) => x.d, (x) => x.n).map((x) => x.n)).toEqual(["Cerca", "Lejos", "Alfa", "Zeta"]);
  });
});
