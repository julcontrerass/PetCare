jest.mock("@expo/vector-icons", () => require("./iconosFalsos"));
import { Platform } from "react-native";
import { Colores, sombra, Tema } from "../../src/ui/common/tema";

describe("sombra", () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  describe("tema", () => {
    afterEach(async () => {
      await Tema.cambiar("claro");
    });

    it("alternar cambia la paleta global y permite volver al claro", async () => {
      await Tema.cambiar("oscuro");
      expect(Tema.oscuro()).toBe(true);
      expect(Colores.loginBg).toBe("#102231");
      await Tema.alternar();
      expect(Tema.oscuro()).toBe(false);
      expect(Colores.loginBg).toBe("#F7F6F1");
    });
  });

  it("usa boxShadow en la web (sin shadow* ni elevation)", () => {
    Platform.OS = "web";
    const s = sombra(2) as Record<string, unknown>;
    expect(typeof s.boxShadow).toBe("string");
    expect(s.shadowColor).toBeUndefined();
    expect(s.elevation).toBeUndefined();
  });

  it("usa elevation en Android y nada en el nivel 0", () => {
    Platform.OS = "android";
    expect(sombra(1)).toEqual({ elevation: 2 });
    expect(sombra(0)).toEqual({});
  });
});
