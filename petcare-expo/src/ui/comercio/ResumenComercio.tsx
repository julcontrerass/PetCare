/*
 * Panel de ventas y stock de la veterinaria (para quienes ven el stock): lo vendido hoy comparado con ayer, el
 * ticket promedio, el mes, la semana día por día, cómo pagan, lo más vendido, el valor del stock y los productos que
 * hay que revisar (sin stock, poco stock, vencidos o por vencer), cada uno con acceso directo.
 */
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ComercioRepo, type ResumenComercio } from "../../data/repositorio/comercioRepo";
import { alertas, pesos, TEXTO_ALERTA, textoMedioPago, type Producto } from "../../model/comercio";
import { LocalDate } from "../../util/tiempo";
import { Boton } from "../common/Boton";
import { Icono, type NombreIcono } from "../common/Icono";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores, sombra } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { cursorTocable } from "../common/Web";
import { FotoProducto } from "./PiezasComercio";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** "+12 %" o "-30 %" respecto de ayer; null si ayer no hubo ventas. */
export function variacion(hoy: number, ayer: number): string | null {
  if (ayer <= 0) return null;
  const p = Math.round(((hoy - ayer) / ayer) * 100);
  return `${p > 0 ? "+" : ""}${p} %`;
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

function GraficoSemana({ semana }: { semana: ResumenComercio["semana"] }) {
  const maximo = Math.max(1, ...semana.map((d) => d.total));
  const hoy = LocalDate.now();
  return (
    <View style={estilos.grafico} accessibilityLabel={`Ventas de los últimos 7 días: ${semana.map((d) => pesos(d.total)).join(", ")}`}>
      {semana.map((d) => {
        const esHoy = d.fecha.equals(hoy);
        const alto = Math.max(4, Math.round((d.total / maximo) * 120));
        return (
          <View key={d.fecha.toString()} style={estilos.columna}>
            <Texto variante="chico" tamano={10.5} numberOfLines={1}>{d.total > 0 ? pesos(d.total).replace("$ ", "$") : ""}</Texto>
            <View style={[estilos.barra, { height: alto, backgroundColor: esHoy ? Colores.primaryTeal : Colores.lightTeal }]} />
            <Texto variante="etiqueta" tamano={11.5} color={esHoy ? Colores.primaryTeal : Colores.textGray}>{esHoy ? "Hoy" : DIAS[d.fecha.dayOfWeek - 1]}</Texto>
          </View>
        );
      })}
    </View>
  );
}

function FilaRevisar({ p, alAbrir }: { p: Producto; alAbrir: () => void }) {
  const a = alertas(p);
  const grave = a.includes("sin_stock") || a.includes("vencido");
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Revisar ${p.nombre}`} onPress={alAbrir} style={[estilos.filaRevisar, cursorTocable]}>
      <FotoProducto p={p} tamano={40} radio={10} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto tamano={14} negrita numberOfLines={1}>{p.nombre}</Texto>
        <Texto variante="chico" tamano={12.5} color={grave ? Colores.dangerRed : Colores.accentOrangeDark}>{a.map((x) => TEXTO_ALERTA[x]).join(" · ")}</Texto>
      </View>
      <Icono nombre="chevronDerecha" tamano={20} color={Colores.textGray} />
    </Pressable>
  );
}

export function ResumenComercioPanel({ alVender, alAbrirProducto, alVerStock }: {
  alVender: () => void; alAbrirProducto: (p: Producto) => void; alVerStock: () => void;
}) {
  useDatos();
  const [resumen, setResumen] = useState<ResumenComercio | null>(null);
  const [error, setError] = useState(false);
  const clinicaId = ComercioRepo.clinica?.id ?? null;

  useFocusEffect(useCallback(() => {
    let vigente = true;
    if (clinicaId) {
      ComercioRepo.resumen().then((r) => { if (vigente) { setResumen(r); setError(false); } }).catch(() => vigente && setError(true));
    }
    return () => { vigente = false; };
  }, [clinicaId]));

  const revisar = ComercioRepo.conAlertas
    .sort((a, b) => Number(alertas(b).includes("sin_stock")) - Number(alertas(a).includes("sin_stock")))
    .slice(0, 6);
  const hoy = resumen?.hoy ?? { total: 0, cantidad: 0 };
  const cambio = resumen ? variacion(hoy.total, resumen.ayer.total) : null;
  const ticket = hoy.cantidad > 0 ? hoy.total / hoy.cantidad : 0;
  const totalMedios = resumen?.porMedio.reduce((s, [, t]) => s + t, 0) ?? 0;

  return (
    <View>
      <LinearGradient colors={["#02797A", "#17A58F"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={estilos.hero}>
        <Texto variante="etiqueta" tamano={12} color="#FFFFFFD9" style={{ letterSpacing: 0.7, textTransform: "uppercase" }}>Vendido hoy</Texto>
        <Texto tamano={34} negrita color={Colores.white} style={{ marginTop: 2 }}>{pesos(hoy.total)}</Texto>
        <Texto tamano={13.5} color="#FFFFFFEB">
          {[hoy.cantidad === 1 ? "1 venta" : `${hoy.cantidad} ventas`, hoy.cantidad > 0 ? `ticket promedio ${pesos(ticket)}` : null,
            cambio ? `${cambio} que ayer` : null].filter(Boolean).join(" · ")}
        </Texto>
        <Boton titulo="Nueva venta" icono="mas" variante="secundario" alto={44} estilo={estilos.botonHero} onPress={alVender} />
      </LinearGradient>
      {error ? <Texto variante="chico" tamano={12.5} color={Colores.dangerRed} style={{ marginTop: 8 }}>No se pudo cargar el resumen. Revisá la conexión.</Texto> : null}

      <View style={estilos.indicadores}>
        <Indicador icono="grafico" color={Colores.primaryTeal} fondo={Colores.lightTeal} titulo="Este mes" valor={pesos(resumen?.mes.total ?? 0)}
          detalle={resumen ? (resumen.mes.cantidad === 1 ? "1 venta" : `${resumen.mes.cantidad} ventas`) : undefined} />
        <Indicador icono="botiquin" color={Colores.accentPurple} fondo={Colores.lightPurple} titulo="Productos" valor={String(resumen?.stock.productos ?? ComercioRepo.productos.filter((p) => p.activo).length)}
          detalle={revisar.length > 0 ? `${ComercioRepo.conAlertas.length} para revisar` : "Todo en orden"} />
        <Indicador icono="archivo" color={Colores.accentOrangeDark} fondo={Colores.lightOrange} titulo="Stock a precio de venta" valor={pesos(resumen?.stock.valorVenta ?? 0)}
          detalle={resumen?.stock.valorCosto ? `Costo ${pesos(resumen.stock.valorCosto)}` : undefined} />
      </View>

      <Tarjeta relleno={16} estilo={{ marginTop: 12 }}>
        <Texto tamano={16} negrita>Últimos 7 días</Texto>
        {resumen ? <GraficoSemana semana={resumen.semana} /> : <Texto variante="chico" tamano={13} style={{ marginTop: 8 }}>Cargando…</Texto>}
      </Tarjeta>

      <View style={estilos.dosColumnas}>
        <Tarjeta relleno={16} estilo={estilos.mitad}>
          <Texto tamano={16} negrita>Cómo pagan (este mes)</Texto>
          {!resumen || resumen.porMedio.length === 0 ? (
            <Texto variante="chico" tamano={13} style={{ marginTop: 8 }}>Todavía no hay ventas este mes.</Texto>
          ) : resumen.porMedio.map(([m, t]) => {
            const parte = totalMedios > 0 ? t / totalMedios : 0;
            return (
              <View key={m} style={{ marginTop: 10 }}>
                <View style={estilos.entre}>
                  <Texto tamano={13.5}>{textoMedioPago(m)}</Texto>
                  <Texto tamano={13.5} negrita>{`${pesos(t)} · ${Math.round(parte * 100)} %`}</Texto>
                </View>
                <View style={estilos.pista}><View style={[estilos.relleno, { width: `${Math.max(2, Math.round(parte * 100))}%` }]} /></View>
              </View>
            );
          })}
        </Tarjeta>
        <Tarjeta relleno={16} estilo={estilos.mitad}>
          <Texto tamano={16} negrita>Lo más vendido (30 días)</Texto>
          {!resumen || resumen.masVendidos.length === 0 ? (
            <Texto variante="chico" tamano={13} style={{ marginTop: 8 }}>Todavía no hay ventas en los últimos 30 días.</Texto>
          ) : resumen.masVendidos.map((m, i) => (
            <View key={m.nombre} style={estilos.vendido}>
              <View style={estilos.puesto}><Texto variante="etiqueta" tamano={12} color={Colores.primaryTeal}>{String(i + 1)}</Texto></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Texto tamano={13.5} negrita numberOfLines={1}>{m.nombre}</Texto>
                <Texto variante="chico" tamano={12}>{`${String(m.cantidad).replace(".", ",")} vendidos`}</Texto>
              </View>
              <Texto tamano={13.5} negrita>{pesos(m.total)}</Texto>
            </View>
          ))}
        </Tarjeta>
      </View>

      <Tarjeta relleno={16} estilo={{ marginTop: 12 }}>
        <View style={estilos.entre}>
          <Texto tamano={16} negrita>Para revisar</Texto>
          {ComercioRepo.conAlertas.length > revisar.length ? <Boton titulo="Ver todo" variante="texto" alto={36} onPress={alVerStock} /> : null}
        </View>
        {revisar.length === 0 ? (
          <View style={[estilos.entre, { marginTop: 8, justifyContent: "flex-start", gap: 8 }]}>
            <Icono nombre="checkCirculo" tamano={20} color={Colores.successGreen} />
            <Texto variante="chico" tamano={13}>Nada sin stock ni por vencer.</Texto>
          </View>
        ) : revisar.map((p) => <FilaRevisar key={p.id} p={p} alAbrir={() => alAbrirProducto(p)} />)}
      </Tarjeta>
    </View>
  );
}

const estilos = StyleSheet.create({
  hero: { marginTop: 12, borderRadius: 22, padding: 20, ...sombra(2) },
  botonHero: { alignSelf: "flex-start", marginTop: 14, paddingHorizontal: 18 },
  indicadores: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  indicador: { flexGrow: 1, flexBasis: 150 },
  iconoIndicador: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  grafico: { flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 14, height: 170 },
  columna: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  barra: { width: "70%", maxWidth: 38, borderRadius: 8 },
  dosColumnas: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  mitad: { flexGrow: 1, flexBasis: 280 },
  entre: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  pista: { height: 8, borderRadius: 4, backgroundColor: Colores.lightGray, marginTop: 4, overflow: "hidden" },
  relleno: { height: 8, borderRadius: 4, backgroundColor: Colores.primaryTeal },
  vendido: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  puesto: { width: 26, height: 26, borderRadius: 13, backgroundColor: Colores.lightTeal, alignItems: "center", justifyContent: "center" },
  filaRevisar: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
});
