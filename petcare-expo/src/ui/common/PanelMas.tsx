/*
 * El panel "Más" de la barra inferior del teléfono (recepción y veterinario): una tarjeta chica que se abre arriba de
 * la barra, a la derecha, con la cuenta (foto, nombre y modo) y las demás secciones (perfil, ventas, notificaciones,
 * cambiar de modo…) y al final cerrar sesión. Se cierra tocando afuera, con Escape o al elegir una opción.
 */
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Icono, type NombreIcono } from "./Icono";
import { useMargenes } from "./Margenes";
import { TarjetaCuenta } from "./ModoCuenta";
import { Colores, sombra, useTema } from "./tema";
import { Texto } from "./Texto";
import { ANCHO_COLUMNA, cursorTocable, estiloFoco, useFoco, useTeclaEscape } from "./Web";

export interface OpcionMas {
  clave: string;
  texto: string;
  icono: NombreIcono;
  /** Texto chico debajo (por ejemplo, cuántas notificaciones hay sin leer). */
  detalle?: string;
  /** Punto rojo de "hay algo para mirar". */
  punto?: boolean;
  accion: () => void;
}

/** Alto de las barras de abajo (BarraVet, BarraRecepcion), para abrir el panel justo arriba. */
const ALTO_BARRA = 80;

function Fila({ o, peligro, alElegir }: { o: OpcionMas; peligro?: boolean; alElegir: () => void }) {
  const foco = useFoco();
  const color = peligro ? Colores.dangerRed : Colores.brandNavy;
  return (
    <Pressable
      accessibilityRole="menuitem" accessibilityLabel={o.texto} testID={`mas-${o.clave}`} onPress={alElegir} {...foco.props}
      style={({ pressed }) => [estilos.fila, pressed ? estilos.filaPresionada : null, cursorTocable, estiloFoco(foco.enfocado)]}
    >
      <View style={[estilos.icono, { backgroundColor: peligro ? Colores.lightRed : Colores.lightTeal }]}>
        <Icono nombre={o.icono} tamano={20} color={peligro ? Colores.dangerRed : Colores.primaryTeal} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto peso="medium" tamano={15} color={color} numberOfLines={1}>{o.texto}</Texto>
        {o.detalle ? <Texto variante="chico" tamano={12} numberOfLines={1}>{o.detalle}</Texto> : null}
      </View>
      {o.punto ? <View accessibilityLabel="Hay algo sin leer" style={estilos.punto} /> : null}
    </Pressable>
  );
}

export function PanelMas({ visible, opciones, alCerrarSesion, alCerrar }: {
  visible: boolean; opciones: OpcionMas[]; alCerrarSesion: () => void; alCerrar: () => void;
}) {
  useTema();
  const margenes = useMargenes();
  useTeclaEscape(visible, alCerrar);
  if (!visible) return null;
  const elegir = (accion: () => void) => {
    alCerrar();
    accion();
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={alCerrar} statusBarTranslucent>
      <View style={estilos.velo}>
        <Pressable accessibilityLabel="Cerrar menú" style={StyleSheet.absoluteFill} onPress={alCerrar} />
        <View style={[estilos.columna, { paddingBottom: ALTO_BARRA + margenes.bottom + 10 }]} pointerEvents="box-none">
          <View style={[estilos.tarjeta, { backgroundColor: Colores.white }]} accessibilityViewIsModal accessibilityRole="menu">
            <View style={{ paddingHorizontal: 10, paddingTop: 4 }}><TarjetaCuenta /></View>
            {opciones.map((o) => <Fila key={o.clave} o={o} alElegir={() => elegir(o.accion)} />)}
            <View style={estilos.divisor} />
            <Fila o={{ clave: "cerrar-sesion", texto: "Cerrar sesión", icono: "salir", accion: alCerrarSesion }} peligro alElegir={() => elegir(alCerrarSesion)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  velo: { flex: 1, backgroundColor: "rgba(0,0,0,0.33)", alignItems: "center" },
  columna: { flex: 1, width: "100%", maxWidth: ANCHO_COLUMNA, alignItems: "flex-end", justifyContent: "flex-end", paddingRight: 14, paddingLeft: 14 },
  tarjeta: { width: 300, maxWidth: "100%", backgroundColor: Colores.white, borderRadius: 24, paddingVertical: 8, ...sombra(4) },
  fila: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 9 },
  filaPresionada: { backgroundColor: "#F2F4F4" },
  icono: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  punto: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colores.dangerRed },
  divisor: { height: 1, marginHorizontal: 16, marginVertical: 4, backgroundColor: Colores.dividerLight },
});
