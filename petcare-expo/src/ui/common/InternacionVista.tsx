/*
 * Una internación o estadía en guardería tal como la ven el veterinario y el dueño: arriba cómo está ahora (el estado
 * del último control, hace cuánto y si va mejor o peor que antes), después el día de estadía, el alta prevista, por
 * qué está, quién lo atiende y dónde, las indicaciones, la evolución de los controles y cada control (cómo está,
 * temperatura, frecuencias, si comió, medicación y nota), el más nuevo primero. Si ya tuvo el alta, cuándo y con qué
 * indicaciones para casa.
 */
import { StyleSheet, View } from "react-native";
import type { ControlInternacionDto, EstadoGeneralInternacion, InternacionDto } from "../../data/remoto/dtos";
import { conTema } from "../../theme/estilosConTema";
import { Fechas } from "../../util/fechas";
import { diasEntre, LocalDate, LocalDateTime } from "../../util/tiempo";
import { Chip, type TonoChip } from "./Chip";
import { Icono, type NombreIcono } from "./Icono";
import { Texto } from "./Texto";
import { Colores } from "./tema";

export const ESTADO_GENERAL: Record<EstadoGeneralInternacion, { texto: string; tono: TonoChip; icono: NombreIcono }> = {
  mejor: { texto: "Mejor", tono: "ok", icono: "checkCirculo" },
  estable: { texto: "Estable", tono: "info", icono: "pulso" },
  peor: { texto: "Peor", tono: "aviso", icono: "advertencia" },
  critico: { texto: "Crítico", tono: "peligro", icono: "advertencia" },
};

/** Fondo suave y color fuerte de cada estado (para la franja de la tarjeta y el panel "cómo está ahora"). */
export const COLOR_ESTADO: Record<EstadoGeneralInternacion | "sinControl" | "alta", { fondo: string; fuerte: string }> = conTema({
  mejor: { fondo: Colores.lightGreen, fuerte: Colores.successGreen },
  estable: { fondo: Colores.lightTeal, fuerte: Colores.primaryTeal },
  peor: { fondo: Colores.lightOrange, fuerte: Colores.accentOrange },
  critico: { fondo: Colores.lightRed, fuerte: Colores.dangerRed },
  sinControl: { fondo: "#EEF2F1", fuerte: Colores.textGray },
  alta: { fondo: Colores.lightGreen, fuerte: Colores.successGreen },
});

const COMIO = { si: "Comió", poco: "Comió poco", no: "No comió" } as const;

/** De peor a mejor: sirve para ordenar y para saber si un control va mejor que el anterior. */
const GRAVEDAD: Record<EstadoGeneralInternacion, number> = { critico: 0, peor: 1, estable: 2, mejor: 3 };

/** Horas sin control a partir de las que el veterinario lo ve marcado "para controlar". */
export const HORAS_ENTRE_CONTROLES: Record<InternacionDto["tipo"], number> = { internacion: 6, guarderia: 12 };

export function textoTipoInternacion(tipo: InternacionDto["tipo"]): string {
  return tipo === "guarderia" ? "Guardería" : "Internación";
}

function horaDe(momento: LocalDateTime): string {
  return `${String(momento.hour).padStart(2, "0")}:${String(momento.minute).padStart(2, "0")}`;
}

/** "Ingresó hace 2 horas · 28 Nov 10:30". */
export function textoDesde(i: InternacionDto): string {
  const momento = Fechas.instante(i.ingreso_at);
  return `Ingresó ${Fechas.haceTexto(i.ingreso_at).toLowerCase()} · ${Fechas.corta(momento.toLocalDate())} ${horaDe(momento)}`;
}

/** El día de estadía: el del ingreso es el día 1. Con alta, cuenta hasta el día del alta. */
export function diaDeEstadia(i: InternacionDto, hoy: LocalDate = LocalDate.now()): number {
  const hasta = i.alta_at ? Fechas.instante(i.alta_at).toLocalDate() : hoy;
  return Math.max(1, diasEntre(Fechas.instante(i.ingreso_at).toLocalDate(), hasta) + 1);
}

/** "Alta prevista hoy", "… mañana", "… el 05 Dic"; si ya pasó, "Alta prevista vencida (03 Dic)". Null sin fecha o con alta. */
export function textoAltaPrevista(i: InternacionDto, hoy: LocalDate = LocalDate.now()): { texto: string; vencida: boolean } | null {
  if (!i.alta_prevista || i.alta_at) return null;
  const fecha = Fechas.iso(i.alta_prevista) ?? Fechas.instante(i.alta_prevista).toLocalDate();
  const dias = diasEntre(hoy, fecha);
  if (dias < 0) return { texto: `Alta prevista vencida (${Fechas.corta(fecha)})`, vencida: true };
  if (dias === 0) return { texto: "Alta prevista hoy", vencida: false };
  if (dias === 1) return { texto: "Alta prevista mañana", vencida: false };
  return { texto: `Alta prevista el ${Fechas.corta(fecha)}`, vencida: false };
}

/** Horas desde el último control (o desde el ingreso si todavía no tiene ninguno). */
export function horasSinControl(i: InternacionDto, ahora: LocalDateTime = LocalDateTime.now()): number {
  const desde = Fechas.instante(i.controles[0]?.registrado_at ?? i.ingreso_at);
  return Math.max(0, desde.minutosHasta(ahora)) / 60;
}

/** Sigue ingresado y pasaron más horas que las indicadas para su tipo sin cargarle un control. */
export function necesitaControl(i: InternacionDto, ahora: LocalDateTime = LocalDateTime.now()): boolean {
  return i.alta_at == null && horasSinControl(i, ahora) >= HORAS_ENTRE_CONTROLES[i.tipo];
}

/** Cómo viene respecto del control anterior; null si tiene menos de dos controles. */
export function tendencia(i: InternacionDto): "mejora" | "empeora" | "igual" | null {
  const [ultimo, anterior] = i.controles;
  if (!ultimo || !anterior) return null;
  const d = GRAVEDAD[ultimo.estado_general] - GRAVEDAD[anterior.estado_general];
  return d > 0 ? "mejora" : d < 0 ? "empeora" : "igual";
}

const TEXTO_TENDENCIA = { mejora: "Mejor que en el control anterior", empeora: "Peor que en el control anterior", igual: "Igual que en el control anterior" } as const;

/** Orden para el veterinario: primero los críticos y los que empeoraron, después los que esperan un control. */
export function prioridadInternacion(i: InternacionDto, ahora: LocalDateTime = LocalDateTime.now()): number {
  const estado = i.controles[0]?.estado_general;
  if (estado === "critico") return 0;
  if (estado === "peor") return 1;
  if (necesitaControl(i, ahora)) return 2;
  return 3;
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

/** Panel de color con cómo está ahora: estado del último control, hace cuánto, quién lo cargó y la tendencia. */
export function EstadoAhora({ i }: { i: InternacionDto }) {
  const ultimo = i.controles[0] ?? null;
  const clave = i.alta_at ? "alta" : ultimo ? ultimo.estado_general : "sinControl";
  const color = COLOR_ESTADO[clave];
  const titulo = i.alta_at ? "Con alta" : ultimo ? ESTADO_GENERAL[ultimo.estado_general].texto : "Sin controles todavía";
  const icono: NombreIcono = i.alta_at ? "checkCirculo" : ultimo ? ESTADO_GENERAL[ultimo.estado_general].icono : "reloj";
  const t = tendencia(i);
  const detalle = i.alta_at
    ? `Alta ${Fechas.haceTexto(i.alta_at).toLowerCase()}`
    : ultimo
      ? `Último control ${Fechas.haceTexto(ultimo.registrado_at).toLowerCase()}${ultimo.registrado_por ? ` · ${ultimo.registrado_por}` : ""}`
      : textoDesde(i);
  return (
    <View style={[estilos.ahora, { backgroundColor: color.fondo }]} accessibilityLabel={`Estado: ${titulo}. ${detalle}`}>
      <View style={[estilos.ahoraIcono, { backgroundColor: color.fuerte }]}>
        <Icono nombre={icono} tamano={22} color={Colores.white} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto variante="titulo" tamano={18} color={color.fuerte}>{titulo}</Texto>
        <Texto variante="chico" tamano={12.5}>{detalle}</Texto>
        {t && !i.alta_at ? (
          <Texto variante="etiqueta" tamano={12.5} color={t === "mejora" ? Colores.successGreen : t === "empeora" ? Colores.dangerRed : Colores.textGray} style={{ marginTop: 2 }}>
            {TEXTO_TENDENCIA[t]}
          </Texto>
        ) : null}
      </View>
    </View>
  );
}

/** Los estados de los últimos controles, del más viejo al más nuevo, con su temperatura: se ve la evolución de un vistazo. */
export function EvolucionControles({ controles, maximo = 8 }: { controles: ControlInternacionDto[]; maximo?: number }) {
  if (controles.length < 2) return null;
  const tramo = controles.slice(0, maximo).reverse();
  return (
    <View style={{ marginTop: 14 }}>
      <Texto variante="etiqueta" tamano={12.5}>Evolución</Texto>
      <View style={estilos.evolucion} accessibilityLabel={`Evolución: ${tramo.map((c) => ESTADO_GENERAL[c.estado_general].texto).join(", ")}`}>
        {tramo.map((c, n) => {
          const color = COLOR_ESTADO[c.estado_general];
          return (
            <View key={c.id} style={estilos.evolucionPaso}>
              {n > 0 ? <View style={estilos.evolucionLinea} /> : null}
              <View style={[estilos.evolucionPunto, { backgroundColor: color.fuerte }]} />
              <Texto variante="chico" tamano={11} centrado numberOfLines={1}>
                {c.temperatura != null ? `${String(c.temperatura).replace(".", ",")}°` : ESTADO_GENERAL[c.estado_general].texto}
              </Texto>
              <Texto variante="chico" tamano={10.5} centrado numberOfLines={1}>{horaDe(Fechas.instante(c.registrado_at))}</Texto>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function FilaControl({ c, ultimo }: { c: ControlInternacionDto; ultimo: boolean }) {
  const e = ESTADO_GENERAL[c.estado_general];
  const mediciones = medicionesDe(c);
  const momento = Fechas.instante(c.registrado_at);
  return (
    <View style={estilos.control}>
      <View style={estilos.columna}>
        <View style={[estilos.punto, { backgroundColor: COLOR_ESTADO[c.estado_general].fuerte }]} />
        {ultimo ? null : <View style={estilos.linea} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: ultimo ? 0 : 14 }}>
        <View style={estilos.filaChips}>
          <Texto variante="etiqueta" tamano={12.5}>{`${Fechas.haceTexto(c.registrado_at)} · ${horaDe(momento)}`}</Texto>
          <Chip texto={e.texto} tono={e.tono} />
        </View>
        {c.registrado_por ? <Texto variante="chico" tamano={12}>{c.registrado_por}</Texto> : null}
        {mediciones ? <Texto variante="cuerpo" tamano={14} style={{ marginTop: 4 }}>{mediciones}</Texto> : null}
        {c.medicacion ? (
          <View style={estilos.filaIcono}>
            <Icono nombre="medicamento" tamano={15} color={Colores.tealDark} />
            <Texto variante="cuerpo" tamano={13.5} color={Colores.tealDark} style={{ flex: 1 }}>{c.medicacion}</Texto>
          </View>
        ) : null}
        {c.nota ? <Texto variante="cuerpo" tamano={13.5} style={{ marginTop: 2 }}>{c.nota}</Texto> : null}
      </View>
    </View>
  );
}

function Dato({ icono, texto }: { icono: NombreIcono; texto: string }) {
  return (
    <View style={estilos.filaIcono}>
      <Icono nombre={icono} tamano={16} color={Colores.textGray} />
      <Texto variante="chico" tamano={13} style={{ flex: 1 }}>{texto}</Texto>
    </View>
  );
}

export interface InternacionVistaProps {
  i: InternacionDto;
  /** Cuántos controles listar (los más nuevos); sin él, todos. */
  maximoControles?: number;
  /** Sin el panel "cómo está ahora" (cuando la pantalla ya lo muestra arriba). */
  sinEstado?: boolean;
}

export function InternacionVista({ i, maximoControles, sinEstado }: InternacionVistaProps) {
  const controles = maximoControles != null ? i.controles.slice(0, maximoControles) : i.controles;
  const alta = textoAltaPrevista(i);
  const dia = diaDeEstadia(i);
  return (
    <View>
      {sinEstado ? null : <EstadoAhora i={i} />}
      <View style={[estilos.filaChips, { marginTop: sinEstado ? 0 : 12 }]}>
        <Chip texto={textoTipoInternacion(i.tipo)} tono="info" icono={i.tipo === "guarderia" ? "inicio" : "botiquin"} />
        <Chip texto={i.alta_at ? (dia === 1 ? "1 día" : `${dia} días`) : `Día ${dia}`} tono="neutro" icono="calendario" />
        {alta ? <Chip texto={alta.texto} tono={alta.vencida ? "aviso" : "ok"} icono="reloj" /> : null}
      </View>
      <Texto variante="cuerpo" peso="bold" style={{ marginTop: 10 }}>{i.motivo}</Texto>
      <View style={{ marginTop: 4, gap: 3 }}>
        <Dato icono="reloj" texto={textoDesde(i)} />
        {i.veterinario ? <Dato icono="veterinario" texto={`Atiende ${i.veterinario}`} /> : null}
        {i.lugar ? <Dato icono="sede" texto={i.lugar} /> : null}
      </View>
      {i.indicaciones ? (
        <View style={estilos.panel}>
          <View style={estilos.filaIcono}>
            <Icono nombre="receta" tamano={16} color={Colores.primaryTeal} />
            <Texto variante="etiqueta" tamano={12.5}>Indicaciones</Texto>
          </View>
          <Texto variante="cuerpo" tamano={13.5} style={{ marginTop: 2 }}>{i.indicaciones}</Texto>
        </View>
      ) : null}
      {i.alta_at ? (
        <View style={[estilos.panel, estilos.panelAlta]}>
          <View style={estilos.filaIcono}>
            <Icono nombre="checkCirculo" tamano={16} color={Colores.successGreen} />
            <Texto variante="etiqueta" tamano={12.5}>{`Alta ${Fechas.haceTexto(i.alta_at).toLowerCase()}`}</Texto>
          </View>
          {i.nota_alta ? <Texto variante="cuerpo" tamano={13.5} style={{ marginTop: 2 }}>{i.nota_alta}</Texto> : null}
        </View>
      ) : null}
      <EvolucionControles controles={i.controles} />
      <Texto variante="titulo" tamano={15} style={{ marginTop: 16, marginBottom: 8 }}>
        {i.controles.length === 0 ? "Todavía no hay controles" : i.controles.length === 1 ? "1 control" : `${i.controles.length} controles`}
      </Texto>
      {controles.map((c, n) => <FilaControl key={c.id} c={c} ultimo={n === controles.length - 1} />)}
      {controles.length < i.controles.length ? (
        <View style={[estilos.filaIcono, { marginTop: 6 }]}>
          <Icono nombre="historial" tamano={16} color={Colores.textGray} />
          <Texto variante="chico" tamano={12.5}>{`Y ${i.controles.length - controles.length} anteriores`}</Texto>
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  ahora: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16 },
  ahoraIcono: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  filaChips: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  filaIcono: { flexDirection: "row", alignItems: "center", gap: 6 },
  evolucion: { flexDirection: "row", marginTop: 8 },
  evolucionPaso: { flex: 1, alignItems: "center", minWidth: 0 },
  evolucionLinea: { position: "absolute", top: 6, right: "50%", width: "100%", height: 2, backgroundColor: Colores.dividerColor },
  evolucionPunto: { width: 14, height: 14, borderRadius: 7, marginBottom: 4, borderWidth: 2, borderColor: Colores.white },
  control: { flexDirection: "row", gap: 10 },
  columna: { width: 14, alignItems: "center" },
  punto: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  linea: { flex: 1, width: 2, backgroundColor: Colores.dividerColor, marginTop: 2 },
  panel: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: Colores.lightTeal },
  panelAlta: { backgroundColor: Colores.lightGreen },
});
