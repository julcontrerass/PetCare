/*
 * En la ficha de la mascota del dueño: si está internada o en guardería, cómo está ahora (el estado del último
 * control con su color, hace cuánto y si va mejor o peor), el día de estadía, el alta prevista, las indicaciones, la
 * evolución y los últimos controles que cargó el veterinario; al tocar, todos. Las estadías anteriores quedan abajo,
 * cada una con su motivo y cuándo tuvo el alta. Se vuelve a pedir al servidor cada vez que se abre la ficha o
 * cambian los datos (por ejemplo, cuando llega el aviso de un control nuevo).
 */
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { InternacionDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Fechas } from "../../util/fechas";
import { Boton } from "../common/Boton";
import { HojaInferior } from "../common/HojaInferior";
import { Icono } from "../common/Icono";
import { diaDeEstadia, InternacionVista, textoTipoInternacion } from "../common/InternacionVista";
import { Texto } from "../common/Texto";
import { Colores, sombra } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { cursorTocable, estiloFoco, useFoco } from "../common/Web";

/** "Rex está en internación" / "Rex está en guardería". */
export function tituloInternacion(i: InternacionDto): string {
  return `${i.mascota} está en ${i.tipo === "guarderia" ? "guardería" : "internación"}`;
}

function FilaAnterior({ i, alTocar }: { i: InternacionDto; alTocar: () => void }) {
  const foco = useFoco();
  const dias = diaDeEstadia(i);
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`${textoTipoInternacion(i.tipo)}: ${i.motivo}`} onPress={alTocar} {...foco.props}
      style={[estilos.anterior, cursorTocable, estiloFoco(foco.enfocado)]}
    >
      <Icono nombre={i.tipo === "guarderia" ? "inicio" : "botiquin"} tamano={18} color={Colores.textGray} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto variante="cuerpo" tamano={14} numberOfLines={1}>{i.motivo}</Texto>
        <Texto variante="chico" tamano={12}>
          {`${textoTipoInternacion(i.tipo)} · ${dias === 1 ? "1 día" : `${dias} días`}${i.alta_at ? ` · alta ${Fechas.corta(Fechas.instante(i.alta_at).toLocalDate())}` : ""}`}
        </Texto>
      </View>
      <Icono nombre="chevronDerecha" tamano={18} color={Colores.textGray} />
    </Pressable>
  );
}

export function InternacionMascota({ mascotaId }: { mascotaId: string }) {
  const version = useDatos();
  const [lista, setLista] = useState<InternacionDto[]>([]);
  const [verTodo, setVerTodo] = useState<InternacionDto | null>(null);
  useEffect(() => {
    let vigente = true;
    Servicios.fuente.internacionesDeMascota(mascotaId).then((l) => { if (vigente) setLista(l); }, () => {});
    return () => { vigente = false; };
  }, [mascotaId, version]);

  const abierta = lista.find((i) => i.alta_at == null) ?? null;
  const anteriores = lista.filter((i) => i.alta_at != null).sort((a, b) => b.ingreso_at.localeCompare(a.ingreso_at));
  if (!abierta && anteriores.length === 0) return null;

  return (
    <View style={[estilos.tarjeta, abierta ? estilos.tarjetaAbierta : null]}>
      {abierta ? (
        <>
          <View style={estilos.encabezado}>
            <Icono nombre={abierta.tipo === "guarderia" ? "inicio" : "botiquin"} tamano={20} color={Colores.primaryTeal} />
            <Texto tamano={16} negrita accessibilityRole="header" style={{ flex: 1 }}>{tituloInternacion(abierta)}</Texto>
          </View>
          <View style={{ marginTop: 10 }}><InternacionVista i={abierta} maximoControles={3} /></View>
          {abierta.controles.length > 3 ? (
            <Boton titulo="Ver todos los controles" variante="secundario" alto={44} estilo={{ marginTop: 10 }} onPress={() => setVerTodo(abierta)} />
          ) : null}
          <Texto variante="chico" tamano={12} style={{ marginTop: 10 }}>Te avisamos cada vez que el veterinario carga un control y cuando le da el alta.</Texto>
        </>
      ) : null}
      {anteriores.length > 0 ? (
        <View style={abierta ? estilos.separado : null}>
          <Texto variante="etiqueta" tamano={13}>{anteriores.length === 1 ? "Estadía anterior" : `Estadías anteriores (${anteriores.length})`}</Texto>
          {anteriores.slice(0, 3).map((i) => <FilaAnterior key={i.id} i={i} alTocar={() => setVerTodo(i)} />)}
          {anteriores.length > 3 ? <Texto variante="chico" tamano={12}>{`Y ${anteriores.length - 3} más`}</Texto> : null}
        </View>
      ) : null}
      {verTodo ? (
        <HojaInferior visible alCerrar={() => setVerTodo(null)}>
          <Texto variante="titulo" tamano={20} accessibilityRole="header">{`${textoTipoInternacion(verTodo.tipo)} de ${verTodo.mascota}`}</Texto>
          <View style={{ marginTop: 12 }}><InternacionVista i={verTodo} /></View>
          <Boton titulo="Cerrar" variante="texto" alto={44} estilo={{ marginTop: 8 }} onPress={() => setVerTodo(null)} />
        </HojaInferior>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  tarjeta: { marginTop: 16, padding: 16, borderRadius: 20, backgroundColor: Colores.white, borderWidth: 1, borderColor: Colores.lightTeal, ...sombra(1) },
  tarjetaAbierta: { borderColor: Colores.primaryTeal },
  encabezado: { flexDirection: "row", alignItems: "center", gap: 8 },
  separado: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colores.dividerLight },
  anterior: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderRadius: 10 },
});
