/*
 * Venta en el mostrador, como una caja: los productos a la vista con foto, precio y stock (primero lo que más se
 * vende), filtro por categoría y un buscador que también acepta el lector de códigos de barras (USB: escribe el
 * código y Enter) o la cámara. Tocar un producto lo suma a la venta. En pantallas anchas la venta queda a la derecha;
 * en el teléfono, una barra abajo con el total la abre. Se cobra eligiendo el medio de pago (en efectivo calcula el
 * vuelto) y queda el comprobante interno. El precio de los productos lo pone la base.
 */
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ComercioRepo } from "../../data/repositorio/comercioRepo";
import {
  cantidadTexto, cantidadValida, CATEGORIAS_PRODUCTO, faltaStock, leerNumero, MEDIOS_PAGO, pesos, subtotal, textoComprobante,
  totalVenta, type CategoriaProducto, type ItemVendido, type MedioPago, type Producto, type RenglonVenta,
} from "../../model/comercio";
import { Errores } from "../../util/errores";
import { ChipRegistro, GrupoChips } from "../auth/ChipRegistro";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { coincide } from "../common/Buscador";
import { Campo } from "../common/Campo";
import { Contacto } from "../common/Contacto";
import { HojaInferior } from "../common/HojaInferior";
import { Icono } from "../common/Icono";
import { useMargenes } from "../common/Margenes";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores, sombra } from "../common/tema";
import { cursorTocable, useEscritorio } from "../common/Web";
import { Comprobante, EscanerCodigo, FotoProducto, PildoraStock } from "./PiezasComercio";

interface VentaHecha {
  numero: number;
  total: number;
  fecha: string;
  cliente: string | null;
  medio: MedioPago;
  items: ItemVendido[];
}

function TarjetaProducto({ p, enVenta, ancho, alTocar }: { p: Producto; enVenta: number; ancho: string; alTocar: () => void }) {
  const sin = p.stock <= 0;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`Agregar ${p.nombre}`} accessibilityState={{ disabled: sin }} disabled={sin} onPress={alTocar}
      style={({ pressed }) => [estilos.tarjeta, { width: ancho as `${number}%` }, sin ? { opacity: 0.55 } : null, pressed ? { transform: [{ scale: 0.98 }] } : null, cursorTocable]}
    >
      <FotoProducto p={p} tamano="lleno" radio={14} />
      {enVenta > 0 ? (
        <View style={estilos.contador}><Texto variante="etiqueta" tamano={13} color={Colores.white}>{cantidadTexto(enVenta, p.unidad)}</Texto></View>
      ) : null}
      <Texto tamano={14} negrita numberOfLines={2} style={{ marginTop: 8, minHeight: 36 }}>{p.nombre}</Texto>
      <View style={estilos.pie}>
        <Texto tamano={15.5} negrita color={Colores.primaryTeal}>{pesos(p.precio)}</Texto>
        <PildoraStock p={p} compacta />
      </View>
    </Pressable>
  );
}

function Renglon({ r, alCambiar, alQuitar }: { r: RenglonVenta; alCambiar: (n: number) => void; alQuitar: () => void }) {
  const paso = r.tipo === "producto" && r.producto.unidad !== "unidad" ? 0.5 : 1;
  const nombre = r.tipo === "producto" ? r.producto.nombre : r.descripcion;
  return (
    <View style={estilos.renglon}>
      {r.tipo === "producto" ? <FotoProducto p={r.producto} tamano={44} radio={10} /> : (
        <View style={estilos.iconoConcepto}><Icono nombre="medico" tamano={20} color={Colores.accentPurple} /></View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto tamano={14} negrita numberOfLines={2}>{nombre}</Texto>
        <Texto variante="chico" tamano={12}>{`${pesos(r.tipo === "producto" ? r.producto.precio : r.precio)} c/u`}</Texto>
        <View style={estilos.paso}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Uno menos de ${nombre}`} onPress={() => (r.cantidad - paso <= 0 ? alQuitar() : alCambiar(r.cantidad - paso))} style={[estilos.botonPaso, cursorTocable]}>
            <Icono nombre={r.cantidad - paso <= 0 ? "borrar" : "menos"} tamano={16} color={r.cantidad - paso <= 0 ? Colores.dangerRed : Colores.primaryTeal} />
          </Pressable>
          <Texto tamano={14.5} negrita style={{ minWidth: 40, textAlign: "center" }}>{r.tipo === "producto" ? cantidadTexto(r.cantidad, r.producto.unidad) : String(r.cantidad)}</Texto>
          <Pressable accessibilityRole="button" accessibilityLabel={`Uno más de ${nombre}`} onPress={() => alCambiar(r.cantidad + paso)} style={[estilos.botonPaso, cursorTocable]}>
            <Icono nombre="mas" tamano={16} color={Colores.primaryTeal} />
          </Pressable>
        </View>
      </View>
      <Texto tamano={14.5} negrita>{pesos(subtotal(r))}</Texto>
    </View>
  );
}

function HojaConcepto({ alAgregar, alCerrar }: { alAgregar: (descripcion: string, precio: number) => void; alCerrar: () => void }) {
  const [descripcion, setDescripcion] = useState("");
  const [precio, setPrecio] = useState("");
  const valor = leerNumero(precio);
  const listo = descripcion.trim().length >= 2 && valor != null;
  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">Otro concepto</Texto>
      <Texto variante="subtitulo" tamano={13}>Algo que se cobra y no está en el stock: una consulta, una aplicación, un baño.</Texto>
      <GrupoChips espacioVertical={4}>
        {["Consulta", "Aplicación", "Baño", "Corte de uñas"].map((s) => <ChipRegistro key={s} texto={s} marcado={descripcion === s} alCambiar={() => setDescripcion(s)} />)}
      </GrupoChips>
      <Campo estilo={{ marginTop: 10 }} etiqueta="Qué se cobra" placeholder="Ej: Consulta" value={descripcion} onChangeText={setDescripcion} maxLength={120} />
      <Campo estilo={{ marginTop: 10 }} etiqueta="Precio" placeholder="Ej: 15000" value={precio} onChangeText={setPrecio} keyboardType="decimal-pad" />
      <Boton titulo="Agregar a la venta" alto={50} estilo={{ marginTop: 16 }} deshabilitado={!listo} onPress={() => { if (listo) alAgregar(descripcion.trim(), valor); }} />
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 4 }} onPress={alCerrar} />
    </HojaInferior>
  );
}

/** La venta en curso: renglones, cliente, medio de pago (con vuelto en efectivo), total y "Cobrar". */
function PanelVenta({ carrito, setCarrito, alConcepto, alVendida }: {
  carrito: RenglonVenta[]; setCarrito: (f: (c: RenglonVenta[]) => RenglonVenta[]) => void; alConcepto: () => void; alVendida: (v: VentaHecha) => void;
}) {
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [cliente, setCliente] = useState("");
  const [pagaCon, setPagaCon] = useState("");
  const [cobrando, setCobrando] = useState(false);
  const total = totalVenta(carrito);
  const falta = faltaStock(carrito);
  const invalida = carrito.some((r) => r.tipo === "producto" && !cantidadValida(r.producto.unidad, r.cantidad));
  const problema = carrito.length === 0 ? "Agregá productos tocándolos"
    : falta ? `No alcanza el stock de ${falta.producto.nombre}: quedan ${cantidadTexto(falta.producto.stock, falta.producto.unidad)}`
      : invalida ? "Revisá las cantidades" : null;
  const efectivo = leerNumero(pagaCon);
  const vuelto = medio === "efectivo" && efectivo != null ? efectivo - total : null;

  const cambiar = (i: number, n: number) => setCarrito((c) => c.map((r, j) => (j === i ? { ...r, cantidad: n } : r)));
  const quitar = (i: number) => setCarrito((c) => c.filter((_, j) => j !== i));

  const cobrar = async () => {
    if (problema) return;
    setCobrando(true);
    try {
      const venta = await ComercioRepo.vender(carrito, medio, cliente, "");
      alVendida({
        numero: venta.numero, total: Number(venta.total), fecha: new Date().toLocaleString("es-AR"), cliente: cliente.trim() || null, medio,
        items: carrito.map((r) => ({
          descripcion: r.tipo === "producto" ? r.producto.nombre : r.descripcion, cantidad: r.cantidad,
          precio_unitario: r.tipo === "producto" ? r.producto.precio : r.precio, subtotal: subtotal(r),
        })),
      });
      setCliente("");
      setPagaCon("");
      setMedio("efectivo");
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setCobrando(false);
    }
  };

  return (
    <View>
      <View style={estilos.entre}>
        <Texto tamano={18} negrita accessibilityRole="header">Venta</Texto>
        {carrito.length > 0 ? <Boton titulo="Vaciar" variante="texto" alto={36} onPress={() => setCarrito(() => [])} /> : null}
      </View>
      {carrito.length === 0 ? (
        <View style={estilos.vacio}>
          <Icono nombre="grafico" tamano={30} color={Colores.textGray} />
          <Texto variante="chico" tamano={13} centrado style={{ marginTop: 6 }}>Tocá un producto o escaneá su código para empezar.</Texto>
        </View>
      ) : carrito.map((r, i) => (
        <Renglon key={r.tipo === "producto" ? r.producto.id : r.clave} r={r} alCambiar={(n) => cambiar(i, n)} alQuitar={() => quitar(i)} />
      ))}
      <Boton titulo="Otro concepto (consulta, aplicación…)" icono="mas" variante="texto" alto={40} estilo={{ alignSelf: "flex-start" }} onPress={alConcepto} />

      {carrito.length > 0 ? (
        <>
          <Texto variante="etiqueta" style={estilos.etiqueta}>Medio de pago</Texto>
          <View style={estilos.medios}>
            {MEDIOS_PAGO.map((m) => (
              <Pressable
                key={m.valor} accessibilityRole="radio" accessibilityState={{ selected: medio === m.valor }} accessibilityLabel={m.texto}
                onPress={() => setMedio(m.valor)} style={[estilos.medio, medio === m.valor ? estilos.medioElegido : null, cursorTocable]}
              >
                <Texto tamano={13} negrita color={medio === m.valor ? Colores.white : Colores.brandNavy}>{m.texto}</Texto>
              </Pressable>
            ))}
          </View>
          {medio === "efectivo" ? (
            <View style={[estilos.entre, { marginTop: 10, alignItems: "flex-end" }]}>
              <Campo estilo={{ flex: 1 }} etiqueta="Paga con (opcional)" placeholder="Ej: 20000" value={pagaCon} onChangeText={setPagaCon} keyboardType="decimal-pad" />
              <View style={{ minWidth: 110, alignItems: "flex-end", paddingBottom: 12 }}>
                <Texto variante="chico" tamano={12}>Vuelto</Texto>
                <Texto tamano={17} negrita color={vuelto != null && vuelto < 0 ? Colores.dangerRed : Colores.successGreen}>
                  {vuelto == null ? "—" : vuelto < 0 ? `Faltan ${pesos(-vuelto)}` : pesos(vuelto)}
                </Texto>
              </View>
            </View>
          ) : null}
          <Campo estilo={{ marginTop: 10 }} etiqueta="Cliente (opcional)" placeholder="Nombre de quien compra" value={cliente} onChangeText={setCliente} maxLength={120} />
        </>
      ) : null}

      <View style={estilos.totalCaja}>
        <Texto tamano={16} negrita>Total</Texto>
        <Texto tamano={26} negrita color={Colores.primaryTeal}>{pesos(total)}</Texto>
      </View>
      {problema && carrito.length > 0 ? <Texto variante="chico" tamano={13} color={Colores.dangerRed} style={{ marginTop: 6 }}>{problema}</Texto> : null}
      <Boton titulo={carrito.length === 0 ? "Cobrar" : `Cobrar ${pesos(total)}`} alto={54} estilo={{ marginTop: 10 }} cargando={cobrando} deshabilitado={problema != null} onPress={() => void cobrar()} />
    </View>
  );
}

export function VenderComercio({ gestiona, alCrearConCodigo }: { gestiona: boolean; alCrearConCodigo: (codigo: string) => void }) {
  const { width } = useWindowDimensions();
  const escritorio = useEscritorio();
  const margenes = useMargenes();
  const ancha = escritorio && width >= 1100;
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState<CategoriaProducto | null>(null);
  const [carrito, setCarrito] = useState<RenglonVenta[]>([]);
  const [concepto, setConcepto] = useState(false);
  const [escaner, setEscaner] = useState(false);
  const [ventaAbierta, setVentaAbierta] = useState(false);
  const [hecha, setHecha] = useState<VentaHecha | null>(null);

  const activos = ComercioRepo.productos.filter((p) => p.activo);
  const categorias = CATEGORIAS_PRODUCTO.filter((c) => activos.some((p) => p.categoria === c));
  // Primero lo que hay y lo que más se vende
  const catalogo = activos
    .filter((p) => (categoria == null || p.categoria === categoria) && (coincide(p.nombre, busqueda) || (p.codigo ?? "").toLowerCase() === busqueda.trim().toLowerCase()))
    .sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || b.vendidos30d - a.vendidos30d || a.nombre.localeCompare(b.nombre));
  const columnas = ancha ? 3 : width >= 700 ? 3 : 2;
  const anchoTarjeta = `${(100 - (columnas - 1) * 3) / columnas}%`;

  const cantidadEn = (p: Producto) => carrito.reduce((s, r) => s + (r.tipo === "producto" && r.producto.id === p.id ? r.cantidad : 0), 0);
  const agregar = (p: Producto) => {
    if (p.stock <= 0) {
      Avisos.mostrar(`${p.nombre} no tiene stock`);
      return;
    }
    setCarrito((c) => {
      const i = c.findIndex((r) => r.tipo === "producto" && r.producto.id === p.id);
      if (i < 0) return [...c, { tipo: "producto", producto: p, cantidad: 1 }];
      return c.map((r, j) => (j === i ? { ...r, cantidad: r.cantidad + 1 } : r));
    });
  };
  /** Lector de códigos (USB o cámara): suma el producto o, si no existe, ofrece crearlo. */
  const porCodigo = (codigo: string) => {
    const p = ComercioRepo.porCodigo(codigo);
    if (p) {
      agregar(p);
      Avisos.mostrar(`Agregado: ${p.nombre}`, "exito");
      setBusqueda("");
      return true;
    }
    if (gestiona) {
      Avisos.confirmar({
        titulo: "Código sin producto", mensaje: `Ningún producto tiene el código ${codigo}. ¿Lo cargás ahora?`,
        textoAceptar: "Cargar producto", textoCancelar: "No", peligro: false, icono: "mas", alAceptar: () => alCrearConCodigo(codigo),
      });
    } else {
      Avisos.mostrar(`Ningún producto tiene el código ${codigo}`);
    }
    return false;
  };
  const alEnter = () => {
    const b = busqueda.trim();
    if (!b) return;
    if (ComercioRepo.porCodigo(b) || /^\d{6,}$/.test(b)) {
      porCodigo(b);
      return;
    }
    if (catalogo.length === 1) {
      agregar(catalogo[0]);
      setBusqueda("");
    }
  };

  const total = totalVenta(carrito);
  const unidades = carrito.length;
  const panel = (
    <PanelVenta
      carrito={carrito} setCarrito={setCarrito} alConcepto={() => setConcepto(true)}
      alVendida={(v) => { setCarrito([]); setVentaAbierta(false); setHecha(v); }}
    />
  );
  const clinica = ComercioRepo.clinica;

  const catalogoVista = (
    <View>
      <View style={estilos.buscador}>
        <Campo
          icono="buscar" forma="pildora" placeholder="Buscar o escanear el código…" value={busqueda} onChangeText={setBusqueda}
          autoCorrect={false} returnKeyType="search" onSubmitEditing={alEnter} estilo={{ flex: 1 }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Escanear código de barras" onPress={() => setEscaner(true)} style={[estilos.escanear, cursorTocable]}>
          <Icono nombre="camara" tamano={22} color={Colores.white} />
        </Pressable>
      </View>
      {categorias.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
          <ChipRegistro texto="Todo" marcado={categoria == null} alCambiar={() => setCategoria(null)} />
          {categorias.map((c) => <ChipRegistro key={c} texto={c} marcado={categoria === c} alCambiar={() => setCategoria(categoria === c ? null : c)} />)}
        </ScrollView>
      ) : null}
      {activos.length === 0 ? (
        <Tarjeta relleno={18} estilo={{ marginTop: 10, alignItems: "center" }}>
          <Icono nombre="botiquin" tamano={34} color={Colores.textGray} />
          <Texto tamano={15} negrita style={{ marginTop: 8 }}>Todavía no hay productos</Texto>
          <Texto variante="chico" tamano={13} centrado>{gestiona ? "Cargalos en Stock para venderlos acá. Mientras tanto podés cobrar otros conceptos." : "La titularidad carga los productos y sus precios. Mientras tanto podés cobrar otros conceptos."}</Texto>
        </Tarjeta>
      ) : catalogo.length === 0 ? (
        <Texto variante="chico" tamano={13.5} style={{ marginTop: 12 }}>No hay productos con ese nombre o código.</Texto>
      ) : (
        <View style={estilos.grilla}>
          {catalogo.map((p) => <TarjetaProducto key={p.id} p={p} enVenta={cantidadEn(p)} ancho={anchoTarjeta} alTocar={() => agregar(p)} />)}
        </View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {ancha ? (
        <View style={estilos.dosColumnas}>
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
            {catalogoVista}
          </ScrollView>
          <ScrollView style={estilos.columnaVenta} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16 }}>
            {panel}
          </ScrollView>
        </View>
      ) : (
        <>
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 100 }}>
            {catalogoVista}
          </ScrollView>
          <Pressable
            accessibilityRole="button" accessibilityLabel={unidades === 0 ? "Abrir la venta" : `Ver la venta: ${pesos(total)}`} onPress={() => setVentaAbierta(true)}
            style={[estilos.barraVenta, { marginBottom: Math.max(8, margenes.bottom) }, cursorTocable]}
          >
            <View style={estilos.burbuja}><Texto variante="etiqueta" tamano={13} color={Colores.primaryTeal}>{String(unidades)}</Texto></View>
            <Texto tamano={15} negrita color={Colores.white} style={{ flex: 1 }}>{unidades === 0 ? "Venta vacía" : unidades === 1 ? "1 renglón" : `${unidades} renglones`}</Texto>
            <Texto tamano={17} negrita color={Colores.white}>{pesos(total)}</Texto>
            <Icono nombre="chevronArriba" tamano={22} color={Colores.white} />
          </Pressable>
          <HojaInferior visible={ventaAbierta} alCerrar={() => setVentaAbierta(false)}>{panel}</HojaInferior>
        </>
      )}

      {concepto ? (
        <HojaConcepto
          alCerrar={() => setConcepto(false)}
          alAgregar={(descripcion, precio) => {
            setCarrito((c) => [...c, { tipo: "concepto", clave: `c${Date.now()}`, descripcion, precio, cantidad: 1 }]);
            setConcepto(false);
          }}
        />
      ) : null}
      <EscanerCodigo visible={escaner} alCerrar={() => setEscaner(false)} alCodigo={(c) => { setEscaner(false); porCodigo(c); }} />
      {hecha ? (
        <HojaInferior visible alCerrar={() => setHecha(null)}>
          <View style={{ alignItems: "center" }}>
            <Icono nombre="checkCirculo" tamano={52} color={Colores.successGreen} />
            <Texto variante="titulo" tamano={21} style={{ marginTop: 6 }} accessibilityRole="header">Venta registrada</Texto>
          </View>
          <Comprobante veterinaria={clinica?.nombre ?? ""} numero={hecha.numero} fecha={hecha.fecha} vendedor={null} cliente={hecha.cliente} medioPago={hecha.medio} items={hecha.items} total={hecha.total} />
          <Boton
            titulo="Compartir comprobante" icono="compartir" variante="secundario" alto={48} estilo={{ marginTop: 14 }}
            onPress={() => void Contacto.abrir(Contacto.compartirTexto(textoComprobante({
              veterinaria: clinica?.nombre ?? "", numero: hecha.numero, fecha: hecha.fecha, vendedor: null, cliente: hecha.cliente,
              medioPago: hecha.medio, items: hecha.items, total: hecha.total,
            })), "No se pudo compartir")}
          />
          <Boton titulo="Nueva venta" alto={52} estilo={{ marginTop: 8 }} onPress={() => setHecha(null)} />
        </HojaInferior>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  buscador: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  escanear: { width: 50, height: 50, borderRadius: 25, backgroundColor: Colores.primaryTeal, alignItems: "center", justifyContent: "center", ...sombra(1) },
  grilla: { flexDirection: "row", flexWrap: "wrap", columnGap: "3%", rowGap: 12, marginTop: 6 },
  tarjeta: { backgroundColor: Colores.white, borderRadius: 18, padding: 10, ...sombra(1) },
  contador: { position: "absolute", top: 16, right: 16, minWidth: 30, height: 30, paddingHorizontal: 8, borderRadius: 15, backgroundColor: Colores.primaryTeal, alignItems: "center", justifyContent: "center", ...sombra(2) },
  pie: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 4 },
  dosColumnas: { flex: 1, flexDirection: "row", gap: 16 },
  columnaVenta: { width: 380, flexGrow: 0, backgroundColor: Colores.white, borderRadius: 20, marginTop: 12, marginBottom: 12, ...sombra(2) },
  barraVenta: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: Colores.brandNavy, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, ...sombra(3) },
  burbuja: { minWidth: 30, height: 30, borderRadius: 15, backgroundColor: Colores.white, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  entre: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  vacio: { alignItems: "center", paddingVertical: 22 },
  renglon: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
  iconoConcepto: { width: 44, height: 44, borderRadius: 10, backgroundColor: Colores.lightPurple, alignItems: "center", justifyContent: "center" },
  paso: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  botonPaso: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colores.lightTeal, alignItems: "center", justifyContent: "center" },
  etiqueta: { marginTop: 14, marginBottom: 6 },
  medios: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  medio: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1.5, borderColor: Colores.dividerLight, backgroundColor: Colores.white },
  medioElegido: { backgroundColor: Colores.primaryTeal, borderColor: Colores.primaryTeal },
  totalCaja: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colores.dividerLight },
});
