/*
 * Stock de la veterinaria. Arriba, cuántos productos hay, cuántos para revisar y cuánto vale el stock. Se busca por
 * nombre o código (también con el lector o la cámara), se filtra (para revisar, sin stock, por vencer, dados de baja) y
 * se ordena. Cada fila tiene la foto y los botones para sumar (llegó mercadería) o restar (rotura, vencido, uso
 * interno) sin abrir nada más. La ficha del producto muestra la foto grande, sus números, las acciones (entrada,
 * salida, corregir el conteo, editar) y los últimos movimientos. Restar, corregir y editar piden permiso de precios.
 */
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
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
import { HojaInferior } from "../common/HojaInferior";
import { Icono, type NombreIcono } from "../common/Icono";
import { elegirImagen } from "../common/Selectores";
import { SelectorFecha } from "../common/SelectorFecha";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores, sombra } from "../common/tema";
import { cursorTocable } from "../common/Web";
import { EscanerCodigo, FotoProducto, PildoraStock } from "./PiezasComercio";

const TONO_ALERTA: Record<AlertaProducto, TonoChip> = { sin_stock: "peligro", poco_stock: "aviso", vencido: "peligro", por_vencer: "aviso" };
const TEXTO_MOVIMIENTO: Record<Movimiento["tipo"], string> = {
  inicial: "Stock inicial", ingreso: "Entrada", venta: "Venta", ajuste: "Salida o corrección", anulacion: "Venta anulada",
};

type Filtro = "todos" | "alertas" | "sin_stock" | "vencer" | "baja";
type Orden = "nombre" | "stock" | "vendidos";
type ModoMovimiento = "entrada" | "salida" | "conteo";

/** Lo que se le pide a Stock desde afuera: abrir un producto o cargar uno nuevo con un código ya leído. */
export type PedidoStock = { tipo: "producto"; id: string } | { tipo: "nuevo"; codigo: string } | null;

function Numero({ titulo, valor, color = Colores.brandNavy }: { titulo: string; valor: string; color?: string }) {
  return (
    <View style={estilos.numero}>
      <Texto variante="chico" tamano={11.5}>{titulo}</Texto>
      <Texto tamano={18} negrita color={color} numberOfLines={1}>{valor}</Texto>
    </View>
  );
}

function BotonRedondo({ icono, color, fondo, etiqueta, alTocar }: { icono: NombreIcono; color: string; fondo: string; etiqueta: string; alTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={etiqueta} onPress={alTocar} hitSlop={4} style={[estilos.redondo, { backgroundColor: fondo }, cursorTocable]}>
      <Icono nombre={icono} tamano={18} color={color} />
    </Pressable>
  );
}

function FilaProducto({ p, gestiona, alAbrir, alMover }: { p: Producto; gestiona: boolean; alAbrir: () => void; alMover: (m: ModoMovimiento) => void }) {
  const avisos = alertas(p).filter((a) => a === "vencido" || a === "por_vencer");
  return (
    // La tarjeta no es un botón: adentro van los botones de sumar y restar (un botón no puede tener otro adentro)
    <Tarjeta relleno={10} estilo={estilos.fila}>
      <View style={estilos.filaContenido}>
        <Pressable
          accessibilityRole="button" accessibilityLabel={`${p.nombre}, ${cantidadTexto(p.stock, p.unidad)}`} onPress={alAbrir}
          style={[estilos.filaAbrir, cursorTocable]}
        >
        <FotoProducto p={p} tamano={54} radio={12} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto tamano={14.5} negrita numberOfLines={1} color={p.activo ? Colores.brandNavy : Colores.textGray}>{p.nombre}</Texto>
          <Texto variante="chico" tamano={12} numberOfLines={1}>{[p.categoria, pesos(p.precio) + (p.unidad !== "unidad" ? ` el ${p.unidad}` : ""), p.codigo].filter(Boolean).join(" · ")}</Texto>
          <View style={estilos.chips}>
            {p.activo ? <PildoraStock p={p} /> : <Chip texto="Dado de baja" tono="neutro" />}
            {avisos.map((a) => <Chip key={a} texto={TEXTO_ALERTA[a]} tono={TONO_ALERTA[a]} />)}
          </View>
        </View>
        </Pressable>
        {p.activo ? (
          <View style={estilos.acciones}>
            {gestiona ? <BotonRedondo icono="menos" color={Colores.dangerRed} fondo={Colores.lightRed} etiqueta={`Restar stock de ${p.nombre}`} alTocar={() => alMover("salida")} /> : null}
            <BotonRedondo icono="mas" color={Colores.successGreen} fondo={Colores.lightGreen} etiqueta={`Sumar stock de ${p.nombre}`} alTocar={() => alMover("entrada")} />
          </View>
        ) : null}
      </View>
    </Tarjeta>
  );
}

/** Entrada (llegó mercadería), salida (rotura, vencido, uso interno) o corrección del conteo. */
function HojaMovimiento({ p, modo, alCerrar }: { p: Producto; modo: ModoMovimiento; alCerrar: () => void }) {
  const [cantidad, setCantidad] = useState(modo === "conteo" ? String(p.stock).replace(".", ",") : "1");
  const [motivo, setMotivo] = useState("");
  const [vencimiento, setVencimiento] = useState<LocalDate | null>(null);
  const [eligiendoFecha, setEligiendoFecha] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const valor = leerNumero(cantidad);
  const paso = p.unidad === "unidad" ? 1 : 0.5;
  const queda = valor == null ? null : modo === "entrada" ? p.stock + valor : modo === "salida" ? p.stock - valor : valor;
  const motivos = modo === "entrada" ? ["Compra a proveedor", "Devolución de un cliente", "Donación"] : modo === "salida" ? ["Rotura", "Vencido", "Uso interno", "Regalo"] : ["Conteo", "Error de carga"];
  const problema =
    modo === "conteo"
      ? valor == null || (p.unidad === "unidad" && !Number.isInteger(valor)) ? "Escribí cuánto hay de verdad" : motivo.trim().length < 3 ? "Elegí o escribí el motivo" : null
      : !cantidadValida(p.unidad, valor) ? (p.unidad === "unidad" ? "La cantidad va en unidades enteras" : "Escribí la cantidad")
        : modo === "salida" && valor > p.stock ? `No podés sacar más de lo que hay (${cantidadTexto(p.stock, p.unidad)})`
          : modo === "salida" && motivo.trim().length < 3 ? "Elegí o escribí el motivo" : null;

  const guardar = async () => {
    if (problema || valor == null) return;
    setGuardando(true);
    try {
      if (modo === "entrada") await ComercioRepo.registrarIngreso(p, valor, motivo, vencimiento);
      else if (modo === "salida") await ComercioRepo.registrarSalida(p, valor, motivo);
      else await ComercioRepo.ajustarStock(p, valor, motivo);
      Avisos.mostrar(`${p.nombre}: ahora hay ${cantidadTexto(queda ?? 0, p.unidad)}`, "exito");
      alCerrar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
      setGuardando(false);
    }
  };
  const titulo = modo === "entrada" ? "Sumar stock" : modo === "salida" ? "Restar stock" : "Corregir el conteo";
  const color = modo === "entrada" ? Colores.successGreen : modo === "salida" ? Colores.dangerRed : Colores.primaryTeal;

  return (
    <HojaInferior visible alCerrar={guardando ? () => {} : alCerrar}>
      <View style={estilos.encabezadoHoja}>
        <FotoProducto p={p} tamano={48} radio={12} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto variante="titulo" tamano={19} accessibilityRole="header">{titulo}</Texto>
          <Texto variante="chico" tamano={13} numberOfLines={1}>{`${p.nombre} · hay ${cantidadTexto(p.stock, p.unidad)}`}</Texto>
        </View>
      </View>
      <Texto variante="etiqueta" style={estilos.etiqueta}>{modo === "conteo" ? "Cuánto hay de verdad" : modo === "entrada" ? "Cuánto llegó" : "Cuánto sale"}</Texto>
      <View style={estilos.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel="Menos" onPress={() => setCantidad(String(Math.max(0, (valor ?? 0) - paso)).replace(".", ","))} style={[estilos.botonStepper, cursorTocable]}>
          <Icono nombre="menos" tamano={22} color={color} />
        </Pressable>
        <Campo estilo={{ flex: 1 }} value={cantidad} onChangeText={setCantidad} keyboardType="decimal-pad" accessibilityLabel="Cantidad" />
        <Pressable accessibilityRole="button" accessibilityLabel="Más" onPress={() => setCantidad(String((valor ?? 0) + paso).replace(".", ","))} style={[estilos.botonStepper, cursorTocable]}>
          <Icono nombre="mas" tamano={22} color={color} />
        </Pressable>
      </View>
      {queda != null && queda >= 0 ? (
        <Texto tamano={14} negrita color={color} style={{ marginTop: 8 }}>{`Va a quedar: ${cantidadTexto(queda, p.unidad)}`}</Texto>
      ) : null}
      <Texto variante="etiqueta" style={estilos.etiqueta}>{modo === "entrada" ? "Detalle (opcional)" : "Motivo"}</Texto>
      <GrupoChips espacioVertical={4}>
        {motivos.map((m) => <ChipRegistro key={m} texto={m} marcado={motivo === m} alCambiar={() => setMotivo(m)} />)}
      </GrupoChips>
      <Campo estilo={{ marginTop: 6 }} placeholder={modo === "entrada" ? "Proveedor, número de remito…" : "O escribilo"} value={motivo} onChangeText={setMotivo} maxLength={200} />
      {modo === "entrada" ? (
        <Boton
          titulo={vencimiento ? `Vence el ${Fechas.corta(vencimiento)}` : "Vencimiento del lote (opcional)"} icono="calendario" variante="secundario" alto={44}
          estilo={{ marginTop: 10 }} onPress={() => setEligiendoFecha(true)}
        />
      ) : null}
      {problema && cantidad.trim() !== "" ? <Texto variante="chico" tamano={13} color={Colores.dangerRed} style={{ marginTop: 10 }}>{problema}</Texto> : null}
      <Boton titulo={titulo} variante={modo === "salida" ? "peligro" : "primario"} alto={52} estilo={{ marginTop: 16 }} cargando={guardando} deshabilitado={problema != null} onPress={() => void guardar()} />
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 4 }} deshabilitado={guardando} onPress={alCerrar} />
      <SelectorFecha
        visible={eligiendoFecha} valor={vencimiento} titulo="Vencimiento del lote" minima={LocalDate.now()}
        alElegir={(f) => { setVencimiento(f); setEligiendoFecha(false); }} alCerrar={() => setEligiendoFecha(false)}
      />
    </HojaInferior>
  );
}

/** Crear o editar un producto, con su foto y su código (pide permiso de precios). */
function HojaEditarProducto({ p, codigoInicial = "", alCerrar }: { p: Producto | null; codigoInicial?: string; alCerrar: () => void }) {
  const nuevo = p === null;
  const [nombre, setNombre] = useState(p?.nombre ?? "");
  const [categoria, setCategoria] = useState<CategoriaProducto>(p?.categoria ?? "Medicamento");
  const [unidad, setUnidad] = useState<UnidadProducto>(p?.unidad ?? "unidad");
  const [codigo, setCodigo] = useState(p?.codigo ?? codigoInicial);
  const [precio, setPrecio] = useState(p ? String(p.precio).replace(".", ",") : "");
  const [costo, setCosto] = useState(p?.costo != null ? String(p.costo).replace(".", ",") : "");
  const [minimo, setMinimo] = useState(p ? String(p.stockMinimo).replace(".", ",") : "0");
  const [inicial, setInicial] = useState("0");
  const [vencimiento, setVencimiento] = useState<LocalDate | null>(p?.vencimiento ?? null);
  const [activo, setActivo] = useState(p?.activo ?? true);
  const [foto, setFoto] = useState<string | null>(null);
  const [eligiendoFecha, setEligiendoFecha] = useState(false);
  const [escaner, setEscaner] = useState(false);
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
  const vistaPrevia: Producto = {
    id: p?.id ?? "nuevo", nombre: nombre || "Producto", categoria, codigo: null, unidad, precio: vPrecio ?? 0, costo: null, stock: 0,
    stockMinimo: 0, vencimiento: null, activo: true, fotoPath: foto ? null : p?.fotoPath ?? null, vendidos30d: 0,
  };

  const elegir = async (camara: boolean) => {
    const uri = await elegirImagen({ camara, editar: Platform.OS !== "web", aspecto: [5, 4] });
    if (uri) setFoto(uri);
  };

  const guardar = async () => {
    if (problema || vPrecio == null) return;
    setGuardando(true);
    try {
      await ComercioRepo.guardarProducto({
        id: p?.id ?? null, nombre, categoria, codigo: codigo || null, unidad, precio: vPrecio, costo: vCosto, stockMinimo: vMinimo,
        vencimiento, activo, stockInicial: nuevo ? vInicial : 0,
      });
      if (foto) {
        const guardado = ComercioRepo.productos.find((x) => (p ? x.id === p.id : x.nombre.toLowerCase() === nombre.trim().toLowerCase()));
        if (guardado) await ComercioRepo.cambiarFoto(guardado, foto).catch((e) => Avisos.error(`El producto se guardó, pero la foto no: ${Errores.mensaje(e)}`));
      }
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
      <View style={estilos.fotoEditar}>
        <View style={{ width: 120 }}>
          {foto ? (
            <View style={{ width: 120, height: 96, borderRadius: 14, overflow: "hidden" }}>
              {/* La foto recién elegida se ve desde el teléfono, antes de subirla */}
              <ImagenLocal uri={foto} />
            </View>
          ) : <FotoProducto p={vistaPrevia} tamano={120} radio={14} estilo={{ height: 96 }} />}
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <Boton titulo="Sacar foto" icono="camara" variante="secundario" alto={42} onPress={() => void elegir(true)} />
          <Boton titulo="Elegir de la galería" icono="galeria" variante="secundario" alto={42} onPress={() => void elegir(false)} />
        </View>
      </View>
      <Campo estilo={{ marginTop: 14 }} etiqueta="Nombre" placeholder="Ej: Pipeta antipulgas 10-20 kg" value={nombre} onChangeText={setNombre} maxLength={120} />
      <View style={[estilos.dos, { alignItems: "flex-end" }]}>
        <Campo estilo={{ flex: 1 }} etiqueta="Código de barras (opcional)" placeholder="Escanealo o escribilo" value={codigo} onChangeText={setCodigo} maxLength={60} autoCapitalize="none" />
        <Pressable accessibilityRole="button" accessibilityLabel="Escanear el código" onPress={() => setEscaner(true)} style={[estilos.escanear, cursorTocable]}>
          <Icono nombre="camara" tamano={20} color={Colores.white} />
        </Pressable>
      </View>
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
        <Texto variante="chico" tamano={12.5} style={{ marginTop: 4 }}>{`Ganancia: ${pesos(vPrecio - vCosto)} por ${unidad === "unidad" ? "unidad" : unidad} (${margen({ precio: vPrecio, costo: vCosto })})`}</Texto>
      ) : null}
      <View style={estilos.dos}>
        {nuevo ? <Campo estilo={{ flex: 1 }} etiqueta="Stock inicial" value={inicial} onChangeText={setInicial} keyboardType="decimal-pad" /> : null}
        <Campo estilo={{ flex: 1 }} etiqueta="Avisar cuando queden" value={minimo} onChangeText={setMinimo} keyboardType="decimal-pad" />
      </View>
      <Texto variante="etiqueta" style={estilos.etiqueta}>Vencimiento</Texto>
      <View style={estilos.dos}>
        <Boton titulo={vencimiento ? Fechas.corta(vencimiento) : "Sin vencimiento"} icono="calendario" variante="secundario" alto={44} estilo={{ flex: 1 }} onPress={() => setEligiendoFecha(true)} />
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
      <Boton titulo={nuevo ? "Agregar producto" : "Guardar"} alto={52} estilo={{ marginTop: 16 }} cargando={guardando} deshabilitado={problema != null} onPress={() => void guardar()} />
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 4 }} deshabilitado={guardando} onPress={alCerrar} />
      <SelectorFecha
        visible={eligiendoFecha} valor={vencimiento} titulo="Fecha de vencimiento" minima={LocalDate.now().minusDays(365)}
        alElegir={(f) => { setVencimiento(f); setEligiendoFecha(false); }} alCerrar={() => setEligiendoFecha(false)}
      />
      <EscanerCodigo visible={escaner} alCerrar={() => setEscaner(false)} alCodigo={(c) => { setEscaner(false); setCodigo(c); }} />
    </HojaInferior>
  );
}

/** Una foto del teléfono (todavía sin subir). */
function ImagenLocal({ uri }: { uri: string }) {
  // expo-image también abre uris locales y blob: de la web
  return <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />;
}

function HojaProducto({ p, gestiona, alCerrar }: { p: Producto; gestiona: boolean; alCerrar: () => void }) {
  const [movimientos, setMovimientos] = useState<Movimiento[] | null>(null);
  const [accion, setAccion] = useState<ModoMovimiento | "editar" | null>(null);
  const actual = ComercioRepo.productos.find((x) => x.id === p.id) ?? p;

  useEffect(() => {
    let vigente = true;
    ComercioRepo.movimientos(actual).then((m) => vigente && setMovimientos(m)).catch(() => vigente && setMovimientos([]));
    return () => { vigente = false; };
  }, [actual.id, actual.stock]); // eslint-disable-line react-hooks/exhaustive-deps

  if (accion === "editar") return <HojaEditarProducto p={actual} alCerrar={() => setAccion(null)} />;
  if (accion) return <HojaMovimiento p={actual} modo={accion} alCerrar={() => setAccion(null)} />;
  const avisos = alertas(actual);
  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <FotoProducto p={actual} tamano="lleno" radio={18} />
      <Texto variante="titulo" tamano={21} style={{ marginTop: 12 }} accessibilityRole="header">{actual.nombre}</Texto>
      <Texto variante="subtitulo" tamano={13}>{[actual.categoria, actual.codigo ? `Código ${actual.codigo}` : null, actual.activo ? null : "Dado de baja"].filter(Boolean).join(" · ")}</Texto>
      {avisos.length > 0 ? <View style={estilos.chips}>{avisos.map((a) => <Chip key={a} texto={TEXTO_ALERTA[a]} tono={TONO_ALERTA[a]} />)}</View> : null}
      <View style={estilos.numeros}>
        <Numero titulo="Stock" valor={cantidadTexto(actual.stock, actual.unidad)} color={actual.stock <= 0 ? Colores.dangerRed : Colores.brandNavy} />
        <Numero titulo={actual.unidad === "unidad" ? "Precio" : `Precio el ${actual.unidad}`} valor={pesos(actual.precio)} color={Colores.primaryTeal} />
        <Numero titulo="Vendidos (30 días)" valor={cantidadTexto(actual.vendidos30d, actual.unidad)} />
        {actual.costo != null ? <Numero titulo="Costo" valor={`${pesos(actual.costo)}${margen(actual) ? ` · ${margen(actual)}` : ""}`} /> : null}
      </View>
      <Texto variante="chico" tamano={12.5} style={{ marginTop: 6 }}>
        {[actual.stockMinimo > 0 ? `Avisa cuando quedan ${cantidadTexto(actual.stockMinimo, actual.unidad)}` : "Sin aviso de stock mínimo",
          actual.vencimiento ? `vence el ${Fechas.corta(actual.vencimiento)}` : null].filter(Boolean).join(" · ")}
      </Texto>

      <View style={estilos.dos}>
        <Boton titulo="Sumar" icono="mas" alto={50} estilo={{ flex: 1 }} onPress={() => setAccion("entrada")} />
        {gestiona ? <Boton titulo="Restar" icono="menos" variante="peligro" alto={50} estilo={{ flex: 1 }} onPress={() => setAccion("salida")} /> : null}
      </View>
      {gestiona ? (
        <View style={estilos.dos}>
          <Boton titulo="Corregir conteo" variante="secundario" alto={44} estilo={{ flex: 1 }} onPress={() => setAccion("conteo")} />
          <Boton titulo="Editar" icono="editar" variante="secundario" alto={44} estilo={{ flex: 1 }} onPress={() => setAccion("editar")} />
        </View>
      ) : (
        <Texto variante="chico" tamano={12.5} style={{ marginTop: 8 }}>Para restar, corregir o cambiar el precio, pedile el permiso a la titularidad.</Texto>
      )}

      <Texto variante="etiqueta" style={estilos.etiqueta}>Últimos movimientos</Texto>
      {movimientos === null ? <Texto variante="chico" tamano={13}>Cargando…</Texto>
        : movimientos.length === 0 ? <Texto variante="chico" tamano={13}>Todavía no hay movimientos.</Texto>
          : movimientos.slice(0, 25).map((m) => (
            <View key={m.id} style={estilos.movimiento}>
              <View style={[estilos.puntoMovimiento, { backgroundColor: m.cantidad < 0 ? Colores.lightRed : Colores.lightGreen }]}>
                <Icono nombre={m.cantidad < 0 ? "menos" : "mas"} tamano={14} color={m.cantidad < 0 ? Colores.dangerRed : Colores.successGreen} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Texto tamano={13.5} negrita>{TEXTO_MOVIMIENTO[m.tipo] + (m.ventaNumero ? ` N° ${m.ventaNumero}` : "")}</Texto>
                <Texto variante="chico" tamano={12} numberOfLines={2}>
                  {[m.fecha.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), m.quien, m.motivo].filter(Boolean).join(" · ")}
                </Texto>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Texto tamano={14} negrita color={m.cantidad < 0 ? Colores.dangerRed : Colores.successGreen}>{`${m.cantidad > 0 ? "+" : "−"}${cantidadTexto(Math.abs(m.cantidad), actual.unidad)}`}</Texto>
                <Texto variante="chico" tamano={11}>{`quedó ${cantidadTexto(m.stockResultante, actual.unidad)}`}</Texto>
              </View>
            </View>
          ))}
      <Boton titulo="Cerrar" variante="texto" alto={46} estilo={{ marginTop: 8 }} onPress={alCerrar} />
    </HojaInferior>
  );
}

export function StockComercio({ gestiona, pedido, alAtender }: { gestiona: boolean; pedido: PedidoStock; alAtender: () => void }) {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [orden, setOrden] = useState<Orden>("nombre");
  const [abierto, setAbierto] = useState<Producto | null>(null);
  const [nuevo, setNuevo] = useState<{ codigo: string } | null>(null);
  const [movimiento, setMovimiento] = useState<{ p: Producto; modo: ModoMovimiento } | null>(null);
  const [escaner, setEscaner] = useState(false);

  // Lo que se pide desde el panel o desde Vender
  useEffect(() => {
    if (!pedido) return;
    if (pedido.tipo === "nuevo") setNuevo({ codigo: pedido.codigo });
    else {
      const p = ComercioRepo.productos.find((x) => x.id === pedido.id);
      if (p) setAbierto(p);
    }
    alAtender();
  }, [pedido]); // eslint-disable-line react-hooks/exhaustive-deps

  const todos = ComercioRepo.productos;
  const activos = todos.filter((p) => p.activo);
  const hoy = LocalDate.now();
  const cumple = (p: Producto): boolean => {
    const a = alertas(p, hoy);
    switch (filtro) {
      case "todos": return p.activo;
      case "alertas": return a.length > 0;
      case "sin_stock": return a.includes("sin_stock");
      case "vencer": return a.includes("vencido") || a.includes("por_vencer");
      case "baja": return !p.activo;
    }
  };
  const lista = todos
    .filter((p) => cumple(p) && (coincide(p.nombre, busqueda) || (p.codigo ?? "").toLowerCase() === busqueda.trim().toLowerCase()))
    .sort((a, b) => orden === "stock" ? a.stock - b.stock : orden === "vendidos" ? b.vendidos30d - a.vendidos30d : a.nombre.localeCompare(b.nombre));
  const valor = activos.reduce((s, p) => s + p.stock * p.precio, 0);
  const cuenta = (f: Filtro) => todos.filter((p) => {
    const a = alertas(p, hoy);
    return f === "alertas" ? a.length > 0 : f === "sin_stock" ? a.includes("sin_stock") : f === "vencer" ? a.includes("vencido") || a.includes("por_vencer") : f === "baja" ? !p.activo : p.activo;
  }).length;

  const porCodigo = (codigo: string) => {
    const p = ComercioRepo.porCodigo(codigo) ?? todos.find((x) => (x.codigo ?? "") === codigo.trim()) ?? null;
    if (p) setAbierto(p);
    else if (gestiona) setNuevo({ codigo });
    else Avisos.mostrar(`Ningún producto tiene el código ${codigo}`);
  };

  return (
    <View>
      <View style={estilos.resumen}>
        <Numero titulo="Productos a la venta" valor={String(activos.length)} />
        <Numero titulo="Para revisar" valor={String(cuenta("alertas"))} color={cuenta("alertas") > 0 ? Colores.accentOrangeDark : Colores.successGreen} />
        <Numero titulo="Stock a precio de venta" valor={pesos(valor)} color={Colores.primaryTeal} />
      </View>
      <View style={estilos.buscador}>
        <Campo
          icono="buscar" forma="pildora" placeholder="Buscar por nombre o código…" value={busqueda} onChangeText={setBusqueda} autoCorrect={false}
          returnKeyType="search" onSubmitEditing={() => { if (/^\d{6,}$/.test(busqueda.trim())) porCodigo(busqueda.trim()); }} estilo={{ flex: 1 }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Escanear código de barras" onPress={() => setEscaner(true)} style={[estilos.escanear, cursorTocable]}>
          <Icono nombre="camara" tamano={20} color={Colores.white} />
        </Pressable>
        {gestiona ? <Boton titulo="Nuevo" icono="mas" alto={48} onPress={() => setNuevo({ codigo: "" })} /> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
        {([["todos", "A la venta"], ["alertas", "Para revisar"], ["sin_stock", "Sin stock"], ["vencer", "Por vencer"], ["baja", "Dados de baja"]] as [Filtro, string][]).map(([f, t]) => (
          <ChipRegistro key={f} texto={`${t} (${cuenta(f)})`} marcado={filtro === f} alCambiar={() => setFiltro(f)} />
        ))}
      </ScrollView>
      <View style={estilos.orden}>
        <Texto variante="chico" tamano={12.5}>Ordenar:</Texto>
        {([["nombre", "A-Z"], ["stock", "Menos stock"], ["vendidos", "Más vendidos"]] as [Orden, string][]).map(([o, t]) => (
          <Pressable key={o} accessibilityRole="radio" accessibilityState={{ selected: orden === o }} onPress={() => setOrden(o)} style={cursorTocable}>
            <Texto tamano={12.5} negrita color={orden === o ? Colores.primaryTeal : Colores.textGray}>{t}</Texto>
          </Pressable>
        ))}
      </View>
      {todos.length === 0 ? (
        <Tarjeta relleno={20} estilo={{ marginTop: 8, alignItems: "center" }}>
          <Icono nombre="botiquin" tamano={36} color={Colores.textGray} />
          <Texto tamano={16} negrita style={{ marginTop: 8 }}>Todavía no hay productos</Texto>
          <Texto variante="chico" tamano={13} centrado>{gestiona ? "Cargá lo que vendés: alimentos, medicamentos, accesorios… con su foto y su código de barras." : "La titularidad de la veterinaria carga los productos y sus precios."}</Texto>
          {gestiona ? <Boton titulo="Cargar el primer producto" icono="mas" alto={48} estilo={{ marginTop: 12, paddingHorizontal: 18 }} onPress={() => setNuevo({ codigo: "" })} /> : null}
        </Tarjeta>
      ) : lista.length === 0 ? (
        <Texto variante="chico" tamano={13.5} style={{ marginTop: 14 }}>{filtro === "alertas" && busqueda.trim() === "" ? "Todo en orden: nada sin stock ni por vencer." : "No hay productos acá."}</Texto>
      ) : (
        <View style={{ paddingBottom: 16 }}>
          {lista.map((p) => <FilaProducto key={p.id} p={p} gestiona={gestiona} alAbrir={() => setAbierto(p)} alMover={(modo) => setMovimiento({ p, modo })} />)}
        </View>
      )}
      {nuevo ? <HojaEditarProducto p={null} codigoInicial={nuevo.codigo} alCerrar={() => setNuevo(null)} /> : null}
      {abierto ? <HojaProducto p={abierto} gestiona={gestiona} alCerrar={() => setAbierto(null)} /> : null}
      {movimiento ? <HojaMovimiento p={movimiento.p} modo={movimiento.modo} alCerrar={() => setMovimiento(null)} /> : null}
      <EscanerCodigo visible={escaner} alCerrar={() => setEscaner(false)} alCodigo={(c) => { setEscaner(false); porCodigo(c); }} />
    </View>
  );
}

const estilos = StyleSheet.create({
  resumen: { flexDirection: "row", gap: 8, marginTop: 12 },
  numero: { flex: 1, minWidth: 0, padding: 10, borderRadius: 14, backgroundColor: Colores.white, ...sombra(1) },
  buscador: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  escanear: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colores.primaryTeal, alignItems: "center", justifyContent: "center" },
  orden: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 2 },
  fila: { marginTop: 10 },
  filaContenido: { flexDirection: "row", alignItems: "center", gap: 12 },
  filaAbrir: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  acciones: { flexDirection: "row", gap: 8 },
  redondo: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  etiqueta: { marginTop: 14, marginBottom: 6 },
  dos: { flexDirection: "row", gap: 10, marginTop: 10 },
  numeros: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  encabezadoHoja: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  botonStepper: { width: 50, height: 50, borderRadius: 25, backgroundColor: Colores.lightGray, alignItems: "center", justifyContent: "center" },
  fotoEditar: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 12 },
  movimiento: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
  puntoMovimiento: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
