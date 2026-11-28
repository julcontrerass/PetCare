/*
 * Stock de la veterinaria: los productos con su stock, precio y alertas (sin stock, poco stock, vencidos o por
 * vencer). Tocar uno abre su hoja con los últimos movimientos, "Llegó mercadería" (recepción y titularidad) y, con
 * permiso de precios, "Ajustar stock" y "Editar". "Nuevo producto" también pide ese permiso.
 */
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ComercioRepo, type Movimiento } from "../../data/repositorio/comercioRepo";
import {
  alertas, cantidadTexto, cantidadValida, CATEGORIAS_PRODUCTO, leerNumero, margen, pesos, TEXTO_ALERTA, UNIDADES,
  type AlertaProducto, type CategoriaProducto, type Producto, type UnidadProducto,
} from "../../model/comercio";
import { Errores } from "../../util/errores";
import { Fechas } from "../../util/fechas";
import { LocalDate } from "../../util/tiempo";
import { ChipRegistro, GrupoChips } from "../auth/ChipRegistro";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { coincide } from "../common/Buscador";
import { Campo } from "../common/Campo";
import { Chip, type TonoChip } from "../common/Chip";
import { EstadoVacio } from "../common/EstadoVacio";
import { HojaInferior } from "../common/HojaInferior";
import { SelectorFecha } from "../common/SelectorFecha";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";

const TONO_ALERTA: Record<AlertaProducto, TonoChip> = { sin_stock: "peligro", poco_stock: "aviso", vencido: "peligro", por_vencer: "aviso" };

const TEXTO_MOVIMIENTO: Record<Movimiento["tipo"], string> = {
  inicial: "Stock inicial", ingreso: "Ingreso", venta: "Venta", ajuste: "Ajuste", anulacion: "Venta anulada",
};

type Filtro = "todos" | "alertas" | "inactivos";

function FilaProducto({ p, alAbrir }: { p: Producto; alAbrir: () => void }) {
  const avisos = alertas(p);
  return (
    <Tarjeta relleno={12} onPress={alAbrir} estilo={estilos.fila} accessibilityLabel={`${p.nombre}, ${cantidadTexto(p.stock, p.unidad)}`}>
      <View style={estilos.filaContenido}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto tamano={15} negrita numberOfLines={1} color={p.activo ? Colores.brandNavy : Colores.textGray}>{p.nombre}</Texto>
          <Texto variante="chico" tamano={12.5}>{`${p.categoria} · ${pesos(p.precio)}${p.unidad !== "unidad" ? ` el ${p.unidad}` : ""}`}</Texto>
          {avisos.length > 0 || !p.activo ? (
            <View style={estilos.chips}>
              {!p.activo ? <Chip texto="Dado de baja" tono="neutro" /> : null}
              {avisos.map((a) => <Chip key={a} texto={TEXTO_ALERTA[a]} tono={TONO_ALERTA[a]} />)}
            </View>
          ) : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Texto tamano={18} negrita color={p.stock <= 0 ? Colores.dangerRed : Colores.brandNavy}>{cantidadTexto(p.stock, p.unidad)}</Texto>
          <Texto variante="chico" tamano={11.5}>en stock</Texto>
        </View>
      </View>
    </Tarjeta>
  );
}

/** Crear o editar un producto (pide permiso de precios). */
function HojaEditarProducto({ p, alCerrar }: { p: Producto | null; alCerrar: () => void }) {
  const nuevo = p === null;
  const [nombre, setNombre] = useState(p?.nombre ?? "");
  const [categoria, setCategoria] = useState<CategoriaProducto>(p?.categoria ?? "Medicamento");
  const [unidad, setUnidad] = useState<UnidadProducto>(p?.unidad ?? "unidad");
  const [codigo, setCodigo] = useState(p?.codigo ?? "");
  const [precio, setPrecio] = useState(p ? String(p.precio).replace(".", ",") : "");
  const [costo, setCosto] = useState(p?.costo != null ? String(p.costo).replace(".", ",") : "");
  const [minimo, setMinimo] = useState(p ? String(p.stockMinimo).replace(".", ",") : "0");
  const [inicial, setInicial] = useState("0");
  const [vencimiento, setVencimiento] = useState<LocalDate | null>(p?.vencimiento ?? null);
  const [activo, setActivo] = useState(p?.activo ?? true);
  const [eligiendoFecha, setEligiendoFecha] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const vPrecio = leerNumero(precio);
  const vCosto = costo.trim() === "" ? null : leerNumero(costo);
  const vMinimo = leerNumero(minimo) ?? 0;
  const vInicial = leerNumero(inicial) ?? 0;
  const problema =
    nombre.trim().length < 2 ? "Escribí el nombre"
      : vPrecio == null ? "Escribí el precio de venta"
        : costo.trim() !== "" && vCosto == null ? "El costo no es válido"
          : nuevo && vInicial > 0 && !cantidadValida(unidad, vInicial) ? "El stock inicial va en unidades enteras"
            : null;

  const guardar = async () => {
    if (problema || vPrecio == null) return;
    setGuardando(true);
    try {
      await ComercioRepo.guardarProducto({
        id: p?.id ?? null, nombre, categoria, codigo: codigo || null, unidad, precio: vPrecio, costo: vCosto, stockMinimo: vMinimo,
        vencimiento, activo, stockInicial: nuevo ? vInicial : 0,
      });
      Avisos.mostrar(nuevo ? `Agregaste ${nombre.trim()}` : "Cambios guardados", "exito");
      alCerrar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
      setGuardando(false);
    }
  };

  return (
    <HojaInferior visible alCerrar={guardando ? () => {} : alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{nuevo ? "Nuevo producto" : "Editar producto"}</Texto>
      <Campo estilo={{ marginTop: 14 }} etiqueta="Nombre" placeholder="Ej: Pipeta antipulgas 10-20 kg" value={nombre} onChangeText={setNombre} maxLength={120} />
      <Texto variante="etiqueta" style={estilos.etiqueta}>Categoría</Texto>
      <GrupoChips espacioVertical={4}>
        {CATEGORIAS_PRODUCTO.map((c) => <ChipRegistro key={c} texto={c} marcado={categoria === c} alCambiar={() => setCategoria(c)} />)}
      </GrupoChips>
      <Texto variante="etiqueta" style={estilos.etiqueta}>Se vende</Texto>
      <GrupoChips espacioVertical={4}>
        {UNIDADES.map((u) => <ChipRegistro key={u.valor} texto={u.texto} marcado={unidad === u.valor} alCambiar={() => setUnidad(u.valor)} />)}
      </GrupoChips>
      <View style={estilos.dos}>
        <Campo estilo={{ flex: 1 }} etiqueta="Precio de venta" placeholder="0" value={precio} onChangeText={setPrecio} keyboardType="decimal-pad" />
        <Campo estilo={{ flex: 1 }} etiqueta="Costo (opcional)" placeholder="Lo que te sale" value={costo} onChangeText={setCosto} keyboardType="decimal-pad" />
      </View>
      {vPrecio != null && vCosto != null && margen({ precio: vPrecio, costo: vCosto }) ? (
        <Texto variante="chico" tamano={12.5} style={{ marginTop: 4 }}>{`Margen: ${margen({ precio: vPrecio, costo: vCosto })}`}</Texto>
      ) : null}
      <View style={estilos.dos}>
        {nuevo ? <Campo estilo={{ flex: 1 }} etiqueta="Stock inicial" value={inicial} onChangeText={setInicial} keyboardType="decimal-pad" /> : null}
        <Campo estilo={{ flex: 1 }} etiqueta="Avisar con menos de" value={minimo} onChangeText={setMinimo} keyboardType="decimal-pad" />
      </View>
      <Campo estilo={{ marginTop: 10 }} etiqueta="Código (opcional)" placeholder="Código de barras o interno" value={codigo} onChangeText={setCodigo} maxLength={60} autoCapitalize="none" />
      <Texto variante="etiqueta" style={estilos.etiqueta}>Vencimiento</Texto>
      <View style={estilos.dos}>
        <Boton titulo={vencimiento ? Fechas.corta(vencimiento) : "Sin vencimiento"} variante="secundario" alto={44} estilo={{ flex: 1 }} onPress={() => setEligiendoFecha(true)} />
        {vencimiento ? <Boton titulo="Quitar" variante="texto" alto={44} onPress={() => setVencimiento(null)} /> : null}
      </View>
      {nuevo ? null : (
        <>
          <Texto variante="etiqueta" style={estilos.etiqueta}>Estado</Texto>
          <GrupoChips espacioVertical={4}>
            <ChipRegistro texto="A la venta" marcado={activo} alCambiar={() => setActivo(true)} />
            <ChipRegistro texto="Dado de baja" marcado={!activo} alCambiar={() => setActivo(false)} />
          </GrupoChips>
        </>
      )}
      {problema && nombre.trim() !== "" ? <Texto variante="chico" tamano={13} color={Colores.dangerRed} style={{ marginTop: 10 }}>{problema}</Texto> : null}
      <Boton titulo={nuevo ? "Agregar producto" : "Guardar"} alto={50} estilo={{ marginTop: 16 }} cargando={guardando} deshabilitado={problema != null} onPress={() => void guardar()} />
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 4 }} deshabilitado={guardando} onPress={alCerrar} />
      <SelectorFecha
        visible={eligiendoFecha} valor={vencimiento} titulo="Fecha de vencimiento" minima={LocalDate.now().minusDays(365)}
        alElegir={(f) => { setVencimiento(f); setEligiendoFecha(false); }} alCerrar={() => setEligiendoFecha(false)}
      />
    </HojaInferior>
  );
}

/** Ingreso de mercadería o ajuste del stock. */
function HojaCantidad({ p, modo, alCerrar }: { p: Producto; modo: "ingreso" | "ajuste"; alCerrar: () => void }) {
  const [cantidad, setCantidad] = useState(modo === "ajuste" ? String(p.stock).replace(".", ",") : "");
  const [motivo, setMotivo] = useState("");
  const [vencimiento, setVencimiento] = useState<LocalDate | null>(null);
  const [eligiendoFecha, setEligiendoFecha] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const valor = leerNumero(cantidad);
  const problema =
    modo === "ingreso"
      ? !cantidadValida(p.unidad, valor) ? (p.unidad === "unidad" ? "Escribí cuántas unidades llegaron" : "Escribí cuánto llegó") : null
      : valor == null || (p.unidad === "unidad" && !Number.isInteger(valor)) ? "Escribí cuánto hay de verdad"
        : motivo.trim().length < 3 ? "Escribí el motivo (rotura, vencido, conteo...)" : null;

  const guardar = async () => {
    if (problema || valor == null) return;
    setGuardando(true);
    try {
      if (modo === "ingreso") await ComercioRepo.registrarIngreso(p, valor, motivo, vencimiento);
      else await ComercioRepo.ajustarStock(p, valor, motivo);
      Avisos.mostrar(modo === "ingreso" ? "Ingreso cargado" : "Stock ajustado", "exito");
      alCerrar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
      setGuardando(false);
    }
  };

  return (
    <HojaInferior visible alCerrar={guardando ? () => {} : alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{modo === "ingreso" ? "Llegó mercadería" : "Ajustar stock"}</Texto>
      <Texto variante="subtitulo" tamano={13}>{`${p.nombre} · hoy hay ${cantidadTexto(p.stock, p.unidad)}`}</Texto>
      <Campo
        estilo={{ marginTop: 14 }} etiqueta={modo === "ingreso" ? "Cuánto llegó" : "Cuánto hay de verdad"} value={cantidad}
        onChangeText={setCantidad} keyboardType="decimal-pad"
      />
      {modo === "ajuste" && valor != null && valor !== p.stock ? (
        <Texto variante="chico" tamano={12.5} style={{ marginTop: 4 }}>
          {valor < p.stock ? `Se descuentan ${cantidadTexto(p.stock - valor, p.unidad)}` : `Se suman ${cantidadTexto(valor - p.stock, p.unidad)}`}
        </Texto>
      ) : null}
      <Campo
        estilo={{ marginTop: 10 }} etiqueta={modo === "ingreso" ? "Detalle (opcional)" : "Motivo"}
        placeholder={modo === "ingreso" ? "Ej: Proveedor, número de remito" : "Ej: Se rompió un frasco"} value={motivo} onChangeText={setMotivo} maxLength={200}
      />
      {modo === "ajuste" ? (
        <GrupoChips espacioVertical={4}>
          {["Rotura", "Vencido", "Conteo", "Uso interno"].map((m) => <ChipRegistro key={m} texto={m} marcado={motivo === m} alCambiar={() => setMotivo(m)} />)}
        </GrupoChips>
      ) : (
        <Boton
          titulo={vencimiento ? `Vence ${Fechas.corta(vencimiento)}` : "Vencimiento del lote (opcional)"} variante="secundario" alto={44}
          estilo={{ marginTop: 10 }} onPress={() => setEligiendoFecha(true)}
        />
      )}
      {problema && cantidad.trim() !== "" ? <Texto variante="chico" tamano={13} color={Colores.dangerRed} style={{ marginTop: 10 }}>{problema}</Texto> : null}
      <Boton titulo={modo === "ingreso" ? "Cargar ingreso" : "Ajustar"} alto={50} estilo={{ marginTop: 16 }} cargando={guardando} deshabilitado={problema != null} onPress={() => void guardar()} />
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 4 }} deshabilitado={guardando} onPress={alCerrar} />
      <SelectorFecha
        visible={eligiendoFecha} valor={vencimiento} titulo="Vencimiento del lote" minima={LocalDate.now()}
        alElegir={(f) => { setVencimiento(f); setEligiendoFecha(false); }} alCerrar={() => setEligiendoFecha(false)}
      />
    </HojaInferior>
  );
}

function HojaProducto({ p, gestiona, alCerrar }: { p: Producto; gestiona: boolean; alCerrar: () => void }) {
  const [movimientos, setMovimientos] = useState<Movimiento[] | null>(null);
  const [accion, setAccion] = useState<"ingreso" | "ajuste" | "editar" | null>(null);
  const actual = ComercioRepo.productos.find((x) => x.id === p.id) ?? p;

  useEffect(() => {
    let vigente = true;
    ComercioRepo.movimientos(actual).then((m) => vigente && setMovimientos(m)).catch(() => vigente && setMovimientos([]));
    return () => { vigente = false; };
  }, [actual.id, actual.stock]); // eslint-disable-line react-hooks/exhaustive-deps

  if (accion === "editar") return <HojaEditarProducto p={actual} alCerrar={() => setAccion(null)} />;
  if (accion) return <HojaCantidad p={actual} modo={accion} alCerrar={() => setAccion(null)} />;
  const avisos = alertas(actual);
  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{actual.nombre}</Texto>
      <Texto variante="subtitulo" tamano={13}>{[actual.categoria, actual.codigo ? `Código ${actual.codigo}` : null].filter(Boolean).join(" · ")}</Texto>
      <View style={estilos.datos}>
        <View style={estilos.dato}><Texto variante="chico" tamano={12}>Stock</Texto><Texto tamano={18} negrita>{cantidadTexto(actual.stock, actual.unidad)}</Texto></View>
        <View style={estilos.dato}><Texto variante="chico" tamano={12}>Precio</Texto><Texto tamano={18} negrita>{pesos(actual.precio)}</Texto></View>
        {actual.costo != null ? (
          <View style={estilos.dato}><Texto variante="chico" tamano={12}>Costo</Texto><Texto tamano={18} negrita>{pesos(actual.costo)}</Texto></View>
        ) : null}
      </View>
      <Texto variante="chico" tamano={12.5}>
        {[actual.stockMinimo > 0 ? `Avisa con menos de ${cantidadTexto(actual.stockMinimo, actual.unidad)}` : null,
          actual.vencimiento ? `Vence ${Fechas.corta(actual.vencimiento)}` : null, margen(actual) ? `Margen ${margen(actual)}` : null]
          .filter(Boolean).join(" · ")}
      </Texto>
      {avisos.length > 0 ? <View style={estilos.chips}>{avisos.map((a) => <Chip key={a} texto={TEXTO_ALERTA[a]} tono={TONO_ALERTA[a]} />)}</View> : null}

      <Boton titulo="Llegó mercadería" icono="mas" alto={48} estilo={{ marginTop: 14 }} onPress={() => setAccion("ingreso")} />
      {gestiona ? (
        <View style={estilos.dos}>
          <Boton titulo="Ajustar stock" variante="secundario" alto={44} estilo={{ flex: 1 }} onPress={() => setAccion("ajuste")} />
          <Boton titulo="Editar" variante="secundario" alto={44} estilo={{ flex: 1 }} onPress={() => setAccion("editar")} />
        </View>
      ) : null}

      <Texto variante="etiqueta" style={estilos.etiqueta}>Últimos movimientos</Texto>
      {movimientos === null ? <Texto variante="chico" tamano={13}>Cargando…</Texto>
        : movimientos.length === 0 ? <Texto variante="chico" tamano={13}>Todavía no hay movimientos.</Texto>
          : movimientos.slice(0, 20).map((m) => (
            <View key={m.id} style={estilos.movimiento}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Texto tamano={13.5} negrita>{TEXTO_MOVIMIENTO[m.tipo] + (m.ventaNumero ? ` N° ${m.ventaNumero}` : "")}</Texto>
                <Texto variante="chico" tamano={12} numberOfLines={2}>
                  {[m.fecha.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), m.quien, m.motivo].filter(Boolean).join(" · ")}
                </Texto>
              </View>
              <Texto tamano={14} negrita color={m.cantidad < 0 ? Colores.dangerRed : Colores.successGreen}>
                {`${m.cantidad > 0 ? "+" : "-"}${cantidadTexto(Math.abs(m.cantidad), actual.unidad)}`}
              </Texto>
            </View>
          ))}
      <Boton titulo="Cerrar" variante="texto" alto={46} estilo={{ marginTop: 8 }} onPress={alCerrar} />
    </HojaInferior>
  );
}

export function StockComercio({ gestiona }: { gestiona: boolean }) {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abierto, setAbierto] = useState<Producto | "nuevo" | null>(null);
  const todos = ComercioRepo.productos;
  const lista = todos
    .filter((p) => (filtro === "inactivos" ? !p.activo : filtro === "alertas" ? alertas(p).length > 0 : p.activo))
    .filter((p) => coincide(p.nombre, busqueda) || (p.codigo ?? "").toLowerCase() === busqueda.trim().toLowerCase());
  const conAlertas = ComercioRepo.conAlertas.length;

  return (
    <View>
      <View style={[estilos.dos, { marginTop: 12, alignItems: "center" }]}>
        <Campo icono="buscar" forma="pildora" placeholder="Buscar producto..." value={busqueda} onChangeText={setBusqueda} autoCorrect={false} estilo={{ flex: 1 }} />
        {gestiona ? <Boton titulo="Nuevo" icono="mas" alto={46} onPress={() => setAbierto("nuevo")} /> : null}
      </View>
      <GrupoChips espacioVertical={4}>
        <ChipRegistro texto={`A la venta (${todos.filter((p) => p.activo).length})`} marcado={filtro === "todos"} alCambiar={() => setFiltro("todos")} />
        <ChipRegistro texto={`Para revisar (${conAlertas})`} marcado={filtro === "alertas"} alCambiar={() => setFiltro("alertas")} />
        <ChipRegistro texto={`Dados de baja (${todos.filter((p) => !p.activo).length})`} marcado={filtro === "inactivos"} alCambiar={() => setFiltro("inactivos")} />
      </GrupoChips>
      {todos.length === 0 ? (
        <EstadoVacio
          icono="botiquin" titulo="Todavía no hay productos"
          mensaje={gestiona ? "Cargá lo que vendés: alimentos, medicamentos, accesorios..." : "La titularidad de la veterinaria carga los productos y sus precios."}
          textoBoton={gestiona ? "Nuevo producto" : undefined} alBoton={gestiona ? () => setAbierto("nuevo") : undefined}
          estilo={{ marginTop: 16 }}
        />
      ) : lista.length === 0 ? (
        <Texto variante="chico" tamano={13.5} style={{ marginTop: 14 }}>{filtro === "alertas" && busqueda.trim() === "" ? "Todo en orden: nada sin stock ni por vencer." : "No hay productos acá."}</Texto>
      ) : (
        <View style={{ paddingBottom: 16 }}>{lista.map((p) => <FilaProducto key={p.id} p={p} alAbrir={() => setAbierto(p)} />)}</View>
      )}
      {abierto === "nuevo" ? <HojaEditarProducto p={null} alCerrar={() => setAbierto(null)} /> : null}
      {abierto && abierto !== "nuevo" ? <HojaProducto p={abierto} gestiona={gestiona} alCerrar={() => setAbierto(null)} /> : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { marginTop: 10 },
  filaContenido: { flexDirection: "row", alignItems: "center", gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  etiqueta: { marginTop: 14, marginBottom: 6 },
  dos: { flexDirection: "row", gap: 10, marginTop: 10 },
  datos: { flexDirection: "row", gap: 10, marginTop: 14, marginBottom: 8 },
  dato: { flex: 1, padding: 10, borderRadius: 14, backgroundColor: Colores.lightGray },
  movimiento: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
});
