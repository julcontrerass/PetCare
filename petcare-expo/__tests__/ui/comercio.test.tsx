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
  stock: 5, stockMinimo: 2, vencimiento: null, activo: true, fotoPath: null, vendidos30d: 0, ...o,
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
      { id: "p1", clinica_id: "cli-1", nombre: "Pipeta antipulgas", categoria: "Antiparasitario", codigo: "7790001", unidad: "unidad", precio: 8500, costo: 5000, stock: 5, stock_minimo: 2, vencimiento: null, activo: true },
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
  const irA = async (pestana: RegExp | string) => fireEvent.press(screen.getByRole("tab", { name: pestana }));

  it("la recepción vende tocando los productos: el precio lo pone la base, baja el stock y sale el comprobante", async () => {
    await entrar(LAURA);
    // Arranca en el panel; el costo no lo ve quien no tiene permiso de precios
    expect(screen.getByText("Vendido hoy")).toBeTruthy();
    expect(ComercioRepo.productos.find((p) => p.id === "p1")?.costo).toBeNull();

    await irA("Vender");
    await fireEvent.press(screen.getByLabelText("Agregar Pipeta antipulgas"));
    await fireEvent.press(screen.getByLabelText("Agregar Pipeta antipulgas"));
    await fireEvent.press(screen.getByLabelText("Ver la venta: $ 17.000"));
    await fireEvent.press(screen.getByLabelText("Débito"));
    await act(async () => {
      fireEvent.press(screen.getByText("Cobrar $ 17.000"));
    });

    expect(fuente.llamadas).toContain(`registrarVenta:cli-1:debito:${JSON.stringify([{ producto_id: "p1", cantidad: 2 }])}`);
    expect(Number(fuente.productosGuardados.find((p) => p.id === "p1")?.stock)).toBe(3);
    expect(screen.getByText("Venta registrada")).toBeTruthy();
    expect(screen.getByText("Comprobante interno N° 000001")).toBeTruthy();
  });

  it("la recepción cobra los turnos con el precio del lugar, o escribiéndolo si está a consultar", async () => {
    const hoy = LocalDate.now().toString();
    fuente.porCobrar = [
      { turno_id: "t1", fecha: hoy, hora: "10:00:00", estado: "completado", mascota: "Toby", dueno: "Lucía", veterinario: "Dr. Vera", servicio: "Chequeo médico integral", lugar: "Panda", precio: 12000 },
      { turno_id: "t2", fecha: hoy, hora: "11:00:00", estado: "pendiente", mascota: "Mia", dueno: "Ana", veterinario: "Dra. Paz", servicio: "Vacuna", lugar: "Panda", precio: null },
    ];
    await entrar(LAURA);
    await irA("Turnos (2)");
    expect(screen.getByText("$ 12.000")).toBeTruthy();
    expect(screen.getByText("Precio a consultar")).toBeTruthy();

    // Con el precio del lugar
    await fireEvent.press(screen.getByLabelText("Cobrar Chequeo médico integral de Toby"));
    await fireEvent.press(screen.getByLabelText("Transferencia"));
    await act(async () => { fireEvent.press(screen.getByText("Cobrar $ 12.000")); });
    expect(fuente.llamadas).toContain("cobrarTurno:t1:transferencia:del lugar");
    expect(screen.getByText("Turno cobrado")).toBeTruthy();
    await fireEvent.press(screen.getByText("Listo"));
    await act(async () => {});
    expect(screen.queryByLabelText("Cobrar Chequeo médico integral de Toby")).toBeNull();

    // A consultar: se escribe el precio
    await fireEvent.press(screen.getByLabelText("Cobrar Vacuna de Mia"));
    await fireEvent.changeText(screen.getByPlaceholderText("0"), "9500");
    await act(async () => { fireEvent.press(screen.getByText("Cobrar $ 9.500")); });
    expect(fuente.llamadas).toContain("cobrarTurno:t2:efectivo:9500");
  });

  it("en efectivo calcula el vuelto, y no deja cobrar más de lo que hay", async () => {
    await entrar(LAURA);
    await irA("Vender");
    for (let i = 0; i < 6; i++) await fireEvent.press(screen.getByLabelText("Agregar Pipeta antipulgas"));
    await fireEvent.press(screen.getByLabelText("Ver la venta: $ 51.000"));
    expect(screen.getByText("No alcanza el stock de Pipeta antipulgas: quedan 5")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cobrar $ 51.000" }).props.accessibilityState.disabled).toBe(true);

    await fireEvent.press(screen.getByLabelText("Uno menos de Pipeta antipulgas"));
    await fireEvent.changeText(screen.getByPlaceholderText("Ej: 20000"), "50000");
    expect(screen.getByText("$ 7.500")).toBeTruthy();
    // Lo que no tiene stock no se puede tocar
    expect(screen.getByLabelText("Agregar Alimento balanceado").props.accessibilityState.disabled).toBe(true);
  });

  it("el lector de códigos suma el producto; un código desconocido ofrece cargarlo a quien puede", async () => {
    await entrar(VERA);
    await irA("Vender");
    const buscador = screen.getByPlaceholderText("Buscar o escanear el código…");
    await fireEvent.changeText(buscador, "7790001");
    await fireEvent(buscador, "submitEditing");
    expect(screen.getByLabelText("Ver la venta: $ 8.500")).toBeTruthy();

    await fireEvent.changeText(buscador, "1234567890");
    await fireEvent(buscador, "submitEditing");
    expect(Avisos.estado.carteles[0].titulo).toBe("Código sin producto");
    await act(async () => {
      Avisos.cerrarCartel(Avisos.estado.carteles[0].id, true);
    });
    // Pasa a Stock con el formulario de producto nuevo y el código cargado
    expect(screen.getByText("Nuevo producto")).toBeTruthy();
    expect(screen.getByDisplayValue("1234567890")).toBeTruthy();
  });

  it("el panel muestra lo vendido hoy, lo más vendido y lo que hay que revisar", async () => {
    await ingresarComo(VERA);
    await ClinicasRepo.cargar();
    await ComercioRepo.cargarProductos();
    await ComercioRepo.vender([{ tipo: "producto", producto: ComercioRepo.productos.find((p) => p.id === "p1")!, cantidad: 2 }], "efectivo", "", "");
    await render(<ComercioPantalla />);
    await act(async () => {});
    expect(screen.getAllByText("$ 17.000").length).toBeGreaterThan(0);
    expect(screen.getByText(/1 venta · ticket promedio \$ 17\.000/)).toBeTruthy();
    expect(screen.getByText("Lo más vendido (30 días)")).toBeTruthy();
    expect(screen.getByLabelText("Revisar Alimento balanceado")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Revisar Alimento balanceado"));
    expect(screen.getByText("Vendidos (30 días)")).toBeTruthy();
  });

  it("la recepción sin permiso suma stock pero no resta; con permiso, sí", async () => {
    await entrar(LAURA);
    await irA(/^Stock/);
    expect(screen.getByLabelText("Sumar stock de Pipeta antipulgas")).toBeTruthy();
    expect(screen.queryByLabelText("Restar stock de Pipeta antipulgas")).toBeNull();
    expect(screen.queryByText("Nuevo")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Sumar stock de Pipeta antipulgas"));
    await fireEvent.press(screen.getByLabelText("Más"));
    await act(async () => {
      fireEvent.press(screen.getAllByText("Sumar stock").at(-1)!);
    });
    expect(fuente.llamadas).toContain("registrarIngreso:p1:2");
    expect(Number(fuente.productosGuardados.find((p) => p.id === "p1")?.stock)).toBe(7);

    // El titular le da el permiso
    fuente.miembros.find((m) => m.cuenta_id === LAURA.id)!.gestiona_comercio = true;
    await ClinicasRepo.cargar();
    expect(ComercioRepo.puedeGestionar(ComercioRepo.clinica)).toBe(true);
  });

  it("con permiso se resta stock con motivo", async () => {
    await entrar(VERA);
    await irA(/^Stock/);
    await fireEvent.press(screen.getByLabelText("Restar stock de Pipeta antipulgas"));
    await fireEvent.press(screen.getByText("Rotura"));
    expect(screen.getByText("Va a quedar: 4")).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getAllByText("Restar stock").at(-1)!);
    });
    expect(fuente.llamadas).toContain("registrarSalida:p1:1:Rotura");
    expect(Number(fuente.productosGuardados.find((p) => p.id === "p1")?.stock)).toBe(4);
  });

  it("un veterinario del equipo vende y ve sus ventas, pero no el stock ni el panel", async () => {
    await entrar(PAZ);
    expect(screen.queryByRole("tab", { name: /^Stock/ })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Resumen" })).toBeNull();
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
    await irA("Ventas");
    await act(async () => {});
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
