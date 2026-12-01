/*
 * Piezas que comparten Vender, Stock y Ventas: la foto del producto (o el ícono de su categoría), la pastilla del
 * stock, el lector de códigos de barras con la cámara y el comprobante.
 */
import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { alertas, cantidadTexto, pesos, textoMedioPago, type CategoriaProducto, type ItemVendido, type Producto } from "../../model/comercio";
import { Boton } from "../common/Boton";
import { HojaInferior } from "../common/HojaInferior";
import { Icono, type NombreIcono } from "../common/Icono";
import { ImagenRemota } from "../common/ImagenRemota";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { conTema } from "../../theme/estilosConTema";

export const ESTILO_CATEGORIA: Record<CategoriaProducto, { icono: NombreIcono; color: string; fondo: string }> = conTema({
  Alimento: { icono: "nutricion", color: Colores.accentOrangeDark, fondo: Colores.lightOrange },
  Medicamento: { icono: "medicamento", color: Colores.accentPurple, fondo: Colores.lightPurple },
  Vacuna: { icono: "vacuna", color: Colores.primaryTeal, fondo: Colores.lightTeal },
  Antiparasitario: { icono: "ciencia", color: Colores.successGreen, fondo: Colores.lightGreen },
  Accesorio: { icono: "mascotas", color: Colores.brandNavy, fondo: Colores.iconBlueBg },
  Higiene: { icono: "gota", color: Colores.tealDark, fondo: Colores.iconTealBg },
  Otro: { icono: "botiquin", color: Colores.textGray, fondo: Colores.lightGray },
});

/** La foto del producto o, si no tiene, el ícono de su categoría sobre su color. */
export function FotoProducto({ p, tamano, radio = 14, estilo }: { p: Producto; tamano: number | "lleno"; radio?: number; estilo?: StyleProp<ViewStyle> }) {
  const cat = ESTILO_CATEGORIA[p.categoria] ?? ESTILO_CATEGORIA.Otro;
  const medida = tamano === "lleno" ? { width: "100%" as const, aspectRatio: 1.25 } : { width: tamano, height: tamano };
  const icono = tamano === "lleno" ? 40 : Math.max(18, Math.round(tamano * 0.45));
  return (
    <View style={[{ borderRadius: radio, overflow: "hidden", backgroundColor: cat.fondo }, medida, estilo]}>
      <ImagenRemota
        fotoPath={p.fotoPath} estilo={StyleSheet.absoluteFill}
        respaldo={<View style={estilos.centro}><Icono nombre={cat.icono} tamano={icono} color={cat.color} /></View>}
      />
    </View>
  );
}

/** "Quedan 3", "Poco stock: 2", "Sin stock", con el color que corresponde. */
export function PildoraStock({ p, compacta = false }: { p: Producto; compacta?: boolean }) {
  const a = alertas(p);
  const sin = a.includes("sin_stock");
  const poco = a.includes("poco_stock");
  const color = sin ? Colores.dangerRed : poco ? Colores.accentOrangeDark : Colores.successGreen;
  const fondo = sin ? Colores.lightRed : poco ? Colores.lightOrange : Colores.lightGreen;
  const texto = sin ? "Sin stock" : `${poco && !compacta ? "Quedan " : "Hay "}${cantidadTexto(p.stock, p.unidad)}`;
  return (
    <View style={[estilos.pildora, { backgroundColor: fondo }]}>
      <Texto variante="etiqueta" tamano={11} color={color} numberOfLines={1}>{texto}</Texto>
    </View>
  );
}

const TIPOS_CODIGO = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "itf14", "qr"] as const;

/**
 * Lee un código de barras con la cámara (también en la web, si el navegador lo permite). Llama a [alCodigo] una sola
 * vez por apertura. Con un lector USB no hace falta: escribe el código en el buscador y aprieta Enter.
 */
export function EscanerCodigo({ visible, alCodigo, alCerrar }: { visible: boolean; alCodigo: (codigo: string) => void; alCerrar: () => void }) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const leido = useRef(false);
  if (!visible) {
    leido.current = false;
    return null;
  }
  return (
    <HojaInferior visible alCerrar={alCerrar} scroll={false}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">Escanear código</Texto>
      <Texto variante="subtitulo" tamano={13}>Apuntá la cámara al código de barras del producto.</Texto>
      {permiso?.granted ? (
        <View style={estilos.camara}>
          <CameraView
            style={StyleSheet.absoluteFill} facing="back"
            barcodeScannerSettings={{ barcodeTypes: [...TIPOS_CODIGO] }}
            onBarcodeScanned={(r) => {
              if (leido.current || !r.data) return;
              leido.current = true;
              alCodigo(r.data.trim());
            }}
          />
          <View pointerEvents="none" style={estilos.marco} />
        </View>
      ) : (
        <View style={[estilos.camara, estilos.sinCamara]}>
          <Icono nombre="camara" tamano={40} color={Colores.white} />
          <Texto tamano={14} color={Colores.white} centrado style={{ marginTop: 10, paddingHorizontal: 24 }}>
            {permiso && !permiso.canAskAgain
              ? "No hay permiso para usar la cámara. Habilitalo en los ajustes del teléfono."
              : "Para leer códigos hace falta usar la cámara."}
          </Texto>
          {permiso?.canAskAgain !== false ? (
            <Boton titulo="Permitir la cámara" alto={46} estilo={{ marginTop: 14, paddingHorizontal: 20 }} onPress={() => void pedirPermiso()} />
          ) : null}
        </View>
      )}
      <Boton titulo="Cancelar" variante="texto" alto={46} estilo={{ marginTop: 8 }} onPress={alCerrar} />
    </HojaInferior>
  );
}

/** El comprobante interno, con formato (el mismo contenido que el texto que se comparte). */
export function Comprobante({ veterinaria, numero, fecha, vendedor, cliente, medioPago, items, total, anulada = false }: {
  veterinaria: string; numero: number; fecha: string; vendedor: string | null; cliente: string | null; medioPago: string;
  items: readonly ItemVendido[]; total: number; anulada?: boolean;
}) {
  return (
    <View style={estilos.comprobante}>
      <Texto tamano={16} negrita centrado>{veterinaria}</Texto>
      <Texto variante="chico" tamano={12} centrado>{`Comprobante interno N° ${String(numero).padStart(6, "0")}`}</Texto>
      <Texto variante="chico" tamano={12} centrado>{fecha}</Texto>
      {anulada ? <Texto tamano={13} negrita color={Colores.dangerRed} centrado style={{ marginTop: 4 }}>ANULADO</Texto> : null}
      <View style={estilos.linea} />
      {items.map((i, n) => (
        <View key={`${n}-${i.descripcion}`} style={estilos.item}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Texto tamano={13.5} negrita numberOfLines={2}>{i.descripcion}</Texto>
            <Texto variante="chico" tamano={12}>{`${String(i.cantidad).replace(".", ",")} × ${pesos(i.precio_unitario)}`}</Texto>
          </View>
          <Texto tamano={13.5} negrita>{pesos(i.subtotal)}</Texto>
        </View>
      ))}
      <View style={estilos.linea} />
      <View style={estilos.item}>
        <Texto tamano={16} negrita>Total</Texto>
        <Texto tamano={18} negrita color={anulada ? Colores.textGray : Colores.primaryTeal}>{pesos(total)}</Texto>
      </View>
      <Texto variante="chico" tamano={12}>{[`Pago: ${textoMedioPago(medioPago)}`, cliente ? `Cliente: ${cliente}` : null, vendedor ? `Atendió: ${vendedor}` : null].filter(Boolean).join(" · ")}</Texto>
      <Texto variante="chico" tamano={11} centrado style={{ marginTop: 10 }}>Documento no válido como factura.</Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: { flex: 1, alignItems: "center", justifyContent: "center" },
  pildora: { alignSelf: "flex-start", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  camara: { marginTop: 14, height: 320, borderRadius: 18, overflow: "hidden", backgroundColor: Colores.brandNavy },
  sinCamara: { alignItems: "center", justifyContent: "center" },
  marco: { position: "absolute", left: "12%", right: "12%", top: "32%", bottom: "32%", borderWidth: 3, borderColor: Colores.white, borderRadius: 14 },
  comprobante: { marginTop: 14, padding: 16, borderRadius: 16, backgroundColor: Colores.white, borderWidth: 1, borderColor: Colores.dividerLight, borderStyle: "dashed" },
  linea: { height: 1, backgroundColor: Colores.dividerLight, marginVertical: 10 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
});
