/*
 * Una internación o estadía en guardería tal como la ven el veterinario y el dueño: desde cuándo, por qué, quién la
 * atiende, las indicaciones y cada control (cómo está, temperatura, frecuencias, si comió, medicación y nota), el más
 * nuevo primero. Si ya tuvo el alta, cuándo y con qué indicación.
 */
import { StyleSheet, View } from "react-native";
import type { ControlInternacionDto, EstadoGeneralInternacion, InternacionDto } from "../../data/remoto/dtos";
import { Fechas } from "../../util/fechas";
import { Chip, type TonoChip } from "./Chip";
import { Icono } from "./Icono";
import { Texto } from "./Texto";
import { Colores } from "./tema";

export const ESTADO_GENERAL: Record<EstadoGeneralInternacion, { texto: string; tono: TonoChip }> = {
  mejor: { texto: "Mejor", tono: "ok" },
  estable: { texto: "Estable", tono: "info" },
  peor: { texto: "Peor", tono: "aviso" },
  critico: { texto: "Crítico", tono: "peligro" },
};

const COMIO = { si: "Comió", poco: "Comió poco", no: "No comió" } as const;

export function textoTipoInternacion(tipo: InternacionDto["tipo"]): string {
  return tipo === "guarderia" ? "Guardería" : "Internación";
}

/** "Desde hoy 10:30", "Desde hace 2 días"... */
export function textoDesde(i: InternacionDto): string {
  const momento = Fechas.instante(i.ingreso_at);
  const hace = Fechas.haceTexto(i.ingreso_at);
  return `Ingresó ${hace.toLowerCase()} · ${Fechas.corta(momento.toLocalDate())} ${String(momento.hour).padStart(2, "0")}:${String(momento.minute).padStart(2, "0")}`;
}

/** Las mediciones de un control en una línea: "38,5 °C · FC 110 · FR 24 · Comió poco". */
export function medicionesDe(c: ControlInternacionDto): string {
  return [
    c.temperatura != null ? `${String(c.temperatura).replace(".", ",")} °C` : null,
    c.frecuencia_cardiaca != null ? `FC ${c.frecuencia_cardiaca}` : null,
    c.frecuencia_respiratoria != null ? `FR ${c.frecuencia_respiratoria}` : null,
    c.comio ? COMIO[c.comio] : null,
  ].filter(Boolean).join(" · ");
}

export function FilaControl({ c, ultimo }: { c: ControlInternacionDto; ultimo: boolean }) {
  const e = ESTADO_GENERAL[c.estado_general];
  const mediciones = medicionesDe(c);
  return (
    <View style={estilos.control}>
      <View style={estilos.columna}>
        <View style={estilos.punto} />
        {ultimo ? null : <View style={estilos.linea} />}
      </View>
      <View style={{ flex: 1, paddingBottom: ultimo ? 0 : 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Texto variante="chico" tamano={12.5}>{`${Fechas.haceTexto(c.registrado_at)}${c.registrado_por ? ` · ${c.registrado_por}` : ""}`}</Texto>
          <Chip texto={e.texto} tono={e.tono} />
        </View>
        {mediciones ? <Texto variante="cuerpo" tamano={14} style={{ marginTop: 4 }}>{mediciones}</Texto> : null}
        {c.medicacion ? <Texto variante="cuerpo" tamano={13.5} color={Colores.tealDark}>{`Medicación: ${c.medicacion}`}</Texto> : null}
        {c.nota ? <Texto variante="cuerpo" tamano={13.5}>{c.nota}</Texto> : null}
      </View>
    </View>
  );
}

export function InternacionVista({ i, maximoControles }: { i: InternacionDto; maximoControles?: number }) {
  const controles = maximoControles != null ? i.controles.slice(0, maximoControles) : i.controles;
  const ultimo = i.controles[0] ?? null;
  return (
    <View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <Chip texto={textoTipoInternacion(i.tipo)} tono="info" icono={i.tipo === "guarderia" ? "inicio" : "botiquin"} />
        {i.alta_at ? <Chip texto="Con alta" tono="ok" /> : ultimo ? <Chip texto={ESTADO_GENERAL[ultimo.estado_general].texto} tono={ESTADO_GENERAL[ultimo.estado_general].tono} /> : null}
      </View>
      <Texto variante="cuerpo" peso="bold" style={{ marginTop: 8 }}>{i.motivo}</Texto>
      <Texto variante="chico" tamano={12.5}>
        {[textoDesde(i), i.veterinario ? `Atiende ${i.veterinario}` : null, i.lugar].filter(Boolean).join("\n")}
      </Texto>
      {i.alta_prevista && !i.alta_at ? (
        <Texto variante="chico" tamano={12.5}>{`Alta prevista: ${Fechas.corta(Fechas.iso(i.alta_prevista) ?? Fechas.instante(i.alta_prevista).toLocalDate())}`}</Texto>
      ) : null}
      {i.indicaciones ? (
        <View style={estilos.indicaciones}>
          <Texto variante="etiqueta" tamano={12.5}>Indicaciones</Texto>
          <Texto variante="cuerpo" tamano={13.5}>{i.indicaciones}</Texto>
        </View>
      ) : null}
      {i.alta_at ? (
        <View style={[estilos.indicaciones, { backgroundColor: Colores.lightGreen }]}>
          <Texto variante="etiqueta" tamano={12.5}>{`Alta ${Fechas.haceTexto(i.alta_at).toLowerCase()}`}</Texto>
          {i.nota_alta ? <Texto variante="cuerpo" tamano={13.5}>{i.nota_alta}</Texto> : null}
        </View>
      ) : null}
      <Texto variante="titulo" tamano={15} style={{ marginTop: 14, marginBottom: 8 }}>
        {i.controles.length === 0 ? "Todavía no hay controles" : i.controles.length === 1 ? "1 control" : `${i.controles.length} controles`}
      </Texto>
      {controles.map((c, n) => <FilaControl key={c.id} c={c} ultimo={n === controles.length - 1} />)}
      {controles.length < i.controles.length ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
          <Icono nombre="historial" tamano={16} color={Colores.textGray} />
          <Texto variante="chico" tamano={12.5}>{`Y ${i.controles.length - controles.length} anteriores`}</Texto>
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  control: { flexDirection: "row", gap: 10 },
  columna: { width: 14, alignItems: "center" },
  punto: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colores.primaryTeal, marginTop: 4 },
  linea: { flex: 1, width: 2, backgroundColor: Colores.dividerColor, marginTop: 2 },
  indicaciones: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: Colores.lightTeal },
});
