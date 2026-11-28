/*
 * Venta en el mostrador: se buscan los productos (por nombre o código), se arma el carrito con las cantidades, se
 * puede sumar otro concepto que no está en el stock (por ejemplo una consulta), se elige el medio de pago y se cobra.
 * El precio de los productos lo pone la base; si no alcanza el stock, se avisa antes de cobrar. Al terminar se muestra
 * el comprobante interno para compartirlo.
 */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ComercioRepo } from "../../data/repositorio/comercioRepo";
import {
  alertas, cantidadTexto, cantidadValida, faltaStock, leerNumero, MEDIOS_PAGO, pesos, subtotal, textoComprobante, totalVenta,
  type MedioPago, type Producto, type RenglonVenta,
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
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { cursorTocable } from "../common/Web";

function Cantidad({ r, alCambiar }: { r: RenglonVenta; alCambiar: (n: number) => void }) {
  const paso = r.tipo === "producto" && r.producto.unidad !== "unidad" ? 0.5 : 1;
  return (
    <View style={estilos.cantidad}>
      <Pressable accessibilityRole="button" accessibilityLabel="Uno menos" onPress={() => alCambiar(Math.max(0, r.cantidad - paso))} style={[estilos.boton, cursorTocable]}>
        <Icono nombre="menos" tamano={18} color={Colores.primaryTeal} />
      </Pressable>
      <Texto tamano={15} negrita style={{ minWidth: 44, textAlign: "center" }}>
        {r.tipo === "producto" ? cantidadTexto(r.cantidad, r.producto.unidad) : String(r.cantidad)}
      </Texto>
      <Pressable accessibilityRole="button" accessibilityLabel="Uno más" onPress={() => alCambiar(r.cantidad + paso)} style={[estilos.boton, cursorTocable]}>
        <Icono nombre="mas" tamano={18} color={Colores.primaryTeal} />
      </Pressable>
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
      <Campo estilo={{ marginTop: 14 }} etiqueta="Qué se cobra" placeholder="Ej: Consulta" value={descripcion} onChangeText={setDescripcion} maxLength={120} />
      <Campo estilo={{ marginTop: 10 }} etiqueta="Precio" placeholder="Ej: 15000" value={precio} onChangeText={setPrecio} keyboardType="decimal-pad" />
      <Boton titulo="Agregar" alto={50} estilo={{ marginTop: 16 }} deshabilitado={!listo} onPress={() => { if (listo) alAgregar(descripcion.trim(), valor); }} />
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 4 }} onPress={alCerrar} />
    </HojaInferior>
  );
}

export function VenderComercio() {
  const [busqueda, setBusqueda] = useState("");
  const [carrito, setCarrito] = useState<RenglonVenta[]>([]);
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [cliente, setCliente] = useState("");
  const [concepto, setConcepto] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [comprobante, setComprobante] = useState<string | null>(null);

  const disponibles = ComercioRepo.productos.filter((p) => p.activo);
  const buscando = busqueda.trim() !== "";
  const resultados = buscando
    ? disponibles.filter((p) => coincide(p.nombre, busqueda) || (p.codigo != null && p.codigo.toLowerCase() === busqueda.trim().toLowerCase())).slice(0, 12)
    : [];

  const agregar = (p: Producto) => {
    setCarrito((c) => {
      const i = c.findIndex((r) => r.tipo === "producto" && r.producto.id === p.id);
      if (i < 0) return [...c, { tipo: "producto", producto: p, cantidad: 1 }];
      return c.map((r, j) => (j === i ? { ...r, cantidad: r.cantidad + 1 } : r));
    });
    setBusqueda("");
  };
  const cambiar = (i: number, n: number) => setCarrito((c) => (n <= 0 ? c.filter((_, j) => j !== i) : c.map((r, j) => (j === i ? { ...r, cantidad: n } : r))));

  const total = totalVenta(carrito);
  const falta = faltaStock(carrito);
  const invalida = carrito.find((r) => r.tipo === "producto" && !cantidadValida(r.producto.unidad, r.cantidad));
  const problema = carrito.length === 0 ? null
    : falta ? `No alcanza el stock de ${falta.producto.nombre}: quedan ${cantidadTexto(falta.producto.stock, falta.producto.unidad)}`
      : invalida ? "Revisá las cantidades" : null;

  const cobrar = async () => {
    const c = ComercioRepo.clinica;
    if (!c || carrito.length === 0 || problema) return;
    setCobrando(true);
    try {
      const venta = await ComercioRepo.vender(carrito, medio, cliente, "");
      setComprobante(textoComprobante({
        veterinaria: c.nombre, numero: venta.numero, fecha: new Date().toLocaleString("es-AR"), vendedor: null,
        cliente: cliente.trim() || null, medioPago: medio,
        items: carrito.map((r) => ({
          descripcion: r.tipo === "producto" ? r.producto.nombre : r.descripcion, cantidad: r.cantidad,
          precio_unitario: r.tipo === "producto" ? r.producto.precio : r.precio, subtotal: subtotal(r),
        })),
        total: Number(venta.total),
      }));
      setCarrito([]);
      setCliente("");
      setMedio("efectivo");
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setCobrando(false);
    }
  };

  return (
    <View>
      <Campo icono="buscar" forma="pildora" placeholder="Buscar producto por nombre o código..." value={busqueda} onChangeText={setBusqueda} autoCorrect={false} estilo={{ marginTop: 12 }} />
      {buscando ? (
        <View style={estilos.resultados}>
          {resultados.length === 0 ? (
            <Texto variante="chico" tamano={13} style={{ padding: 12 }}>No hay productos con ese nombre.</Texto>
          ) : resultados.map((p) => {
            const sin = p.stock <= 0;
            return (
              <Pressable
                key={p.id} accessibilityRole="button" accessibilityLabel={`Agregar ${p.nombre}`} disabled={sin} onPress={() => agregar(p)}
                style={[estilos.resultado, cursorTocable, sin ? { opacity: 0.5 } : null]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Texto tamano={14.5} negrita numberOfLines={1}>{p.nombre}</Texto>
                  <Texto variante="chico" tamano={12.5}>{sin ? "Sin stock" : `Quedan ${cantidadTexto(p.stock, p.unidad)}`}{alertas(p).includes("vencido") ? " · Vencido" : ""}</Texto>
                </View>
                <Texto tamano={14.5} negrita color={Colores.primaryTeal}>{pesos(p.precio)}</Texto>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Boton titulo="Otro concepto (consulta, aplicación...)" icono="mas" variante="texto" alto={42} estilo={{ alignSelf: "flex-start", marginTop: 4 }} onPress={() => setConcepto(true)} />

      <Tarjeta relleno={14} estilo={{ marginTop: 6 }}>
        <Texto tamano={16} negrita accessibilityRole="header">Venta</Texto>
        {carrito.length === 0 ? (
          <Texto variante="chico" tamano={13} style={{ marginTop: 6 }}>Buscá un producto y tocalo para agregarlo.</Texto>
        ) : carrito.map((r, i) => (
          <View key={r.tipo === "producto" ? r.producto.id : r.clave} style={estilos.renglon}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Texto tamano={14.5} negrita numberOfLines={2}>{r.tipo === "producto" ? r.producto.nombre : r.descripcion}</Texto>
              <Texto variante="chico" tamano={12.5}>{`${pesos(r.tipo === "producto" ? r.producto.precio : r.precio)} c/u · ${pesos(subtotal(r))}`}</Texto>
            </View>
            <Cantidad r={r} alCambiar={(n) => cambiar(i, n)} />
          </View>
        ))}
        <View style={estilos.total}>
          <Texto tamano={17} negrita>Total</Texto>
          <Texto tamano={20} negrita color={Colores.primaryTeal}>{pesos(total)}</Texto>
        </View>
      </Tarjeta>

      {carrito.length > 0 ? (
        <>
          <Texto variante="etiqueta" style={estilos.etiqueta}>Medio de pago</Texto>
          <GrupoChips espacioVertical={4}>
            {MEDIOS_PAGO.map((m) => <ChipRegistro key={m.valor} texto={m.texto} marcado={medio === m.valor} alCambiar={() => setMedio(m.valor)} />)}
          </GrupoChips>
          <Campo estilo={{ marginTop: 10 }} etiqueta="Cliente (opcional)" placeholder="Nombre de quien compra" value={cliente} onChangeText={setCliente} maxLength={120} />
          {problema ? <Texto variante="chico" tamano={13} color={Colores.dangerRed} style={{ marginTop: 10 }}>{problema}</Texto> : null}
          <Boton titulo={`Cobrar ${pesos(total)}`} alto={52} estilo={{ marginTop: 14, marginBottom: 16 }} cargando={cobrando} deshabilitado={problema != null} onPress={() => void cobrar()} />
        </>
      ) : null}

      {concepto ? (
        <HojaConcepto
          alCerrar={() => setConcepto(false)}
          alAgregar={(descripcion, precio) => {
            setCarrito((c) => [...c, { tipo: "concepto", clave: `c${Date.now()}`, descripcion, precio, cantidad: 1 }]);
            setConcepto(false);
          }}
        />
      ) : null}
      {comprobante ? (
        <HojaInferior visible alCerrar={() => setComprobante(null)}>
          <View style={{ alignItems: "center" }}>
            <Icono nombre="checkCirculo" tamano={48} color={Colores.successGreen} />
            <Texto variante="titulo" tamano={20} style={{ marginTop: 6 }} accessibilityRole="header">Venta registrada</Texto>
          </View>
          <View style={estilos.comprobante}>
            <Texto tamano={13} selectable style={{ fontFamily: undefined }}>{comprobante}</Texto>
          </View>
          <Boton titulo="Compartir comprobante" icono="compartir" variante="secundario" alto={48} estilo={{ marginTop: 14 }}
            onPress={() => void Contacto.abrir(Contacto.compartirTexto(comprobante), "No se pudo compartir")} />
          <Boton titulo="Nueva venta" alto={50} estilo={{ marginTop: 8 }} onPress={() => setComprobante(null)} />
        </HojaInferior>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  resultados: { marginTop: 6, backgroundColor: Colores.white, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: Colores.dividerLight },
  resultado: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
  renglon: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
  cantidad: { flexDirection: "row", alignItems: "center" },
  boton: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colores.lightTeal, alignItems: "center", justifyContent: "center" },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  etiqueta: { marginTop: 14, marginBottom: 6 },
  comprobante: { marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: Colores.lightGray },
});
