/*
 * Lo que ve quien abre el enlace (o escanea el QR) de una historia clínica compartida, sin cuenta: los datos del
 * paciente y la historia tal como la compartió el dueño (vacunas, desparasitaciones, cirugías y tratamientos,
 * medicamentos, consultas y documentos), hasta cuándo vale y la opción de bajarla en PDF. Si el enlace venció o el
 * dueño lo cortó, lo dice. Ruta pública: `/historia/[token]`.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import type { EntradaHistoria, HistoriaClinica } from "../../data/historiaClinica";
import type { HistoriaPublicaDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Fechas } from "../../util/fechas";
import { LocalDate } from "../../util/tiempo";
import type { ContenidoHistoriaCompartida } from "../dueno/CompartirHistoriaHoja";
import { Avisos } from "./Avisos";
import { Boton } from "./Boton";
import { DocumentosPdf } from "./DocumentosPdf";
import { EstadoVacio } from "./EstadoVacio";
import { PantallaBase } from "./PantallaBase";
import { Tarjeta } from "./Tarjeta";
import { Texto } from "./Texto";
import { Colores } from "./tema";

const SECCIONES: { clave: keyof HistoriaClinica; titulo: string }[] = [
  { clave: "consultas", titulo: "Consultas" },
  { clave: "vacunas", titulo: "Vacunas" },
  { clave: "desparasitaciones", titulo: "Desparasitaciones" },
  { clave: "procedimientos", titulo: "Cirugías y tratamientos" },
  { clave: "medicamentos", titulo: "Medicamentos" },
  { clave: "documentos", titulo: "Documentos y estudios" },
];

function Entrada({ e, ultima }: { e: EntradaHistoria; ultima: boolean }) {
  return (
    <View style={[estilos.entrada, ultima ? null : estilos.divisor]}>
      <Texto variante="chico" tamano={12.5} color={Colores.primaryTeal}>{e.fecha}</Texto>
      <Texto variante="cuerpo" peso="bold">{e.titulo}</Texto>
      {e.lineas.map((l, i) => <Texto key={i} variante="cuerpo" tamano={13.5}>{l}</Texto>)}
    </View>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  if (!valor.trim()) return null;
  return (
    <View style={estilos.dato}>
      <Texto variante="chico" tamano={12}>{etiqueta}</Texto>
      <Texto variante="cuerpo" tamano={14}>{valor}</Texto>
    </View>
  );
}

export default function HistoriaCompartidaPantalla({ token }: { token: string }) {
  const [estado, setEstado] = useState<"cargando" | "no" | HistoriaPublicaDto>("cargando");
  const [bajando, setBajando] = useState(false);
  useEffect(() => {
    let vigente = true;
    Servicios.fuente.verHistoriaCompartida(token)
      .then((h) => { if (vigente) setEstado(h ?? "no"); })
      .catch(() => { if (vigente) setEstado("no"); });
    return () => { vigente = false; };
  }, [token]);

  if (estado === "cargando") {
    return <PantallaBase titulo="Historia clínica"><ActivityIndicator color={Colores.primaryTeal} style={{ marginTop: 40 }} /></PantallaBase>;
  }
  if (estado === "no") {
    return (
      <PantallaBase titulo="Historia clínica">
        <EstadoVacio icono="candado" estilo={{ marginTop: 20 }} titulo="Este enlace ya no está disponible"
          mensaje="Venció o el dueño dejó de compartirlo. Pedile uno nuevo." />
      </PantallaBase>
    );
  }
  const c = estado.contenido as unknown as ContenidoHistoriaCompartida;
  const p = c.paciente;
  const emitida = Fechas.iso(c.emitida) ?? LocalDate.now();
  const vence = Fechas.instante(estado.vence_at);

  const bajar = async () => {
    setBajando(true);
    try {
      const archivo = await DocumentosPdf.historiaClinica(null, p, emitida, c.historia);
      await DocumentosPdf.compartir(archivo, `Historia clínica de ${p.nombre}`);
    } catch {
      Avisos.error("No se pudo armar el PDF.");
    } finally {
      setBajando(false);
    }
  };

  return (
    <PantallaBase titulo={`Historia clínica de ${p.nombre}`} subtitulo={`Compartida por su dueño el ${Fechas.corta(emitida)}`}>
      <Tarjeta relleno={14} estilo={{ marginTop: 6, backgroundColor: Colores.lightOrange }}>
        <Texto variante="cuerpo" tamano={13.5}>
          {`Es una copia de la historia que cargaron el dueño y sus veterinarios en PetCare. El enlace vale hasta el ${Fechas.corta(vence.toLocalDate())}.`}
        </Texto>
      </Tarjeta>
      <Tarjeta relleno={16} estilo={{ marginTop: 12 }}>
        <Texto variante="titulo" tamano={16} accessibilityRole="header">Paciente</Texto>
        <View style={estilos.datos}>
          <Dato etiqueta="Nombre" valor={p.nombre} />
          <Dato etiqueta="Especie" valor={p.especie} />
          <Dato etiqueta="Raza" valor={p.raza} />
          <Dato etiqueta="Sexo" valor={p.sexo} />
          <Dato etiqueta="Edad" valor={p.edad} />
          <Dato etiqueta="Peso" valor={p.peso} />
          <Dato etiqueta="Microchip" valor={p.microchip} />
          <Dato etiqueta="Dueño" valor={p.propietario} />
        </View>
      </Tarjeta>
      {SECCIONES.every((s) => (c.historia[s.clave] ?? []).length === 0) ? (
        <EstadoVacio
          icono="historial" estilo={{ marginTop: 12 }} titulo="Todavía no hay registros"
          mensaje={`Cuando ${p.nombre} tenga consultas, vacunas o tratamientos cargados en PetCare van a aparecer en su historia.`}
        />
      ) : null}
      {SECCIONES.map((s) => {
        const lista = c.historia[s.clave] ?? [];
        if (lista.length === 0) return null;
        return (
          <Tarjeta key={s.clave} relleno={16} estilo={{ marginTop: 12 }}>
            <Texto variante="titulo" tamano={16} accessibilityRole="header">{`${s.titulo} (${lista.length})`}</Texto>
            {lista.map((e, i) => <Entrada key={i} e={e} ultima={i === lista.length - 1} />)}
          </Tarjeta>
        );
      })}
      <Boton titulo="Descargar en PDF" icono="pdf" variante="secundario" alto={48} estilo={{ marginTop: 16, marginBottom: 24 }} cargando={bajando} onPress={() => void bajar()} />
    </PantallaBase>
  );
}

const estilos = StyleSheet.create({
  datos: { flexDirection: "row", flexWrap: "wrap", marginTop: 6 },
  dato: { width: "50%", paddingVertical: 6, paddingRight: 8 },
  entrada: { paddingVertical: 10 },
  divisor: { borderBottomWidth: 1, borderBottomColor: Colores.dividerLight },
});
