/*
 * En el inicio del dueño: una tarjeta por cada mascota suya que está internada o en guardería, con cómo está (el
 * estado del último control con su color), el día de estadía y hace cuánto fue el último control. Al tocarla abre la
 * ficha de la mascota, donde están los controles. Si ninguna está ingresada no muestra nada.
 */
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { DuenoRepo } from "../../data/repositorio/duenoRepo";
import type { InternacionDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Fechas } from "../../util/fechas";
import { Avatar } from "../common/Avatar";
import { Chip } from "../common/Chip";
import { Icono } from "../common/Icono";
import { COLOR_ESTADO, diaDeEstadia, ESTADO_GENERAL, textoAltaPrevista } from "../common/InternacionVista";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { tituloInternacion } from "./InternacionMascota";
import { NavDueno } from "./navegacionDueno";

export function InternacionesEnCurso() {
  const version = useDatos();
  const ids = DuenoRepo.mascotas.map((m) => m.id).join(",");
  const [abiertas, setAbiertas] = useState<InternacionDto[]>([]);
  useEffect(() => {
    let vigente = true;
    const mascotas = ids ? ids.split(",") : [];
    Promise.all(mascotas.map((id) => Servicios.fuente.internacionesDeMascota(id).catch(() => [] as InternacionDto[])))
      .then((listas) => { if (vigente) setAbiertas(listas.flat().filter((i) => i.alta_at == null)); });
    return () => { vigente = false; };
  }, [ids, version]);

  if (abiertas.length === 0) return null;
  return (
    <View style={{ marginTop: 14, gap: 10 }}>
      {abiertas.map((i) => {
        const ultimo = i.controles[0] ?? null;
        const color = COLOR_ESTADO[ultimo ? ultimo.estado_general : "sinControl"];
        const mascota = DuenoRepo.mascotas.find((m) => m.id === i.mascota_id);
        const alta = textoAltaPrevista(i);
        const detalle = [
          `Día ${diaDeEstadia(i)}`,
          ultimo ? `último control ${Fechas.haceTexto(ultimo.registrado_at).toLowerCase()}` : "todavía sin controles",
          alta?.texto.toLowerCase(),
        ].filter(Boolean).join(" · ");
        return (
          <Tarjeta key={i.id} relleno={0} estilo={{ overflow: "hidden" }} accessibilityLabel={`${tituloInternacion(i)}. ${detalle}`}
            onPress={mascota ? () => NavDueno.irADetalleMascota(mascota) : undefined}
          >
            <View style={estilos.fila}>
              <View style={[estilos.franja, { backgroundColor: color.fuerte }]} />
              <View style={estilos.contenido}>
                <Avatar nombre={i.mascota} fotoPath={i.foto_path} tamano={44} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Texto variante="cuerpo" tamano={15} negrita numberOfLines={1}>{tituloInternacion(i)}</Texto>
                  <Texto variante="chico" tamano={12.5} numberOfLines={2}>{detalle}</Texto>
                </View>
                {ultimo ? <Chip texto={ESTADO_GENERAL[ultimo.estado_general].texto} tono={ESTADO_GENERAL[ultimo.estado_general].tono} /> : null}
                {mascota ? <Icono nombre="chevronDerecha" tamano={20} color={Colores.textGray} /> : null}
              </View>
            </View>
          </Tarjeta>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: "row" },
  franja: { width: 5 },
  contenido: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
});
