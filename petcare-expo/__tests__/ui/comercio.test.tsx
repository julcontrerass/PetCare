/* Stock y ventas de la veterinaria: reglas del modelo, venta en el mostrador, permisos por rol y anulación. */
jest.mock("@expo/vector-icons", () => require("./iconosFalsos"));
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Escenario, type FuenteEnMemoria } from "../soporte/fuenteEnMemoria";
import { ingresarComo, limpiarServicios, prepararServicios } from "../soporte/pruebaBase";
import { fijarRuta } from "../soporte/rutas";
import { ClinicasRepo } from "../../src/data/repositorio/clinicasRepo";
import { ComercioRepo } from "../../src/data/repositorio/comercioRepo";
import {
  alertas, faltaStock, itemsParaLaBase, leerNumero, pesos, textoComprobante, totalVenta, type Producto,
} from "../../src/model/comercio";
import { LocalDate } from "../../src/util/tiempo";
import { Avisos } from "../../src/ui/common/Avisos";
import { ComercioPantalla } from "../../src/ui/comercio/ComercioPantalla";

const VERA = Escenario.veterinario();
const PAZ = Escenario.veterinario("vet-2", "Dra. Paz");
const LAURA = Escenario.perfil("recep-1", "dueno", "Laura Mostrador", { dni: "35111222" });
let fuente: FuenteEnMemoria;

const producto = (o: Partial<Producto> = {}): Producto => ({
  id: "p", nombre: "Pipeta", categoria: "Antiparasitario", codigo: null, unidad: "unidad", precio: 8500, costo: null,
  stock: 5, stockMinimo: 2, vencimiento: null, activo: true, ...o,
});

describe("reglas de stock y ventas", () => {
  it("formatea pesos y lee lo que se escribe", () => {
    expect(pesos(12345)).toBe("$ 12.345");
    expect(pesos(1500.5)).toBe("$ 1.500,50");
    expect(leerNumero("1.250,50")).toBe(1250.5);
    expect(leerNumero("2")).toBe(2);
    expect(leerNumero("abc")).toBeNull();
  });

  it("avisa sin stock, poco stock, vencido y por vencer", () => {
    const hoy = LocalDate.of(2026, 11, 28);
    expect(alertas(producto({ stock: 0 }), hoy)).toEqual(["sin_stock"]);
    expect(alertas(producto({ stock: 2 }), hoy)).toEqual(["poco_stock"]);
    expect(alertas(producto({ vencimiento: LocalDate.of(2026, 11, 1) }), hoy)).toEqual(["vencido"]);
    expect(alertas(producto({ vencimiento: LocalDate.of(2026, 12, 15) }), hoy)).toEqual(["por_vencer"]);
    expect(alertas(producto({ activo: false, stock: 0 }), hoy)).toEqual([]);
  });

  it("el carrito: total, falta de stock y lo que se manda (sin el precio de los productos)", () => {
    const p = producto();
    const carrito = [
      { tipo: "producto" as const, producto: p, cantidad: 6 },
      { tipo: "concepto" as const, clave: "c", descripcion: "Consulta", precio: 15000, cantidad: 1 },
    ];
    expect(totalVenta(carrito)).toBe(66000);
    expect(faltaStock(carrito)?.producto.nombre).toBe("Pipeta");
    expect(itemsParaLaBase(carrito)).toEqual([{ producto_id: "p", cantidad: 6 }, { descripcion: "Consulta", precio: 15000, cantidad: 1 }]);
  });

  it("el comprobante interno aclara que no es factura", () => {
    const texto = textoComprobante({
      veterinaria: "Panda", numero: 7, fecha: "28/11/2026", vendedor: "Laura", cliente: null, medioPago: "debito",
      items: [{ descripcion: "Pipeta", cantidad: 2, precio_unitario: 8500, subtotal: 17000 }], total: 17000,
    });
    expect(texto).toContain("Comprobante interno N° 000007");
    expect(texto).toContain("2 x Pipeta");
    expect(texto).toContain("TOTAL: $ 17.000");
    expect(texto).toContain("Pago: Débito");
    expect(texto).toContain("Documento no válido como factura.");
  });
});

describe("Ventas y stock en la veterinaria", () => {
  beforeEach(() => {
    fuente = prepararServicios();
    fuente.perfiles.push(VERA, PAZ, LAURA);
    fuente.agregarClinica("cli-1", "Panda", [[VERA.id, ["titular", "veterinario"]], [PAZ.id, ["veterinario"]], [LAURA.id, ["recepcion"]]]);
    fuente.productosGuardados.push(
      { id: "p1", clinica_id: "cli-1", nombre: "Pipeta antipulgas", categoria: "Antiparasitario", codigo: "779", unidad: "unidad", precio: 8500, costo: 5000, stock: 5, stock_minimo: 2, vencimiento: null, activo: true },
      { id: "p2", clinica_id: "cli-1", nombre: "Alimento balanceado", categoria: "Alimento", codigo: null, unidad: "kg", precio: 4000, costo: null, stock: 0, stock_minimo: 5, vencimiento: null, activo: true },
    );
    fijarRuta();
    Avisos.reiniciar();
  });
  afterEach(() => {
    ComercioRepo.limpiar();
    limpiarServicios();
    Avisos.reiniciar();
  });

  async function entrar(perfil: typeof LAURA) {
    await ingresarComo(perfil);
    await ClinicasRepo.cargar();
    await render(<ComercioPantalla />);
    await act(async () => {});
  }

  it("la recepción vende: el precio lo pone la base, baja el stock y sale el comprobante", async () => {
    await entrar(LAURA);
    expect(screen.getByRole("tab", { name: "Stock" })).toBeTruthy();
    // El costo no lo ve quien no tiene permiso de precios
    expect(ComercioRepo.productos.find((p) => p.id === "p1")?.costo).toBeNull();

    await fireEvent.changeText(screen.getByPlaceholderText("Buscar producto por nombre o código..."), "pipeta");
    await fireEvent.press(screen.getByLabelText("Agregar Pipeta antipulgas"));
    await fireEvent.press(screen.getByLabelText("Uno más"));
    expect(screen.getByText("Cobrar $ 17.000")).toBeTruthy();
    await fireEvent.press(screen.getByText("Débito"));
    await act(async () => {
      fireEvent.press(screen.getByText("Cobrar $ 17.000"));
    });

    expect(fuente.llamadas).toContain(`registrarVenta:cli-1:debito:${JSON.stringify([{ producto_id: "p1", cantidad: 2 }])}`);
    expect(Number(fuente.productosGuardados.find((p) => p.id === "p1")?.stock)).toBe(3);
    expect(screen.getByText("Venta registrada")).toBeTruthy();
    expect(screen.getByText(/Comprobante interno N° 000001/)).toBeTruthy();
  });

  it("no deja cobrar más de lo que hay ni vender lo que no tiene stock", async () => {
    await entrar(LAURA);
    await fireEvent.changeText(screen.getByPlaceholderText("Buscar producto por nombre o código..."), "779");
    await fireEvent.press(screen.getByLabelText("Agregar Pipeta antipulgas"));
    for (let i = 0; i < 5; i++) await fireEvent.press(screen.getByLabelText("Uno más"));
    expect(screen.getByText("No alcanza el stock de Pipeta antipulgas: quedan 5")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cobrar $ 51.000" }).props.accessibilityState.disabled).toBe(true);

    await fireEvent.changeText(screen.getByPlaceholderText("Buscar producto por nombre o código..."), "alimento");
    expect(screen.getByText("Sin stock")).toBeTruthy();
    expect(screen.getByLabelText("Agregar Alimento balanceado").props.accessibilityState.disabled).toBe(true);
  });

  it("la recepción sin permiso del titular no carga productos ni ajusta; con permiso, sí", async () => {
    await entrar(LAURA);
    await fireEvent.press(screen.getByRole("tab", { name: "Stock" }));
    expect(screen.queryByText("Nuevo")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Pipeta antipulgas, 5"));
    expect(screen.getByText("Llegó mercadería")).toBeTruthy();
    expect(screen.queryByText("Ajustar stock")).toBeNull();

    // El titular le da el permiso
    fuente.miembros.find((m) => m.cuenta_id === LAURA.id)!.gestiona_comercio = true;
    await ClinicasRepo.cargar();
    await act(async () => {});
    expect(ComercioRepo.puedeGestionar(ComercioRepo.clinica)).toBe(true);
  });

  it("un veterinario del equipo vende y ve sus ventas, pero no el stock", async () => {
    await entrar(PAZ);
    expect(screen.queryByRole("tab", { name: "Stock" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Mis ventas" })).toBeTruthy();
    expect(ComercioRepo.puedeVerStock(ComercioRepo.clinica)).toBe(false);
  });

  it("el titular anula una venta con motivo y el stock vuelve", async () => {
    await ingresarComo(VERA);
    await ClinicasRepo.cargar();
    await ComercioRepo.cargarProductos();
    await ComercioRepo.vender([{ tipo: "producto", producto: ComercioRepo.productos.find((p) => p.id === "p1")!, cantidad: 2 }], "efectivo", "", "");
    expect(Number(fuente.productosGuardados.find((p) => p.id === "p1")?.stock)).toBe(3);

    await render(<ComercioPantalla />);
    await act(async () => {});
    await fireEvent.press(screen.getByRole("tab", { name: "Ventas" }));
    await act(async () => {});
    expect(screen.getAllByText("$ 17.000")).toHaveLength(2);
    await fireEvent.press(screen.getByLabelText("Venta N° 1, $ 17.000"));
    await fireEvent.press(screen.getByText("Anular venta"));
    await fireEvent.press(screen.getByText("Se cobró mal"));
    await act(async () => {
      fireEvent.press(screen.getAllByText("Anular").at(-1)!);
    });
    await act(async () => {});
    expect(fuente.llamadas).toContain("anularVenta:venta-1:Se cobró mal");
    expect(Number(fuente.productosGuardados.find((p) => p.id === "p1")?.stock)).toBe(5);
  });

  it("solo el titular da el permiso de precios, y solo a la recepción", async () => {
    await ingresarComo(VERA);
    const laura = fuente.miembros.find((m) => m.cuenta_id === LAURA.id)!;
    await ClinicasRepo.cambiarPermisoComercio(laura.id, true);
    expect(laura.gestiona_comercio).toBe(true);
    const paz = fuente.miembros.find((m) => m.cuenta_id === PAZ.id)!;
    await expect(ClinicasRepo.cambiarPermisoComercio(paz.id, true)).rejects.toThrow("Este permiso es para la recepción");
  });
});
