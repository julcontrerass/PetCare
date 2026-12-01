/**
 * Menú lateral del formato de escritorio (web ancha): reemplaza la barra inferior del teléfono en los tres roles.
 * Arriba el logo, el modo en que está la cuenta (dueño, veterinario, recepción, administrador) y la acción principal;
 * después las secciones y, separadas, las opciones secundarias; al pie, la cuenta (foto, nombre y rol) y cerrar
 * sesión. La sección actual se marca con un fondo y una barra a la izquierda.
 */
import { useRef } from "react";
import type { ReactNode } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Icono, type NombreIcono } from "./Icono";
import { Insignia } from "./Insignia";
import { useMargenes } from "./Margenes";
import { Colores, Tema, sombra, useTema, FONDO_LOGO_OSCURO } from "./tema";
import { Texto } from "./Texto";
import { ANCHO_MENU_LATERAL, cursorTocable, estiloFoco, useEscritorio, useFoco } from "./Web";
import { InsigniaModo, TarjetaCuenta } from "./ModoCuenta";

const LOGO = require("../../../assets/images/logo_petcare.png") as number;

export interface ItemMenuLateral {
  clave: string;
  texto: string;
  icono: NombreIcono;
  activo?: boolean;
  /** Contador rojo junto al ícono (0 = no se dibuja). */
  insignia?: number;
  /** Punto rojo de "hay algo sin leer". */
  punto?: boolean;
  alTocar: () => void;
}

export interface MenuLateralProps {
  /** Lo que va arriba en lugar del logo de PetCare (la vista de una veterinaria muestra su logo y su nombre). */
  marca?: ReactNode;
  /** Botón destacado debajo del logo (Agendar evento, Agregar consulta). */
  principal?: { texto: string; icono: NombreIcono; alTocar: () => void };
  /** Las secciones (equivalen a las pestañas del teléfono). */
  secciones: ItemMenuLateral[];
  /** Opciones secundarias, debajo de un separador. */
  otras?: ItemMenuLateral[];
  alCerrarSesion?: () => void;
}

function Item({ item, peligro }: { item: ItemMenuLateral; peligro?: boolean }) {
  useTema();
  const foco = useFoco();
  const activo = !!item.activo;
  const color = peligro ? Colores.dangerRed : activo ? Colores.primaryTeal : Colores.brandNavy;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={item.texto}
      accessibilityState={{ selected: activo }}
      testID={`menu-${item.clave}`}
      onPress={item.alTocar}
      {...foco.props}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        estilos.item,
        activo
          ? [estilos.itemActivo, { backgroundColor: Colores.lightTeal }]
          : hovered || pressed
            ? [{ backgroundColor: Tema.oscuro() ? "#355064" : "#F2F4F4" }]
            : null,
        cursorTocable,
        estiloFoco(foco.enfocado),
      ]}
    >
      {activo ? <View style={estilos.barraActiva} /> : null}
      <View>
        <Icono nombre={item.icono} tamano={22} color={color} />
        <Insignia cantidad={item.insignia ?? 0} estilo={estilos.insignia} />
      </View>
      <Texto peso={activo ? "bold" : "medium"} tamano={15} color={color} numberOfLines={1} style={estilos.textoItem}>
        {item.texto}
      </Texto>
      {item.punto ? <View accessibilityLabel="Hay notificaciones sin leer" style={estilos.punto} /> : null}
    </Pressable>
  );
}

function BotonPrincipal({ texto, icono, alTocar }: NonNullable<MenuLateralProps["principal"]>) {
  const foco = useFoco();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={texto}
      onPress={alTocar}
      {...foco.props}
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        estilos.principal,
        hovered || pressed ? estilos.principalEncima : null,
        cursorTocable,
        estiloFoco(foco.enfocado),
      ]}
    >
      <Icono nombre={icono} tamano={22} color={Colores.white} />
      <Texto peso="bold" tamano={15} color={Colores.white} style={estilos.textoPrincipal}>{texto}</Texto>
    </Pressable>
  );
}

export function MenuLateral({ marca, principal, secciones, otras, alCerrarSesion }: MenuLateralProps) {
  useTema();
  const margenes = useMargenes();
  return (
    <View
      accessibilityRole="navigation"
      testID="menu-lateral"
      style={[estilos.menu, { paddingTop: 24 + margenes.top, paddingBottom: 16 + margenes.bottom, backgroundColor: Colores.white }]}
    >
      {marca ? (
        <View style={estilos.marca}>{marca}</View>
      ) : (
        <Image source={LOGO} resizeMode="contain" accessibilityLabel="Logo de PetCare" style={[estilos.logo, Tema.oscuro() ? estilos.logoOscuro : null]} />
      )}
      <InsigniaModo grande estilo={estilos.modo} />
      {principal ? <BotonPrincipal {...principal} /> : null}
      <ScrollView style={estilos.lista} contentContainerStyle={estilos.listaContenido} showsVerticalScrollIndicator={false}>
        {secciones.map((s) => (
          <Item key={s.clave} item={s} />
        ))}
        {otras && otras.length > 0 ? (
          <>
            <View style={estilos.divisor} />
            {otras.map((s) => (
              <Item key={s.clave} item={s} />
            ))}
          </>
        ) : null}
      </ScrollView>
      <TarjetaCuenta />
      {alCerrarSesion ? (
        <Item item={{ clave: "cerrar-sesion", texto: "Cerrar sesión", icono: "salir", alTocar: alCerrarSesion }} peligro />
      ) : null}
    </View>
  );
}

/**
 * La sección del menú que se marca. [seccion] es la de la ruta; si es una pantalla que se abre encima ([esPestana]
 * false, como la ficha de un paciente o un turno), queda marcada la última pestaña en la que se estuvo.
 */
export function useSeccionMarcada(seccion: string, esPestana: boolean, inicial: string): string {
  const ultima = useRef(inicial);
  if (esPestana) ultima.current = seccion;
  return esPestana ? seccion : ultima.current;
}

/**
 * Marco de un rol: en escritorio pone [menu] a la izquierda y el resto ([children], la pila de pantallas) al lado;
 * en el teléfono devuelve [children] solo, sin cambios.
 */
export function MarcoConMenu({ menu, children }: { menu: ReactNode; children: ReactNode }) {
  const escritorio = useEscritorio();
  if (!escritorio) return <>{children}</>;
  return (
    <View style={estilos.marco}>
      {menu}
      <View style={estilos.marcoContenido}>{children}</View>
    </View>
  );
}

const estilos = StyleSheet.create({
  marco: { flex: 1, flexDirection: "row", backgroundColor: Colores.loginBg },
  marcoContenido: { flex: 1, minWidth: 0 },
  menu: {
    width: ANCHO_MENU_LATERAL,
    paddingHorizontal: 16,
    backgroundColor: Colores.white,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    ...sombra(3),
  },
  // Alto explícito: en la web `aspectRatio` con `width` deja la imagen con su alto natural
  logo: { width: 130, height: (130 * 648) / 840, alignSelf: "center", marginBottom: 20 },
  logoOscuro: { backgroundColor: FONDO_LOGO_OSCURO, borderRadius: 16 },
  marca: { marginBottom: 16, paddingHorizontal: 4 },
  principal: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: Colores.primaryTeal,
    marginBottom: 16,
    ...sombra(2),
  },
  principalEncima: { opacity: 0.9 },
  textoPrincipal: { marginLeft: 8 },
  lista: { flex: 1 },
  listaContenido: { paddingBottom: 8 },
  item: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 12, borderRadius: 12, marginBottom: 2 },
  itemActivo: { backgroundColor: Colores.lightTeal },
  barraActiva: { position: "absolute", left: 0, top: 10, bottom: 10, width: 4, borderRadius: 2, backgroundColor: Colores.primaryTeal },
  modo: { alignSelf: "center", marginTop: -8, marginBottom: 16 },
  itemEncima: { backgroundColor: "#F2F4F4" },
  textoItem: { flex: 1, marginLeft: 12 },
  insignia: { position: "absolute", top: -8, right: -12 },
  punto: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colores.dangerRed },
  divisor: { height: 1, marginVertical: 10, marginHorizontal: 4, backgroundColor: Colores.dividerLight },
});
