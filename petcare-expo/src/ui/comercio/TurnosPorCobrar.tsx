/*
 * Turnos por cobrar de la veterinaria: los de hoy y los completados que todavía no se cobraron, cada uno con el precio
 * que su lugar tiene para ese servicio (o "a consultar"). Cobrar registra una venta (con su comprobante) por la
 * consulta o práctica: aparece en las ventas y en el resumen, y se puede anular desde ahí.
 */
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { ComercioRepo, type TurnoPorCobrar } from "../../data/repositorio/comercioRepo";
import { leerNumero, MEDIOS_PAGO, pesos, textoComprobante, type MedioPago } from "../../model/comercio";
import { Errores } from "../../util/errores";
import { Fechas } from "../../util/fechas";
import { LocalDate } from "../../util/tiempo";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { Campo } from "../common/Campo";
import { Chip } from "../common/Chip";
import { abrir, compartirTexto } from "../common/Contacto";
import { EstadoVacio } from "../common/EstadoVacio";
import { HojaInferior } from "../common/HojaInferior";
import { Icono } from "../common/Icono";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { cursorTocable } from "../common/Web";
import { Comprobante } from "./PiezasComercio";

interface Cobrado {
  numero: number; total: number; fecha: string; cliente: string | null; medio: string; descripcion: string;
}

function HojaCobro({ t, alCerrar, alCobrado }: { t: TurnoPorCobrar; alCerrar: () => void; alCobrado: (c: Cobrado) => void }) {
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [precio, setPrecio] = useState(t.precio != null ? String(t.precio).replace(".", ",") : "");
  const [cobrando, setCobrando] = useState(false);
  const valor = leerNumero(precio);

  const cobrar = async () => {
    if (valor == null || valor < 0) return Avisos.error("Escribí el precio de la consulta.");
    setCobrando(true);
    try {
      const venta = await ComercioRepo.cobrarTurno(t, medio, t.precio != null && valor === t.precio ? null : valor);
      alCobrado({
        numero: venta.numero, total: Number(venta.total), fecha: new Date().toLocaleString("es-AR"), cliente: t.dueno,
        medio: MEDIOS_PAGO.find((m) => m.valor === medio)?.texto ?? medio, descripcion: `${t.servicio} · ${t.mascota}`,
      });
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setCobrando(false);
    }
  };

  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{`Cobrar ${t.servicio}`}</Texto>
      <Texto variante="subtitulo" tamano={13}>{`${t.mascota} · ${t.dueno ?? "Sin dueño"} · ${t.veterinario ?? ""}`}</Texto>
      <Campo
        estilo={{ marginTop: 14 }} etiqueta={t.precio != null ? "Precio del lugar" : "Precio (el lugar no lo tiene cargado)"}
        value={precio} onChangeText={setPrecio} keyboardType="decimal-pad" placeholder="0" icono="grafico"
      />
      <Texto variante="etiqueta" style={{ marginTop: 14, marginBottom: 6 }}>Medio de pago</Texto>
      <View style={estilos.medios}>
        {MEDIOS_PAGO.map((m) => (
          <Chip key={m.valor} texto={m.texto} tono={medio === m.valor ? "seleccionado" : "sinSeleccionar"} onPress={() => setMedio(m.valor)} />
        ))}
      </View>
      <Boton
        titulo={valor != null ? `Cobrar ${pesos(valor)}` : "Cobrar"} icono="checkCirculo" alto={52} estilo={{ marginTop: 18 }}
        cargando={cobrando} onPress={() => void cobrar()}
      />
      <Boton titulo="Cancelar" variante="texto" alto={44} onPress={alCerrar} />
    </HojaInferior>
  );
}

function FilaTurno({ t, alCobrar }: { t: TurnoPorCobrar; alCobrar: () => void }) {
  const hoy = t.fecha.equals(LocalDate.now());
  return (
    <Tarjeta relleno={14} estilo={{ marginTop: 10 }}>
      <View style={estilos.fila}>
        <View style={estilos.hora}>
          <Texto variante="etiqueta" tamano={12.5} color={Colores.primaryTeal}>{hoy ? t.hora : Fechas.corta(t.fecha)}</Texto>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto variante="cuerpo" peso="bold" numberOfLines={1}>{`${t.mascota} · ${t.servicio}`}</Texto>
          <Texto variante="chico" tamano={12.5} numberOfLines={1}>{[t.dueno, t.veterinario, t.lugar].filter(Boolean).join(" · ")}</Texto>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
            <Chip texto={t.estado === "completado" ? "Atendido" : "De hoy"} tono={t.estado === "completado" ? "ok" : "info"} />
            <Chip texto={t.precio != null ? pesos(t.precio) : "Precio a consultar"} tono={t.precio != null ? "neutro" : "aviso"} />
          </View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Cobrar ${t.servicio} de ${t.mascota}`} onPress={alCobrar} style={[estilos.cobrar, cursorTocable]}>
          <Icono nombre="grafico" tamano={18} color={Colores.white} />
          <Texto variante="etiqueta" tamano={13} color={Colores.white}>Cobrar</Texto>
        </Pressable>
      </View>
    </Tarjeta>
  );
}

export function TurnosPorCobrar({ alCambiar }: { alCambiar?: (cantidad: number) => void }) {
  const [lista, setLista] = useState<TurnoPorCobrar[] | null>(null);
  const [cobrando, setCobrando] = useState<TurnoPorCobrar | null>(null);
  const [hecho, setHecho] = useState<Cobrado | null>(null);
  const clinica = ComercioRepo.clinica;

  const cargar = useCallback(() => {
    ComercioRepo.turnosPorCobrar()
      .then((l) => { setLista(l); alCambiar?.(l.length); })
      .catch((e) => { setLista([]); Avisos.error(Errores.mensaje(e)); });
  }, [alCambiar]);
  useEffect(cargar, [cargar, clinica?.id]);

  if (lista == null) return <ActivityIndicator color={Colores.primaryTeal} style={{ marginTop: 30 }} />;
  const items = hecho ? [{ descripcion: hecho.descripcion, cantidad: 1, precio_unitario: hecho.total, subtotal: hecho.total }] : [];
  return (
    <View>
      <Texto variante="chico" tamano={12.5} style={{ marginTop: 10 }}>
        Los turnos de hoy y los atendidos que faltan cobrar, con el precio de cada lugar. El cobro queda como una venta, con su comprobante.
      </Texto>
      {lista.length === 0 ? (
        <EstadoVacio icono="checkCirculo" estilo={{ marginTop: 12 }} titulo="No hay turnos por cobrar" mensaje="Cuando atiendan un turno en esta veterinaria lo vas a ver acá para cobrarlo." />
      ) : lista.map((t) => <FilaTurno key={t.id} t={t} alCobrar={() => setCobrando(t)} />)}
      {cobrando ? (
        <HojaCobro
          t={cobrando} alCerrar={() => setCobrando(null)}
          alCobrado={(c) => { setCobrando(null); setHecho(c); cargar(); }}
        />
      ) : null}
      {hecho ? (
        <HojaInferior visible alCerrar={() => setHecho(null)}>
          <View style={{ alignItems: "center" }}>
            <Icono nombre="checkCirculo" tamano={52} color={Colores.successGreen} />
            <Texto variante="titulo" tamano={21} style={{ marginTop: 6 }} accessibilityRole="header">Turno cobrado</Texto>
          </View>
          <Comprobante veterinaria={clinica?.nombre ?? ""} numero={hecho.numero} fecha={hecho.fecha} vendedor={null} cliente={hecho.cliente} medioPago={hecho.medio} items={items} total={hecho.total} />
          <Boton
            titulo="Compartir comprobante" icono="compartir" variante="secundario" alto={48} estilo={{ marginTop: 14 }}
            onPress={() => void abrir(compartirTexto(textoComprobante({
              veterinaria: clinica?.nombre ?? "", numero: hecho.numero, fecha: hecho.fecha, vendedor: null, cliente: hecho.cliente,
              medioPago: hecho.medio, items, total: hecho.total,
            })), "No se pudo compartir")}
          />
          <Boton titulo="Listo" alto={50} estilo={{ marginTop: 8 }} onPress={() => setHecho(null)} />
        </HojaInferior>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { flexDirection: "row", alignItems: "center", gap: 12 },
  hora: { minWidth: 54, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12, backgroundColor: Colores.lightTeal, alignItems: "center" },
  cobrar: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 40, borderRadius: 12, backgroundColor: Colores.primaryTeal },
  medios: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
