/*
 * Compartir la historia clínica con un enlace o un QR que vence (24 horas, 7 días o 30 días): para que otro veterinario
 * la vea sin tener cuenta (una urgencia, un viaje, una segunda opinión). Se guarda una copia de la historia tal como
 * está hoy (lo mismo que el PDF). Abajo, los enlaces activos de la mascota, con cuántas veces se abrieron, para
 * cortarlos cuando se quiera.
 */
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import type { HistoriaClinica } from "../../data/historiaClinica";
import type { HistoriaCompartidaDto, JsonObject } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Errores } from "../../util/errores";
import { Fechas } from "../../util/fechas";
import { LocalDate } from "../../util/tiempo";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { Chip } from "../common/Chip";
import { abrir, compartirTexto } from "../common/Contacto";
import type { DatosPaciente } from "../common/Documentos";
import { HojaInferior } from "../common/HojaInferior";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";

const VIGENCIAS = [{ horas: 24, texto: "24 horas" }, { horas: 168, texto: "7 días" }, { horas: 720, texto: "30 días" }];

/** Lo que se guarda en el enlace: la historia, los datos del paciente y el día en que se compartió. */
export interface ContenidoHistoriaCompartida {
  paciente: DatosPaciente;
  historia: HistoriaClinica;
  emitida: string;
}

/** Dónde se abre el enlace: la versión web publicada (EXPO_PUBLIC_WEB_URL) o, en la web, esta misma. */
export function baseWeb(): string | null {
  const configurada = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (configurada) return configurada.replace(/\/+$/, "");
  if (Platform.OS === "web" && typeof window !== "undefined") return window.location.origin;
  return null;
}

export function enlaceDe(token: string): string | null {
  const base = baseWeb();
  return base ? `${base}/historia/${token}` : null;
}

function textoVence(vence: string): string {
  const momento = Fechas.instante(vence);
  return `Vence el ${Fechas.corta(momento.toLocalDate())} a las ${String(momento.hour).padStart(2, "0")}:${String(momento.minute).padStart(2, "0")}`;
}

export function CompartirHistoriaHoja({ mascotaId, mascota, armar, alCerrar }: {
  mascotaId: string;
  mascota: string;
  /** Arma la historia y los datos del paciente en el momento de compartir. */
  armar: () => Promise<{ paciente: DatosPaciente; historia: HistoriaClinica }>;
  alCerrar: () => void;
}) {
  const [horas, setHoras] = useState(168);
  const [creando, setCreando] = useState(false);
  const [nuevo, setNuevo] = useState<HistoriaCompartidaDto | null>(null);
  const [activos, setActivos] = useState<HistoriaCompartidaDto[]>([]);
  const cargar = useCallback(() => {
    Servicios.fuente.historiasCompartidas(mascotaId).then(setActivos, () => {});
  }, [mascotaId]);
  useEffect(cargar, [cargar]);

  const crear = async () => {
    setCreando(true);
    try {
      const { paciente, historia } = await armar();
      const contenido: ContenidoHistoriaCompartida = { paciente, historia, emitida: LocalDate.now().toString() };
      setNuevo(await Servicios.fuente.compartirHistoria(mascotaId, contenido as unknown as JsonObject, horas));
      cargar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setCreando(false);
    }
  };

  const cortar = (h: HistoriaCompartidaDto) => {
    Avisos.confirmar({
      titulo: "¿Dejar de compartir?", mensaje: "El enlace y el QR dejan de funcionar enseguida.", textoAceptar: "Dejar de compartir",
      alAceptar: () => {
        void Servicios.fuente.revocarHistoriaCompartida(h.id)
          .then(() => { if (nuevo?.id === h.id) setNuevo(null); cargar(); Avisos.mostrar("Listo, ya no se puede abrir"); })
          .catch((e) => Avisos.error(Errores.mensaje(e)));
      },
    });
  };

  const enlace = nuevo ? enlaceDe(nuevo.token) : null;
  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{`Compartir la historia de ${mascota}`}</Texto>
      <Texto variante="subtitulo" tamano={13}>
        Quien tenga el enlace o escanee el QR ve la historia clínica de hoy, sin cuenta, hasta que venza o lo cortes.
      </Texto>

      {nuevo && enlace ? (
        <Tarjeta relleno={16} estilo={{ marginTop: 14, alignItems: "center" }}>
          <View style={estilos.qr} accessible accessibilityLabel={`Código QR con el enlace a la historia de ${mascota}`}>
            <QRCode value={enlace} size={190} color={Colores.brandNavy} backgroundColor={Colores.white} />
          </View>
          <Texto variante="chico" tamano={12} centrado selectable style={[{ marginTop: 10, alignSelf: "stretch" }, estilos.enlace]}>{enlace}</Texto>
          <Texto variante="chico" tamano={12.5} centrado>{textoVence(nuevo.vence_at)}</Texto>
          <View style={estilos.acciones}>
            <Boton titulo="Copiar" icono="copiar" variante="secundario" alto={44} estilo={{ flex: 1 }}
              onPress={() => void Clipboard.setStringAsync(enlace).then(() => Avisos.mostrar("Enlace copiado", "exito"))} />
            <Boton titulo="Enviar" icono="compartir" alto={44} estilo={{ flex: 1 }}
              onPress={() => void abrir(compartirTexto(`Historia clínica de ${mascota} en PetCare: ${enlace}`), "No se pudo compartir")} />
          </View>
        </Tarjeta>
      ) : nuevo ? (
        <Tarjeta relleno={16} estilo={{ marginTop: 14, backgroundColor: Colores.lightOrange }}>
          <Texto variante="cuerpo">El enlace quedó creado, pero todavía no se puede abrir desde esta versión de la app.</Texto>
        </Tarjeta>
      ) : (
        <>
          <Texto variante="etiqueta" style={{ marginTop: 16, marginBottom: 6 }}>¿Por cuánto tiempo?</Texto>
          <View style={estilos.chips}>
            {VIGENCIAS.map((v) => <Chip key={v.horas} texto={v.texto} tono={horas === v.horas ? "seleccionado" : "sinSeleccionar"} onPress={() => setHoras(v.horas)} />)}
          </View>
          <Boton titulo="Crear enlace y QR" icono="enlace" alto={50} estilo={{ marginTop: 16 }} cargando={creando} onPress={() => void crear()} />
        </>
      )}

      {activos.length > 0 ? (
        <>
          <Texto variante="titulo" tamano={16} style={{ marginTop: 20 }}>Enlaces activos</Texto>
          {activos.map((h) => (
            <View key={h.id} style={estilos.activo}>
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpo" tamano={14}>{textoVence(h.vence_at)}</Texto>
                <Texto variante="chico" tamano={12.5}>{h.vistas === 1 ? "Se abrió 1 vez" : `Se abrió ${h.vistas ?? 0} veces`}</Texto>
              </View>
              <Boton titulo="Cortar" variante="peligroContorno" alto={38} onPress={() => cortar(h)} accessibilityLabel="Dejar de compartir este enlace" />
            </View>
          ))}
        </>
      ) : null}
      <Boton titulo="Cerrar" variante="texto" alto={44} estilo={{ marginTop: 8 }} onPress={alCerrar} />
    </HojaInferior>
  );
}

const estilos = StyleSheet.create({
  // La dirección es una sola palabra larga: en la web se parte en cualquier letra para que no se salga de la tarjeta
  enlace: Platform.OS === "web" ? ({ wordBreak: "break-all" } as object) : {},
  qr: { padding: 12, borderRadius: 16, backgroundColor: Colores.white, borderWidth: 1, borderColor: Colores.dividerLight },
  acciones: { flexDirection: "row", gap: 10, marginTop: 14, alignSelf: "stretch" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  activo: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
});
