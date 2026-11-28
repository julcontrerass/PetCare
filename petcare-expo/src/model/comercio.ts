/*
 * Stock y ventas de la veterinaria: productos, alertas (poco stock, vencimientos), el carrito de una venta y el
 * comprobante interno. Los precios y el stock los decide la base; acá solo se muestran y se arma lo que se manda.
 */
import { LocalDate } from "../util/tiempo";

export type CategoriaProducto = "Alimento" | "Medicamento" | "Vacuna" | "Antiparasitario" | "Accesorio" | "Higiene" | "Otro";
export const CATEGORIAS_PRODUCTO: CategoriaProducto[] = ["Alimento", "Medicamento", "Vacuna", "Antiparasitario", "Accesorio", "Higiene", "Otro"];

export type UnidadProducto = "unidad" | "kg" | "litro";
export const UNIDADES: { valor: UnidadProducto; texto: string }[] = [
  { valor: "unidad", texto: "Por unidad" }, { valor: "kg", texto: "Por kilo" }, { valor: "litro", texto: "Por litro" },
];

export type MedioPago = "efectivo" | "debito" | "credito" | "transferencia" | "mercadopago" | "otro";
export const MEDIOS_PAGO: { valor: MedioPago; texto: string }[] = [
  { valor: "efectivo", texto: "Efectivo" }, { valor: "debito", texto: "Débito" }, { valor: "credito", texto: "Crédito" },
  { valor: "transferencia", texto: "Transferencia" }, { valor: "mercadopago", texto: "Mercado Pago" }, { valor: "otro", texto: "Otro" },
];
export const textoMedioPago = (m: string): string => MEDIOS_PAGO.find((x) => x.valor === m)?.texto ?? m;

/** Días antes del vencimiento desde los que un producto se avisa como "por vencer". */
export const DIAS_AVISO_VENCIMIENTO = 30;

export interface Producto {
  id: string;
  nombre: string;
  categoria: CategoriaProducto;
  codigo: string | null;
  unidad: UnidadProducto;
  precio: number;
  /** Solo lo ve quien puede cambiar precios; si no, null. */
  costo: number | null;
  stock: number;
  stockMinimo: number;
  vencimiento: LocalDate | null;
  activo: boolean;
  /** Ruta de la foto en el bucket `fotos`. */
  fotoPath: string | null;
  /** Lo vendido en los últimos 30 días. */
  vendidos30d: number;
}

/** "$ 12.345" o "$ 12.345,50" (pesos argentinos, sin depender de Intl). */
export function pesos(monto: number): string {
  const negativo = monto < 0;
  const centavos = Math.round(Math.abs(monto) * 100);
  const enteros = Math.floor(centavos / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const resto = centavos % 100;
  return `${negativo ? "-" : ""}$ ${enteros}${resto === 0 ? "" : `,${String(resto).padStart(2, "0")}`}`;
}

/** "3", "1,5 kg", "2 litros". */
export function cantidadTexto(cantidad: number, unidad: UnidadProducto): string {
  const numero = Number.isInteger(cantidad) ? String(cantidad) : cantidad.toFixed(3).replace(/0+$/, "").replace(".", ",");
  if (unidad === "kg") return `${numero} kg`;
  if (unidad === "litro") return `${numero} ${cantidad === 1 ? "litro" : "litros"}`;
  return numero;
}

/** Lee lo que escribe la persona ("1,5", "2", "1.250,50") como número; null si no es válido. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.trim().replace(/\s|\$/g, "");
  if (limpio === "") return null;
  // Con coma decimal: los puntos son de miles
  const normal = limpio.includes(",") ? limpio.replace(/\./g, "").replace(",", ".") : limpio;
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

export function cantidadValida(unidad: UnidadProducto, cantidad: number | null): cantidad is number {
  return cantidad != null && cantidad > 0 && (unidad !== "unidad" || Number.isInteger(cantidad));
}

export type AlertaProducto = "sin_stock" | "poco_stock" | "vencido" | "por_vencer";

/** Lo que hay que mirar de un producto activo (sin stock, poco stock, vencido o por vencer). */
export function alertas(p: Producto, hoy: LocalDate = LocalDate.now()): AlertaProducto[] {
  if (!p.activo) return [];
  const lista: AlertaProducto[] = [];
  if (p.stock <= 0) lista.push("sin_stock");
  else if (p.stockMinimo > 0 && p.stock <= p.stockMinimo) lista.push("poco_stock");
  if (p.vencimiento && p.stock > 0) {
    if (p.vencimiento.isBefore(hoy)) lista.push("vencido");
    else if (p.vencimiento.isBefore(hoy.plusDays(DIAS_AVISO_VENCIMIENTO + 1))) lista.push("por_vencer");
  }
  return lista;
}

export const TEXTO_ALERTA: Record<AlertaProducto, string> = {
  sin_stock: "Sin stock", poco_stock: "Poco stock", vencido: "Vencido", por_vencer: "Por vencer",
};

/** Margen sobre el costo ("+35 %"), si se sabe el costo. */
export function margen(p: Pick<Producto, "precio" | "costo">): string | null {
  if (p.costo == null || p.costo <= 0) return null;
  return `${Math.round(((p.precio - p.costo) / p.costo) * 100)} %`;
}

// ---------- Carrito ----------

export type RenglonVenta =
  | { tipo: "producto"; producto: Producto; cantidad: number }
  | { tipo: "concepto"; clave: string; descripcion: string; precio: number; cantidad: number };

export function subtotal(r: RenglonVenta): number {
  const precio = r.tipo === "producto" ? r.producto.precio : r.precio;
  return Math.round(precio * r.cantidad * 100) / 100;
}

export function totalVenta(renglones: readonly RenglonVenta[]): number {
  return Math.round(renglones.reduce((s, r) => s + subtotal(r), 0) * 100) / 100;
}

/** Lo que espera registrar_venta: los productos sin precio (lo pone la base) y los conceptos con el suyo. */
export function itemsParaLaBase(renglones: readonly RenglonVenta[]): ({ producto_id: string; cantidad: number } | { descripcion: string; precio: number; cantidad: number })[] {
  return renglones.map((r) =>
    r.tipo === "producto"
      ? { producto_id: r.producto.id, cantidad: r.cantidad }
      : { descripcion: r.descripcion, precio: r.precio, cantidad: r.cantidad },
  );
}

/** Si en el carrito hay más de lo que queda de algún producto, el primero (para avisar antes de cobrar). */
export function faltaStock(renglones: readonly RenglonVenta[]): { producto: Producto; pedido: number } | null {
  const porProducto = new Map<string, { producto: Producto; pedido: number }>();
  for (const r of renglones) {
    if (r.tipo !== "producto") continue;
    const actual = porProducto.get(r.producto.id) ?? { producto: r.producto, pedido: 0 };
    actual.pedido += r.cantidad;
    porProducto.set(r.producto.id, actual);
  }
  return [...porProducto.values()].find((x) => x.pedido > x.producto.stock) ?? null;
}

// ---------- Comprobante ----------

export interface ItemVendido {
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

/** Comprobante interno en texto (para compartir o imprimir). No es una factura. */
export function textoComprobante(o: {
  veterinaria: string; numero: number; fecha: string; vendedor: string | null; cliente: string | null;
  medioPago: string; items: readonly ItemVendido[]; total: number; anulada?: boolean;
}): string {
  const lineas = [
    o.veterinaria,
    `Comprobante interno N° ${String(o.numero).padStart(6, "0")}${o.anulada ? " (ANULADO)" : ""}`,
    o.fecha,
    o.cliente ? `Cliente: ${o.cliente}` : null,
    "",
    ...o.items.map((i) => `${i.cantidad} x ${i.descripcion} (${pesos(i.precio_unitario)})  ${pesos(i.subtotal)}`),
    "",
    `TOTAL: ${pesos(o.total)}`,
    `Pago: ${textoMedioPago(o.medioPago)}`,
    o.vendedor ? `Atendió: ${o.vendedor}` : null,
    "",
    "Documento no válido como factura.",
  ];
  return lineas.filter((l): l is string => l !== null).join("\n");
}
