/*
 * Marcar en el mapa dónde está un lugar de atención: se busca la dirección escrita en Google y se confirma el pin. El
 * pin queda fijo en el centro del mapa; tocar otro punto del mapa lo lleva ahí (para la puerta exacta). La ubicación
 * sirve para mostrarles a los dueños lo más cercano. Si la búsqueda no está configurada se puede guardar igual.
 */
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import type { UbicacionEncontradaDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { puntoTocado, type Punto } from "../../util/geo";
import { Boton } from "./Boton";
import { Icono } from "./Icono";
import { Texto } from "./Texto";
import { Colores } from "./tema";
import { cursorTocable } from "./Web";

/** El mapa que manda ubicar-direccion: 640x360 puntos a zoom 17. */
const ANCHO_MAPA = 640;
const ALTO_MAPA = 360;
const ZOOM_MAPA = 17;

type Paso =
  | { tipo: "quieto"; aviso?: string }
  | { tipo: "buscando" }
  | { tipo: "eligiendo"; opciones: UbicacionEncontradaDto[] }
  | { tipo: "mapa"; centro: Punto; imagen: string | null };

export function MarcarEnMapa({ direccion, ubicacion, alCambiar }: {
  direccion: string;
  ubicacion: Punto | null;
  alCambiar: (p: Punto | null) => void;
}) {
  const [paso, setPaso] = useState<Paso>({ tipo: "quieto" });
  const [ancho, setAncho] = useState(0);
  const alto = (ancho * ALTO_MAPA) / ANCHO_MAPA;

  const mostrarMapa = async (centro: Punto) => {
    setPaso({ tipo: "mapa", centro, imagen: null });
    try {
      const imagen = await Servicios.fuente.mapaUbicacion(centro.latitud, centro.longitud);
      setPaso((p) => (p.tipo === "mapa" && p.centro === centro ? { ...p, imagen } : p));
    } catch {
      setPaso({ tipo: "quieto", aviso: "No pudimos cargar el mapa. Probá de nuevo." });
    }
  };

  const buscar = async () => {
    if (ubicacion) return void mostrarMapa(ubicacion);
    setPaso({ tipo: "buscando" });
    try {
      const encontradas = await Servicios.fuente.ubicarDireccion(direccion.trim());
      if (encontradas == null) return setPaso({ tipo: "quieto", aviso: "La búsqueda en el mapa todavía no está activada. Podés guardar el lugar igual." });
      if (encontradas.length === 0) return setPaso({ tipo: "quieto", aviso: "No encontramos esa dirección. Revisá la calle, el número y la localidad." });
      if (encontradas.length === 1) return void mostrarMapa(encontradas[0]);
      setPaso({ tipo: "eligiendo", opciones: encontradas });
    } catch {
      setPaso({ tipo: "quieto", aviso: "No pudimos buscar la dirección. Probá de nuevo." });
    }
  };

  const tocarMapa = (e: GestureResponderEvent) => {
    if (paso.tipo !== "mapa" || ancho === 0) return;
    const escala = ANCHO_MAPA / ancho;
    const dx = (e.nativeEvent.locationX - ancho / 2) * escala;
    const dy = (e.nativeEvent.locationY - alto / 2) * escala;
    void mostrarMapa(puntoTocado(paso.centro, dx, dy, ZOOM_MAPA));
  };

  if (paso.tipo === "mapa") {
    return (
      <View style={estilos.caja}>
        <Texto variante="chico" tamano={12.5}>Tocá el mapa donde está la entrada para mover el pin.</Texto>
        <View style={estilos.mapa} onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
          <Pressable
            accessibilityRole="button" accessibilityLabel="Mapa: tocá para mover el pin" onPress={tocarMapa}
            style={[{ width: "100%", height: alto }, cursorTocable]}
          >
            {paso.imagen ? (
              <Image source={{ uri: paso.imagen }} style={{ width: "100%", height: alto }} resizeMode="cover" accessibilityIgnoresInvertColors />
            ) : (
              <View style={[estilos.cargandoMapa, { height: alto }]}><ActivityIndicator color={Colores.primaryTeal} /></View>
            )}
            <View pointerEvents="none" style={[estilos.pin, { top: alto / 2 - 34, left: ancho / 2 - 17 }]}>
              <Icono nombre="ubicacion" tamano={34} color={Colores.dangerRed} />
            </View>
          </Pressable>
        </View>
        <Boton titulo="Confirmar ubicación" alto={46} estilo={{ marginTop: 10 }} onPress={() => { alCambiar(paso.centro); setPaso({ tipo: "quieto" }); }} />
        <Boton titulo="Cancelar" variante="texto" alto={40} onPress={() => setPaso({ tipo: "quieto" })} />
      </View>
    );
  }

  if (paso.tipo === "eligiendo") {
    return (
      <View style={estilos.caja}>
        <Texto variante="cuerpo" peso="bold">¿Cuál es la dirección?</Texto>
        {paso.opciones.map((o) => (
          <Pressable key={`${o.latitud},${o.longitud}`} accessibilityRole="button" accessibilityLabel={o.direccion} onPress={() => void mostrarMapa(o)} style={[estilos.opcion, cursorTocable]}>
            <Icono nombre="ubicacion" tamano={20} color={Colores.primaryTeal} />
            <Texto variante="cuerpo" tamano={14} style={{ flex: 1 }}>{o.direccion}</Texto>
          </Pressable>
        ))}
        <Boton titulo="Cancelar" variante="texto" alto={40} onPress={() => setPaso({ tipo: "quieto" })} />
      </View>
    );
  }

  const sinDireccion = direccion.trim().length < 5;
  return (
    <View style={estilos.fila}>
      <Icono nombre="ubicacion" tamano={22} color={ubicacion ? Colores.primaryTeal : Colores.textGray} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto variante="cuerpo" tamano={14} peso="bold">{ubicacion ? "Marcada en el mapa" : "Sin marcar en el mapa"}</Texto>
        <Texto variante="chico" tamano={12.5} color={paso.tipo === "quieto" && paso.aviso ? Colores.dangerRed : undefined}>
          {paso.tipo === "quieto" && paso.aviso
            ? paso.aviso
            : ubicacion ? "Los dueños la ven ordenada por cercanía." : sinDireccion ? "Escribí la dirección para marcarla." : "Así los dueños cerca te encuentran primero."}
        </Texto>
      </View>
      {paso.tipo === "buscando" ? (
        <ActivityIndicator color={Colores.primaryTeal} />
      ) : (
        <Pressable
          accessibilityRole="button" accessibilityLabel={ubicacion ? "Ver o mover el pin" : "Marcar en el mapa"} accessibilityState={{ disabled: sinDireccion && !ubicacion }}
          disabled={sinDireccion && !ubicacion} onPress={() => void buscar()} style={[estilos.accion, cursorTocable, sinDireccion && !ubicacion ? { opacity: 0.45 } : null]}
        >
          <Texto variante="etiqueta" tamano={13} color={Colores.primaryTeal}>{ubicacion ? "Ver o mover" : "Marcar en el mapa"}</Texto>
        </Pressable>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, padding: 12, borderRadius: 16, backgroundColor: Colores.lightTeal },
  accion: { paddingHorizontal: 8, minHeight: 36, justifyContent: "center" },
  caja: { marginTop: 10, padding: 12, borderRadius: 16, backgroundColor: Colores.lightTeal },
  mapa: { marginTop: 8, borderRadius: 14, overflow: "hidden", backgroundColor: Colores.white },
  cargandoMapa: { alignItems: "center", justifyContent: "center" },
  pin: { position: "absolute" },
  opcion: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
});
