/* Modo oscuro: los estilos y las tablas de colores dan su versión oscura cuando el tema es oscuro. */
import { StyleSheet } from "react-native";
import { colorOscuro, conTema, instalarEstilosConTema, oscurecer } from "../src/theme/estilosConTema";
import { Colores, PALETA_CLARA, PALETA_OSCURA, Tema, tonoDeTexto, VERDE_TEXTO_OSCURO } from "../src/ui/common/tema";

afterEach(async () => { await Tema.cambiar("claro"); });

describe("modo oscuro", () => {
  it("cada color de la paleta pasa a su oscuro; el texto blanco sigue blanco y el verde se aclara", () => {
    expect(colorOscuro("backgroundColor", PALETA_CLARA.white)).toBe(PALETA_OSCURA.white);
    expect(colorOscuro("color", PALETA_CLARA.brandNavy)).toBe(PALETA_OSCURA.brandNavy);
    expect(colorOscuro("color", "#FFFFFF")).toBe("#FFFFFF");
    expect(colorOscuro("color", PALETA_CLARA.primaryTeal)).toBe(VERDE_TEXTO_OSCURO);
    expect(colorOscuro("backgroundColor", PALETA_CLARA.primaryTeal)).toBe(PALETA_CLARA.primaryTeal);
    // Los colores de estado como texto se aclaran; como fondo (botones) quedan igual
    expect(colorOscuro("color", PALETA_CLARA.successGreen)).toBe("#5FD39A");
    expect(colorOscuro("backgroundColor", PALETA_CLARA.dangerRed)).toBe(PALETA_CLARA.dangerRed);
    expect(colorOscuro("backgroundColor", "rgba(255,255,255,0.5)")).toBe("rgba(23, 42, 58, 0.5)");
    expect(colorOscuro("backgroundColor", "#E3F3F1")).toBe("#193744");
    expect(oscurecer({ borderColor: PALETA_CLARA.dividerLight, shadowOffset: { width: 0, height: 2 } }))
      .toEqual({ borderColor: PALETA_OSCURA.dividerLight, shadowOffset: { width: 0, height: 2 } });
  });

  it("los estilos y las tablas siguen al tema al leerse", async () => {
    instalarEstilosConTema();
    const estilos = StyleSheet.create({ tarjeta: { backgroundColor: Colores.white, padding: 4 } });
    const tonos = conTema({ ok: { fondo: PALETA_CLARA.lightGreen } });
    expect(estilos.tarjeta.backgroundColor).toBe(PALETA_CLARA.white);
    expect(tonos.ok.fondo).toBe(PALETA_CLARA.lightGreen);
    await Tema.cambiar("oscuro");
    expect(estilos.tarjeta).toEqual({ backgroundColor: PALETA_OSCURA.white, padding: 4 });
    expect(tonos.ok.fondo).toBe(PALETA_OSCURA.lightGreen);
    // El "blanco" de la paleta pedido como texto se dibuja blanco
    expect(tonoDeTexto(Colores.white)).toBe("#FFFFFF");
    await Tema.cambiar("claro");
    expect(estilos.tarjeta.backgroundColor).toBe(PALETA_CLARA.white);
  });
});
