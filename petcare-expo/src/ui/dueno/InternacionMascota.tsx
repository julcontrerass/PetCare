/*
 * En la ficha de la mascota del dueño: si está internada o en guardería, cómo sigue (los últimos controles que cargó
 * el veterinario) y, al tocar, todos; si ya tuvo el alta, cuántas estadías anteriores hay. Se vuelve a pedir al
 * servidor cada vez que se abre la ficha.
 */
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { InternacionDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Boton } from "../common/Boton";
import { HojaInferior } from "../common/HojaInferior";
import { InternacionVista, textoTipoInternacion } from "../common/InternacionVista";
import { Texto } from "../common/Texto";
import { Colores, sombra } from "../common/tema";

export function InternacionMascota({ mascotaId }: { mascotaId: string }) {
  const [lista, setLista] = useState<InternacionDto[]>([]);
  const [verTodo, setVerTodo] = useState<InternacionDto | null>(null);
  useEffect(() => {
    let vigente = true;
    Servicios.fuente.internacionesDeMascota(mascotaId).then((l) => { if (vigente) setLista(l); }, () => {});
    return () => { vigente = false; };
  }, [mascotaId]);

  const abierta = lista.find((i) => i.alta_at == null) ?? null;
  const anteriores = lista.filter((i) => i.alta_at != null);
  if (!abierta && anteriores.length === 0) return null;

  return (
    <View style={estilos.tarjeta}>
      {abierta ? (
        <>
          <Texto tamano={16} negrita accessibilityRole="header">{abierta.tipo === "guarderia" ? "En guardería" : "Internado/a"}</Texto>
          <View style={{ marginTop: 8 }}><InternacionVista i={abierta} maximoControles={3} /></View>
          {abierta.controles.length > 3 ? (
            <Boton titulo="Ver todos los controles" variante="secundario" alto={44} estilo={{ marginTop: 10 }} onPress={() => setVerTodo(abierta)} />
          ) : null}
        </>
      ) : null}
      {anteriores.length > 0 ? (
        <Boton
          titulo={anteriores.length === 1 ? `1 ${textoTipoInternacion(anteriores[0].tipo).toLowerCase()} anterior` : `${anteriores.length} estadías anteriores`}
          variante="texto" icono="historial" alto={40} estilo={{ marginTop: abierta ? 6 : 0 }} onPress={() => setVerTodo(anteriores[0])}
        />
      ) : null}
      {verTodo ? (
        <HojaInferior visible alCerrar={() => setVerTodo(null)}>
          <Texto variante="titulo" tamano={20} accessibilityRole="header">{`${textoTipoInternacion(verTodo.tipo)} de ${verTodo.mascota}`}</Texto>
          {(verTodo.alta_at ? anteriores : [verTodo]).map((i) => (
            <View key={i.id} style={{ marginTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight }}>
              <InternacionVista i={i} />
            </View>
          ))}
          <Boton titulo="Cerrar" variante="texto" alto={44} onPress={() => setVerTodo(null)} />
        </HojaInferior>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  tarjeta: { marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: Colores.white, borderWidth: 1, borderColor: Colores.lightTeal, ...sombra(1) },
});
