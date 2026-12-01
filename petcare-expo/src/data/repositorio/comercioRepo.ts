/*
 * Stock y ventas de las veterinarias de la cuenta. Los permisos repiten los de la base (private.permiso_en) para
 * mostrar solo lo que cada uno puede hacer; igual la base es la que decide:
 *  - vender: titular, administración, recepción y veterinarios;
 *  - ver el stock y cargar mercadería: titular, administración y recepción;
 *  - cambiar precios, ajustar stock y anular ventas: titular y administración, o la recepción con permiso del titular.
 */
import { alertas, type CategoriaProducto, type Producto, type RenglonVenta, type UnidadProducto, itemsParaLaBase } from "../../model/comercio";
import { LocalDate } from "../../util/tiempo";
import type { ClinicaDto, MovimientoStockDto, ProductoDto, ResumenComercioDto, VentaDto, VentaRegistradaDto } from "../remoto/dtos";
import { CuentaActual } from "../cuentaActual";
import { borrarArchivoLocal, Imagenes } from "../imagenes";
import { Servicios } from "../servicios";
import { ClinicasRepo } from "./clinicasRepo";

const num = (v: number | string | null | undefined): number => (v == null ? 0 : typeof v === "number" ? v : Number(v));

export function productoDeDto(d: ProductoDto): Producto {
  return {
    id: d.id, nombre: d.nombre, categoria: d.categoria as CategoriaProducto, codigo: d.codigo ?? null,
    unidad: d.unidad as UnidadProducto, precio: num(d.precio), costo: d.costo == null ? null : num(d.costo),
    stock: num(d.stock), stockMinimo: num(d.stock_minimo), vencimiento: d.vencimiento ? LocalDate.parse(d.vencimiento.slice(0, 10)) : null,
    activo: d.activo, fotoPath: d.foto_path ?? null, vendidos30d: num(d.vendidos_30d),
  };
}

export interface ResumenComercio {
  hoy: { total: number; cantidad: number };
  ayer: { total: number; cantidad: number };
  mes: { total: number; cantidad: number };
  semana: { fecha: LocalDate; total: number; cantidad: number }[];
  porMedio: [string, number][];
  masVendidos: { nombre: string; cantidad: number; total: number }[];
  stock: { productos: number; valorVenta: number; valorCosto: number | null };
}

export function resumenDeDto(d: ResumenComercioDto): ResumenComercio {
  const par = (x: { total: number | string; cantidad: number }) => ({ total: num(x.total), cantidad: Number(x.cantidad) });
  return {
    hoy: par(d.hoy), ayer: par(d.ayer), mes: par(d.mes),
    semana: (d.semana ?? []).map((s) => ({ fecha: LocalDate.parse(s.fecha.slice(0, 10)), total: num(s.total), cantidad: Number(s.cantidad) })),
    porMedio: Object.entries(d.por_medio ?? {}).map(([m, t]): [string, number] => [m, num(t)]).sort((a, b) => b[1] - a[1]),
    masVendidos: (d.mas_vendidos ?? []).map((m) => ({ nombre: m.nombre, cantidad: num(m.cantidad), total: num(m.total) })),
    stock: { productos: Number(d.stock?.productos ?? 0), valorVenta: num(d.stock?.valor_venta), valorCosto: d.stock?.valor_costo == null ? null : num(d.stock.valor_costo) },
  };
}

export interface Venta {
  id: string;
  numero: number;
  fecha: Date;
  vendedor: string | null;
  esMia: boolean;
  cliente: string | null;
  medioPago: string;
  total: number;
  nota: string | null;
  anulada: boolean;
  motivoAnulacion: string | null;
  items: { descripcion: string; cantidad: number; precio_unitario: number; subtotal: number }[];
}

export function ventaDeDto(d: VentaDto): Venta {
  return {
    id: d.id, numero: d.numero, fecha: new Date(d.created_at), vendedor: d.vendedor ?? null, esMia: d.es_mia,
    cliente: d.cliente ?? null, medioPago: d.medio_pago, total: num(d.total), nota: d.nota ?? null, anulada: d.estado === "anulada",
    motivoAnulacion: d.motivo_anulacion ?? null,
    items: d.items.map((i) => ({ descripcion: i.descripcion, cantidad: num(i.cantidad), precio_unitario: num(i.precio_unitario), subtotal: num(i.subtotal) })),
  };
}

export interface Movimiento {
  id: string;
  tipo: MovimientoStockDto["tipo"];
  cantidad: number;
  stockResultante: number;
  motivo: string | null;
  ventaNumero: number | null;
  quien: string | null;
  fecha: Date;
}

const aprobada = (c: ClinicaDto) => c.estado === "activo" && (c.revision ?? "aprobada") === "aprobada";
const tiene = (c: ClinicaDto, roles: string[]) => c.roles.some((r) => roles.includes(r));

/** Un turno de la veterinaria que falta cobrar. */
export interface TurnoPorCobrar {
  id: string;
  fecha: LocalDate;
  hora: string;
  estado: string;
  mascota: string;
  dueno: string | null;
  veterinario: string | null;
  servicio: string;
  lugar: string | null;
  /** Precio del lugar para ese servicio; null si está "a consultar". */
  precio: number | null;
}

class ComercioRepoImpl {
  private _productos: Producto[] = [];
  private _clinicaId: string | null = null;

  /** Las veterinarias (aprobadas) donde la cuenta puede vender. */
  get veterinarias(): ClinicaDto[] {
    return ClinicasRepo.activas.filter((c) => aprobada(c) && this.puedeVender(c));
  }

  puedeVender(c: ClinicaDto | null): boolean {
    return !!c && aprobada(c) && tiene(c, ["titular", "administrador", "recepcion", "veterinario"]);
  }

  puedeVerStock(c: ClinicaDto | null): boolean {
    return !!c && aprobada(c) && tiene(c, ["titular", "administrador", "recepcion"]);
  }

  puedeGestionar(c: ClinicaDto | null): boolean {
    return !!c && aprobada(c) && (tiene(c, ["titular", "administrador"]) || (c.roles.includes("recepcion") && !!c.gestiona_comercio));
  }

  /** La veterinaria elegida (o la primera donde puede vender). */
  get clinica(): ClinicaDto | null {
    return this.veterinarias.find((c) => c.id === this._clinicaId) ?? this.veterinarias[0] ?? null;
  }

  elegir(clinicaId: string): void {
    if (clinicaId === this._clinicaId) return;
    this._clinicaId = clinicaId;
    this._productos = [];
  }

  get productos(): Producto[] {
    return this._productos;
  }

  /** Productos activos con algo para mirar (sin stock, poco stock, vencidos o por vencer). */
  get conAlertas(): Producto[] {
    return this._productos.filter((p) => alertas(p).length > 0);
  }

  async cargarProductos(): Promise<void> {
    const c = this.clinica;
    if (!c) {
      this._productos = [];
      return;
    }
    const lista = (await Servicios.fuente.productos(c.id)).map(productoDeDto);
    // Si mientras tanto se eligió otra veterinaria, no se pisa
    if (this.clinica?.id === c.id) this._productos = lista;
    Servicios.avisarCambio();
  }

  async guardarProducto(p: {
    id: string | null; nombre: string; categoria: CategoriaProducto; codigo: string | null; unidad: UnidadProducto; precio: number;
    costo: number | null; stockMinimo: number; vencimiento: LocalDate | null; activo: boolean; stockInicial: number;
  }): Promise<void> {
    const c = this.exigir();
    await Servicios.fuente.guardarProducto(c.id, {
      id: p.id, nombre: p.nombre.trim(), categoria: p.categoria, codigo: p.codigo?.trim() || null, unidad: p.unidad, precio: p.precio,
      costo: p.costo, stock_minimo: p.stockMinimo, vencimiento: p.vencimiento?.toString() ?? null, activo: p.activo,
      stock_inicial: p.stockInicial,
    });
    await this.cargarProductos();
  }

  async registrarIngreso(p: Producto, cantidad: number, motivo: string, vencimiento: LocalDate | null): Promise<void> {
    await Servicios.fuente.registrarIngreso(p.id, cantidad, motivo.trim(), vencimiento?.toString() ?? null);
    await this.cargarProductos();
  }

  async ajustarStock(p: Producto, stockNuevo: number, motivo: string): Promise<void> {
    await Servicios.fuente.ajustarStock(p.id, stockNuevo, motivo.trim());
    await this.cargarProductos();
  }

  /** Baja de stock con motivo (rotura, vencido, uso interno...). */
  async registrarSalida(p: Producto, cantidad: number, motivo: string): Promise<void> {
    await Servicios.fuente.registrarSalida(p.id, cantidad, motivo.trim());
    await this.cargarProductos();
  }

  /** Achica la foto elegida, la sube a la carpeta de la cuenta y se la pone al producto (null la saca). */
  async cambiarFoto(p: Producto, uri: string | null): Promise<void> {
    const yo = CuentaActual.usuarioId;
    if (!yo) throw new Error("No hay una sesión iniciada");
    let ruta: string | null = null;
    if (uri) {
      const preparada = await Imagenes.prepararFoto(uri);
      ruta = await Imagenes.subirFoto(preparada, yo);
      borrarArchivoLocal(preparada);
    }
    await Servicios.fuente.cambiarFotoProducto(p.id, ruta);
    if (p.fotoPath && p.fotoPath.startsWith(`${yo}/`)) await Imagenes.borrarFoto(p.fotoPath);
    await this.cargarProductos();
  }

  /** El panel: ventas de hoy, la semana y el mes, lo más vendido y el valor del stock. */
  async resumen(): Promise<ResumenComercio> {
    return resumenDeDto(await Servicios.fuente.resumenComercio(this.exigir().id));
  }

  /** El producto con ese código (lector de códigos de barras o escrito a mano), si hay uno activo. */
  porCodigo(codigo: string): Producto | null {
    const buscado = codigo.trim().toLowerCase();
    if (!buscado) return null;
    return this._productos.find((p) => p.activo && (p.codigo ?? "").trim().toLowerCase() === buscado) ?? null;
  }

  async movimientos(p: Producto): Promise<Movimiento[]> {
    return (await Servicios.fuente.movimientos(p.id)).map((m) => ({
      id: m.id, tipo: m.tipo, cantidad: num(m.cantidad), stockResultante: num(m.stock_resultante), motivo: m.motivo ?? null,
      ventaNumero: m.venta_numero ?? null, quien: m.quien ?? null, fecha: new Date(m.created_at),
    }));
  }

  async vender(renglones: readonly RenglonVenta[], medioPago: string, cliente: string, nota: string): Promise<VentaRegistradaDto> {
    const c = this.exigir();
    const venta = await Servicios.fuente.registrarVenta(c.id, itemsParaLaBase(renglones), medioPago, cliente.trim() || null, nota.trim() || null);
    await this.cargarProductos().catch(() => {});
    return venta;
  }

  /** Los turnos de los lugares de la veterinaria elegida que faltan cobrar. */
  async turnosPorCobrar(): Promise<TurnoPorCobrar[]> {
    const c = this.exigir();
    return (await Servicios.fuente.turnosPorCobrar(c.id)).map((t) => ({
      id: t.turno_id, fecha: LocalDate.parse(t.fecha.slice(0, 10)), hora: t.hora.slice(0, 5), estado: t.estado, mascota: t.mascota,
      dueno: t.dueno, veterinario: t.veterinario, servicio: t.servicio, lugar: t.lugar,
      precio: t.precio == null ? null : Number(t.precio),
    }));
  }

  /** Cobra el turno (una venta con su comprobante); [precio] si el lugar no lo tiene o se cobra otro. */
  async cobrarTurno(t: TurnoPorCobrar, medioPago: string, precio: number | null): Promise<VentaRegistradaDto> {
    return Servicios.fuente.cobrarTurno(t.id, medioPago, precio);
  }

  async ventas(desde: LocalDate, hasta: LocalDate): Promise<Venta[]> {
    const c = this.exigir();
    return (await Servicios.fuente.ventas(c.id, desde.toString(), hasta.toString())).map(ventaDeDto);
  }

  async anular(v: Venta, motivo: string): Promise<void> {
    await Servicios.fuente.anularVenta(v.id, motivo.trim());
    await this.cargarProductos().catch(() => {});
  }

  limpiar(): void {
    this._productos = [];
    this._clinicaId = null;
  }

  private exigir(): ClinicaDto {
    const c = this.clinica;
    if (!c) throw new Error("No estás en ninguna veterinaria donde se pueda vender");
    return c;
  }
}

export const ComercioRepo = new ComercioRepoImpl();
