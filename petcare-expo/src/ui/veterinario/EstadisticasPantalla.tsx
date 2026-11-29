/*
 * Estadísticas del veterinario en un período (este mes, los últimos 3 meses o este año): turnos atendidos, pacientes
 * (y cuántos nuevos), cancelaciones, turnos que pasaron sin cerrarse, horas de atención, mes a mes, los servicios más
 * pedidos, los días y las horas con más turnos, y lo que vendió en el mostrador. Solo sus propios números.
 * Ruta: `/vet/estadisticas`.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import type { EstadisticasVetDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { pesos } from "../../model/comercio";
import { LocalDate } from "../../util/tiempo";
import { Boton } from "../common/Boton";
import { Chip } from "../common/Chip";
import { Icono, type NombreIcono } from "../common/Icono";
import { PantallaBase } from "../common/PantallaBase";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { cerrarPantalla } from "./estadoVet";

type Periodo = "mes" | "trimestre" | "anio";
const PERIODOS: { clave: Periodo; texto: string }[] = [
  { clave: "mes", texto: "Este mes" }, { clave: "trimestre", texto: "Últimos 3 meses" }, { clave: "anio", texto: "Este año" },
];
const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/**
 * Desde y hasta de cada período: hasta el último día del mes (o del año), así los turnos que ya están agendados para
 * lo que queda del período cuentan como "por venir".
 */
export function rangoDe(periodo: Periodo, hoy: LocalDate = LocalDate.now()): { desde: LocalDate; hasta: LocalDate } {
  const primeroDelMes = LocalDate.of(hoy.year, hoy.monthValue, 1);
  const finDelMes = primeroDelMes.plusMonths(1).minusDays(1);
  if (periodo === "mes") return { desde: primeroDelMes, hasta: finDelMes };
  if (periodo === "trimestre") return { desde: primeroDelMes.minusMonths(2), hasta: finDelMes };
  return { desde: LocalDate.of(hoy.year, 1, 1), hasta: LocalDate.of(hoy.year, 12, 31) };
}

/** "65 %" de [parte] sobre [total]; "—" sin total. */
export function porcentaje(parte: number, total: number): string {
  return total > 0 ? `${Math.round((parte / total) * 100)} %` : "—";
}

function Indicador({ icono, color, fondo, titulo, valor, detalle }: { icono: NombreIcono; color: string; fondo: string; titulo: string; valor: string; detalle?: string }) {
  return (
    <Tarjeta relleno={14} estilo={estilos.indicador}>
      <View style={[estilos.iconoIndicador, { backgroundColor: fondo }]}><Icono nombre={icono} tamano={20} color={color} /></View>
      <Texto variante="chico" tamano={12} style={{ marginTop: 10 }}>{titulo}</Texto>
      <Texto tamano={19} negrita numberOfLines={1} style={{ marginTop: 2 }}>{valor}</Texto>
      {detalle ? <Texto variante="chico" tamano={11.5} numberOfLines={1}>{detalle}</Texto> : null}
    </Tarjeta>
  );
}

/** Columnas verticales de una sola serie, con el valor arriba y la etiqueta abajo. */
function Columnas({ datos, descripcion }: { datos: { etiqueta: string; valor: number }[]; descripcion: string }) {
  const maximo = Math.max(1, ...datos.map((d) => d.valor));
  if (datos.every((d) => d.valor === 0)) return <Texto variante="chico" style={{ marginTop: 8 }}>Todavía no hay turnos en este período.</Texto>;
  return (
    <View style={estilos.grafico} accessibilityLabel={`${descripcion}: ${datos.map((d) => `${d.etiqueta} ${d.valor}`).join(", ")}`}>
      {datos.map((d) => (
        <View key={d.etiqueta} style={estilos.columna}>
          <Texto variante="chico" tamano={10.5}>{d.valor > 0 ? String(d.valor) : ""}</Texto>
          <View style={[estilos.barra, { height: Math.max(3, Math.round((d.valor / maximo) * 110)), backgroundColor: d.valor === maximo && d.valor > 0 ? Colores.primaryTeal : Colores.lightTeal }]} />
          <Texto variante="etiqueta" tamano={11} numberOfLines={1}>{d.etiqueta}</Texto>
        </View>
      ))}
    </View>
  );
}

/** Barras horizontales: el nombre, la barra y la cantidad. */
function Barras({ datos }: { datos: { etiqueta: string; valor: number }[] }) {
  const maximo = Math.max(1, ...datos.map((d) => d.valor));
  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      {datos.map((d) => (
        <View key={d.etiqueta} accessible accessibilityLabel={`${d.etiqueta}: ${d.valor}`}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Texto variante="cuerpo" tamano={13.5} numberOfLines={1} style={{ flex: 1 }}>{d.etiqueta}</Texto>
            <Texto variante="cuerpo" tamano={13.5} peso="bold">{String(d.valor)}</Texto>
          </View>
          <View style={estilos.pista}><View style={[estilos.relleno, { width: `${Math.max(2, (d.valor / maximo) * 100)}%` }]} /></View>
        </View>
      ))}
    </View>
  );
}

function Seccion({ titulo, detalle, children }: { titulo: string; detalle?: string; children: React.ReactNode }) {
  return (
    <Tarjeta relleno={16} estilo={{ marginTop: 14 }}>
      <Texto variante="titulo" tamano={16} accessibilityRole="header">{titulo}</Texto>
      {detalle ? <Texto variante="chico" tamano={12.5}>{detalle}</Texto> : null}
      {children}
    </Tarjeta>
  );
}

export default function EstadisticasPantalla() {
  useSesionRequerida();
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [datos, setDatos] = useState<EstadisticasVetDto | null>(null);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    const { desde, hasta } = rangoDe(periodo);
    setDatos(null);
    setError(false);
    Servicios.fuente.estadisticasVeterinario(desde.toString(), hasta.toString())
      .then((d) => { if (vigente) setDatos(d); })
      .catch(() => { if (vigente) setError(true); });
    return () => { vigente = false; };
  }, [periodo, intento]);

  const horas = datos ? Math.round(datos.minutos_atendidos / 6) / 10 : 0;
  const conTurnos = datos ? datos.por_hora.filter((h) => h.cantidad > 0) : [];

  return (
    <PantallaBase titulo="Estadísticas" subtitulo={PERIODOS.find((p) => p.clave === periodo)?.texto} alVolver={cerrarPantalla}>
      <View style={estilos.periodos}>
        {PERIODOS.map((p) => (
          <Chip key={p.clave} texto={p.texto} tono={periodo === p.clave ? "seleccionado" : "sinSeleccionar"} onPress={() => setPeriodo(p.clave)} />
        ))}
      </View>
      {error ? (
        <Tarjeta relleno={16} estilo={{ marginTop: 14 }}>
          <Texto variante="cuerpo">No pudimos cargar las estadísticas.</Texto>
          <Boton titulo="Reintentar" variante="secundario" alto={44} estilo={{ marginTop: 10 }} onPress={() => setIntento((i) => i + 1)} />
        </Tarjeta>
      ) : !datos ? (
        <ActivityIndicator color={Colores.primaryTeal} style={{ marginTop: 40 }} accessibilityLabel="Cargando estadísticas" />
      ) : (
        <>
          <View style={estilos.indicadores}>
            <Indicador icono="checkCirculo" color={Colores.successGreen} fondo={Colores.lightGreen} titulo="Turnos atendidos" valor={String(datos.completados)}
              detalle={`${porcentaje(datos.completados, datos.turnos)} de ${datos.turnos} turnos`} />
            <Indicador icono="mascotas" color={Colores.primaryTeal} fondo={Colores.lightTeal} titulo="Pacientes" valor={String(datos.pacientes)}
              detalle={datos.pacientes_nuevos === 1 ? "1 nuevo" : `${datos.pacientes_nuevos} nuevos`} />
            <Indicador icono="cancelar" color={Colores.dangerRed} fondo={Colores.lightRed} titulo="Cancelados" valor={String(datos.cancelados)}
              detalle={`${datos.cancelados_por_dueno} por el dueño · ${porcentaje(datos.cancelados, datos.turnos)}`} />
            <Indicador icono="advertencia" color={Colores.accentOrangeDark} fondo={Colores.lightOrange} titulo="Pasaron sin cerrar" valor={String(datos.sin_cerrar)}
              detalle="Sin completar ni cancelar" />
            <Indicador icono="reloj" color={Colores.accentPurple} fondo={Colores.lightPurple} titulo="Horas de atención" valor={`${String(horas).replace(".", ",")} h`}
              detalle={datos.proximos === 1 ? "1 turno por venir" : `${datos.proximos} turnos por venir`} />
            {datos.ventas.cantidad > 0 ? (
              <Indicador icono="grafico" color={Colores.brandNavy} fondo={Colores.iconBlueBg} titulo="Tus ventas" valor={pesos(Number(datos.ventas.total))}
                detalle={datos.ventas.cantidad === 1 ? "1 venta" : `${datos.ventas.cantidad} ventas`} />
            ) : null}
          </View>

          {datos.por_mes.length > 1 ? (
            <Seccion titulo="Turnos atendidos por mes">
              <Columnas descripcion="Turnos atendidos por mes" datos={datos.por_mes.map((m) => ({ etiqueta: MESES[Number(m.mes.slice(5, 7)) - 1], valor: m.completados }))} />
            </Seccion>
          ) : null}

          <Seccion titulo="Servicios más pedidos" detalle="Turnos no cancelados del período">
            {datos.servicios.length === 0
              ? <Texto variante="chico" style={{ marginTop: 8 }}>Todavía no hay turnos en este período.</Texto>
              : <Barras datos={datos.servicios.map((s) => ({ etiqueta: s.servicio, valor: s.cantidad }))} />}
          </Seccion>

          <Seccion titulo="Días con más turnos">
            <Columnas descripcion="Turnos por día de la semana" datos={DIAS.map((d, i) => ({ etiqueta: d, valor: datos.por_dia.find((x) => x.dia === i + 1)?.cantidad ?? 0 }))} />
          </Seccion>

          {conTurnos.length > 0 ? (
            <Seccion titulo="Horarios con más turnos">
              <Columnas descripcion="Turnos por hora" datos={conTurnos.map((h) => ({ etiqueta: `${h.hora}h`, valor: h.cantidad }))} />
            </Seccion>
          ) : null}
        </>
      )}
    </PantallaBase>
  );
}

const estilos = StyleSheet.create({
  periodos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  indicadores: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  indicador: { flexGrow: 1, flexBasis: 150 },
  iconoIndicador: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  grafico: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 14, height: 150 },
  columna: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  barra: { width: "70%", maxWidth: 34, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  pista: { height: 8, borderRadius: 4, backgroundColor: Colores.lightTeal, marginTop: 4, overflow: "hidden" },
  relleno: { height: 8, borderRadius: 4, backgroundColor: Colores.primaryTeal },
});
