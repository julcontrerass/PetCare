/*
 * Ventas de la veterinaria por período (hoy, ayer, 7 días, el mes), con el total y lo cobrado por cada medio de pago.
 * La recepción y la titularidad ven todas; un veterinario, las suyas. Tocar una muestra el comprobante; con permiso
 * de precios se puede anular (con motivo): el stock vuelve.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ComercioRepo, type Venta } from "../../data/repositorio/comercioRepo";
import { pesos, textoComprobante, textoMedioPago } from "../../model/comercio";
import { Errores } from "../../util/errores";
import { LocalDate } from "../../util/tiempo";
import { ChipRegistro, GrupoChips } from "../auth/ChipRegistro";
import { DialogoMotivo } from "../admin/DialogoMotivo";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { Chip } from "../common/Chip";
import { Contacto } from "../common/Contacto";
import { EstadoVacio } from "../common/EstadoVacio";
import { HojaInferior } from "../common/HojaInferior";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { Comprobante } from "./PiezasComercio";

type Periodo = "hoy" | "ayer" | "semana" | "mes";
const PERIODOS: { valor: Periodo; texto: string }[] = [
  { valor: "hoy", texto: "Hoy" }, { valor: "ayer", texto: "Ayer" }, { valor: "semana", texto: "7 días" }, { valor: "mes", texto: "Este mes" },
];

function rango(p: Periodo, hoy: LocalDate = LocalDate.now()): [LocalDate, LocalDate] {
  switch (p) {
    case "hoy": return [hoy, hoy];
    case "ayer": return [hoy.minusDays(1), hoy.minusDays(1)];
    case "semana": return [hoy.minusDays(6), hoy];
    case "mes": return [LocalDate.of(hoy.year, hoy.monthValue, 1), hoy];
  }
}

const hora = (d: Date) => d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Total y cantidad de ventas confirmadas, y lo cobrado por cada medio de pago. */
export function resumenVentas(ventas: readonly Venta[]): { total: number; cantidad: number; porMedio: [string, number][] } {
  const confirmadas = ventas.filter((v) => !v.anulada);
  const porMedio = new Map<string, number>();
  for (const v of confirmadas) porMedio.set(v.medioPago, (porMedio.get(v.medioPago) ?? 0) + v.total);
  return {
    total: Math.round(confirmadas.reduce((s, v) => s + v.total, 0) * 100) / 100,
    cantidad: confirmadas.length,
    porMedio: [...porMedio.entries()].sort((a, b) => b[1] - a[1]),
  };
}

export function VentasComercio({ gestiona }: { gestiona: boolean }) {
  useDatos();
  const [periodo, setPeriodo] = useState<Periodo>("hoy");
  const [ventas, setVentas] = useState<Venta[] | null>(null);
  const [abierta, setAbierta] = useState<Venta | null>(null);
  const [anulando, setAnulando] = useState<Venta | null>(null);
  const clinica = ComercioRepo.clinica;

  const cargar = useCallback(async () => {
    try {
      const [desde, hasta] = rango(periodo);
      setVentas(await ComercioRepo.ventas(desde, hasta));
    } catch (e) {
      setVentas([]);
      Avisos.error(Errores.mensaje(e));
    }
  }, [periodo, clinica?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const anular = async (v: Venta, motivo: string) => {
    try {
      await ComercioRepo.anular(v, motivo);
      Avisos.mostrar(`Anulaste la venta N° ${v.numero}: el stock volvió`, "info");
      setAbierta(null);
      await cargar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    }
  };

  const resumen = resumenVentas(ventas ?? []);
  const comprobante = (v: Venta) => textoComprobante({
    veterinaria: clinica?.nombre ?? "", numero: v.numero, fecha: v.fecha.toLocaleString("es-AR"), vendedor: v.vendedor,
    cliente: v.cliente, medioPago: v.medioPago, items: v.items, total: v.total, anulada: v.anulada,
  });

  return (
    <View>
      <GrupoChips espacioVertical={4}>
        {PERIODOS.map((p) => <ChipRegistro key={p.valor} texto={p.texto} marcado={periodo === p.valor} alCambiar={() => { setPeriodo(p.valor); setVentas(null); }} />)}
      </GrupoChips>
      <Tarjeta relleno={14} estilo={{ marginTop: 10 }}>
        <Texto variante="chico" tamano={12.5}>{resumen.cantidad === 1 ? "1 venta" : `${resumen.cantidad} ventas`}</Texto>
        <Texto tamano={24} negrita color={Colores.primaryTeal}>{pesos(resumen.total)}</Texto>
        {resumen.porMedio.length > 0 ? (
          <View style={estilos.medios}>
            {resumen.porMedio.map(([m, t]) => <Texto key={m} variante="chico" tamano={12.5}>{`${textoMedioPago(m)}: ${pesos(t)}`}</Texto>)}
          </View>
        ) : null}
      </Tarjeta>
      {ventas === null ? (
        <Texto variante="chico" tamano={13} style={{ marginTop: 12 }}>Cargando…</Texto>
      ) : ventas.length === 0 ? (
        <EstadoVacio icono="historial" titulo="Sin ventas" mensaje="Las ventas de este período aparecen acá" estilo={{ marginTop: 12 }} />
      ) : (
        <View style={{ paddingBottom: 16 }}>
          {ventas.map((v) => (
            <Tarjeta key={v.id} relleno={12} onPress={() => setAbierta(v)} estilo={{ marginTop: 10 }} accessibilityLabel={`Venta N° ${v.numero}, ${pesos(v.total)}`}>
              <View style={estilos.fila}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Texto tamano={14.5} negrita numberOfLines={1}>{`N° ${v.numero} · ${v.items.map((i) => i.descripcion).join(", ")}`}</Texto>
                  <Texto variante="chico" tamano={12.5} numberOfLines={1}>{[hora(v.fecha), textoMedioPago(v.medioPago), v.vendedor].filter(Boolean).join(" · ")}</Texto>
                </View>
                {v.anulada ? <Chip texto="Anulada" tono="peligro" /> : null}
                <Texto tamano={15} negrita color={v.anulada ? Colores.textGray : Colores.brandNavy} style={v.anulada ? { textDecorationLine: "line-through" } : undefined}>{pesos(v.total)}</Texto>
              </View>
            </Tarjeta>
          ))}
        </View>
      )}

      {abierta ? (
        <HojaInferior visible={!anulando} alCerrar={() => setAbierta(null)}>
          <Texto variante="titulo" tamano={20} accessibilityRole="header">{`Venta N° ${abierta.numero}`}</Texto>
          {abierta.anulada ? (
            <Texto variante="chico" tamano={13} color={Colores.dangerRed}>{`Anulada${abierta.motivoAnulacion ? `: ${abierta.motivoAnulacion}` : ""}`}</Texto>
          ) : null}
          <Comprobante
            veterinaria={clinica?.nombre ?? ""} numero={abierta.numero} fecha={abierta.fecha.toLocaleString("es-AR")} vendedor={abierta.vendedor}
            cliente={abierta.cliente} medioPago={abierta.medioPago} items={abierta.items} total={abierta.total} anulada={abierta.anulada}
          />
          <Boton titulo="Compartir comprobante" icono="compartir" variante="secundario" alto={46} estilo={{ marginTop: 12 }}
            onPress={() => void Contacto.abrir(Contacto.compartirTexto(comprobante(abierta)), "No se pudo compartir")} />
          {gestiona && !abierta.anulada ? (
            <Boton titulo="Anular venta" variante="peligro" alto={46} estilo={{ marginTop: 8 }} onPress={() => setAnulando(abierta)} />
          ) : null}
          <Boton titulo="Cerrar" variante="texto" alto={46} estilo={{ marginTop: 4 }} onPress={() => setAbierta(null)} />
        </HojaInferior>
      ) : null}
      <DialogoMotivo
        pedido={anulando ? {
          titulo: `Anular la venta N° ${anulando.numero}`,
          ayuda: "Los productos vuelven al stock y la venta queda registrada como anulada.",
          sugerencias: ["Se cobró mal", "Devolución del cliente", "Venta duplicada"],
          confirmar: "Anular",
        } : null}
        alConfirmar={(motivo) => {
          const v = anulando;
          setAnulando(null);
          if (v) void anular(v, motivo);
        }}
        alCancelar={() => setAnulando(null)}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  medios: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2, marginTop: 6 },
  fila: { flexDirection: "row", alignItems: "center", gap: 8 },
});
