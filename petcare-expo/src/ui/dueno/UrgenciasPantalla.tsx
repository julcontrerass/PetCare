/*
 * Urgencias: las veterinarias y consultorios que están atendiendo ahora según su horario, los más cercanos primero
 * (con la ubicación del teléfono, que se pide al abrir y no se guarda), con botones para llamar y para ir (Google Maps).
 * El horario no sabe de feriados ni de agendas bloqueadas: por eso se pide llamar antes de ir.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { DuenoRepo, type LugarDeUrgencia } from "../../data/repositorio/duenoRepo";
import { Servicios } from "../../data/servicios";
import { Ubicacion } from "../../data/ubicacion";
import { textoDistancia, type Punto } from "../../util/geo";
import { Boton } from "../common/Boton";
import { Chip } from "../common/Chip";
import { abrir, llamar } from "../common/Contacto";
import { EstadoVacio } from "../common/EstadoVacio";
import { LogoVeterinaria } from "../common/LogoVeterinaria";
import { PantallaBase } from "../common/PantallaBase";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { Icono } from "../common/Icono";
import { useDatos } from "../common/useDatos";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { NavDueno } from "./navegacionDueno";

function comoLlegar(destino: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}`;
}

function TarjetaUrgencia({ l }: { l: LugarDeUrgencia }) {
  return (
    <Tarjeta relleno={14} estilo={{ marginTop: 10 }}>
      <View style={estilos.cabecera}>
        {l.esVeterinaria ? (
          <LogoVeterinaria logoPath={l.logoPath} nombre={l.nombre} tamano={44} />
        ) : (
          <View style={estilos.consultorio}><Icono nombre="sede" tamano={22} color={Colores.primaryTeal} /></View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto variante="cuerpo" peso="bold" numberOfLines={1}>{l.nombre}</Texto>
          <Texto variante="chico" tamano={12.5} numberOfLines={2}>
            {[l.distanciaKm != null ? textoDistancia(l.distanciaKm) : null, l.direccion].filter(Boolean).join(" · ")}
          </Texto>
          <Chip texto={l.estado} tono={l.abierto ? "ok" : "neutro"} estilo={{ alignSelf: "flex-start", marginTop: 6 }} />
        </View>
      </View>
      <View style={estilos.acciones}>
        <Boton
          titulo="Llamar" icono="telefono" alto={44} estilo={{ flex: 1 }} deshabilitado={!l.telefono}
          accessibilityLabel={`Llamar a ${l.nombre}`}
          onPress={() => void abrir(l.telefono ? llamar(l.telefono) : null, "No tiene un teléfono cargado.")}
        />
        <Boton
          titulo="Cómo llegar" icono="mapa" variante="secundario" alto={44} estilo={{ flex: 1 }} deshabilitado={!l.destino}
          accessibilityLabel={`Cómo llegar a ${l.nombre}`}
          onPress={() => void abrir(l.destino ? comoLlegar(l.destino) : null, "No tiene una dirección cargada.")}
        />
      </View>
    </Tarjeta>
  );
}

export default function UrgenciasPantalla() {
  useSesionRequerida();
  useDatos();
  const [origen, setOrigen] = useState<Punto | null>(null);
  const [ubicando, setUbicando] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [soloAbiertas, setSoloAbiertas] = useState(true);

  useEffect(() => {
    let vigente = true;
    // Con las veterinarias cargadas se redibuja: nombre, logo y teléfono de cada una
    void DuenoRepo.cargarVeterinarias().then(() => Servicios.avisarCambio());
    void Ubicacion.actual().then((r) => {
      if (!vigente) return;
      setUbicando(false);
      if ("punto" in r) setOrigen(r.punto);
      else setAviso(r.error === "sin_permiso" ? "Sin permiso para usar tu ubicación: no se ordenan por cercanía." : "No pudimos saber dónde estás: no se ordenan por cercanía.");
    });
    return () => { vigente = false; };
  }, []);

  const todos = DuenoRepo.lugaresDeUrgencia(origen);
  const abiertos = todos.filter((l) => l.abierto).length;
  const lista = soloAbiertas ? todos.filter((l) => l.abierto) : todos;

  return (
    <PantallaBase titulo="Urgencias" subtitulo={abiertos === 1 ? "1 abierta ahora" : `${abiertos} abiertas ahora`} alVolver={() => NavDueno.irAHome()}>
      <Tarjeta relleno={14} estilo={estilos.aviso}>
        <Texto variante="cuerpo" tamano={13.5}>
          El horario es el que cargó cada veterinaria. Llamá antes de ir para confirmar que te pueden atender.
        </Texto>
      </Tarjeta>
      <View style={estilos.filtros}>
        <Chip texto="Abiertas ahora" tono={soloAbiertas ? "seleccionado" : "sinSeleccionar"} onPress={() => setSoloAbiertas(true)} />
        <Chip texto="Todas" tono={soloAbiertas ? "sinSeleccionar" : "seleccionado"} onPress={() => setSoloAbiertas(false)} />
        {ubicando ? <ActivityIndicator color={Colores.primaryTeal} accessibilityLabel="Buscando tu ubicación" /> : null}
      </View>
      {aviso ? <Texto variante="chico" tamano={12.5} style={{ marginTop: 8 }}>{aviso}</Texto> : null}
      {lista.length === 0 ? (
        <EstadoVacio
          icono="reloj" estilo={{ marginTop: 14 }}
          titulo={soloAbiertas ? "No hay veterinarias abiertas ahora" : "Todavía no hay veterinarias"}
          mensaje={soloAbiertas ? "Mirá todas para ver cuándo abren y llamarlas." : "Cuando haya veterinarias en PetCare las vas a ver acá."}
          textoBoton={soloAbiertas ? "Ver todas" : undefined} alBoton={soloAbiertas ? () => setSoloAbiertas(false) : undefined}
        />
      ) : lista.map((l) => <TarjetaUrgencia key={l.clave} l={l} />)}
    </PantallaBase>
  );
}

const estilos = StyleSheet.create({
  aviso: { marginTop: 6, backgroundColor: Colores.lightOrange },
  filtros: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  cabecera: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  consultorio: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colores.lightTeal, alignItems: "center", justifyContent: "center" },
  acciones: { flexDirection: "row", gap: 10, marginTop: 12 },
});
