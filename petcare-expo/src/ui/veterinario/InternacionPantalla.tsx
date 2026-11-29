/*
 * Internación y guardería del veterinario: las mascotas que están ingresadas (de los pacientes a los que tiene acceso),
 * con el último control; ingresar una (internación o guardería, motivo, indicaciones y lugar), cargar controles
 * (cómo está, temperatura, frecuencias, si comió, medicación y nota) y darle el alta. El dueño recibe un aviso en cada
 * paso y lo sigue desde la ficha de su mascota. Ruta: `/vet/internacion`.
 */
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { PacientesRepo } from "../../data/repositorio/pacientesRepo";
import { PerfilVetRepo } from "../../data/repositorio/perfilVetRepo";
import type { EstadoGeneralInternacion, InternacionDto, NuevoControlInternacionDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Errores } from "../../util/errores";
import { Avatar } from "../common/Avatar";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { coincide } from "../common/Buscador";
import { Campo } from "../common/Campo";
import { Chip } from "../common/Chip";
import { EstadoVacio } from "../common/EstadoVacio";
import { HojaInferior } from "../common/HojaInferior";
import { ESTADO_GENERAL, InternacionVista, medicionesDe, textoDesde, textoTipoInternacion } from "../common/InternacionVista";
import { PantallaBase } from "../common/PantallaBase";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { cursorTocable } from "../common/Web";
import { cerrarPantalla } from "./estadoVet";

/** "38,5" → 38.5; vacío → null; fuera de [min, max] o mal escrito → NaN (para avisar). */
export function numeroDe(texto: string, min: number, max: number): number | null {
  const t = texto.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
}

function HojaNueva({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => void }) {
  const [busqueda, setBusqueda] = useState("");
  const [mascotaId, setMascotaId] = useState<string | null>(null);
  const [tipo, setTipo] = useState<"internacion" | "guarderia">("internacion");
  const [motivo, setMotivo] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const sedes = PerfilVetRepo.sedes.filter((s) => s.id.trim() !== "");
  const [sedeId, setSedeId] = useState<string | null>(sedes[0]?.id ?? null);
  const [guardando, setGuardando] = useState(false);
  const pacientes = PacientesRepo.pacientes.filter((p) => coincide(p.nombre, busqueda) || coincide(p.propietario, busqueda)).slice(0, 8);
  const elegido = PacientesRepo.porId(mascotaId);

  const guardar = async () => {
    if (!mascotaId) return Avisos.error("Elegí el paciente.");
    if (motivo.trim().length < 3) return Avisos.error("Escribí el motivo.");
    setGuardando(true);
    try {
      await Servicios.fuente.internar({
        mascota_id: mascotaId, tipo, motivo: motivo.trim(), indicaciones: indicaciones.trim() || null, alta_prevista: null, sede_id: sedeId,
      });
      Avisos.mostrar(tipo === "guarderia" ? "Quedó en guardería: le avisamos al dueño" : "Quedó internado: le avisamos al dueño", "exito");
      alListo();
      alCerrar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">Ingresar un paciente</Texto>
      <Texto variante="etiqueta" style={estilos.etiqueta}>Paciente</Texto>
      {elegido ? (
        <Tarjeta relleno={12} seleccionada>
          <View style={estilos.filaPaciente}>
            <Avatar nombre={elegido.nombre} fotoPath={elegido.fotoPath} tamano={40} />
            <View style={{ flex: 1 }}>
              <Texto variante="cuerpo" peso="bold">{elegido.nombre}</Texto>
              <Texto variante="chico" tamano={12.5}>{`${elegido.especie} · ${elegido.propietario}`}</Texto>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Cambiar paciente" onPress={() => setMascotaId(null)} style={[{ padding: 6 }, cursorTocable]}>
              <Texto variante="etiqueta" color={Colores.primaryTeal}>Cambiar</Texto>
            </Pressable>
          </View>
        </Tarjeta>
      ) : (
        <>
          <Campo icono="buscar" forma="pildora" placeholder="Buscar paciente o dueño…" value={busqueda} onChangeText={setBusqueda} autoCorrect={false} />
          {pacientes.length === 0 ? <Texto variante="chico" style={{ marginTop: 8 }}>No hay pacientes con ese nombre.</Texto> : pacientes.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.nombre} onPress={() => setMascotaId(p.id)} style={[estilos.filaPaciente, { paddingVertical: 8 }, cursorTocable]}>
              <Avatar nombre={p.nombre} fotoPath={p.fotoPath} tamano={36} />
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpo" peso="bold">{p.nombre}</Texto>
                <Texto variante="chico" tamano={12.5}>{`${p.especie} · ${p.propietario}`}</Texto>
              </View>
            </Pressable>
          ))}
        </>
      )}
      <Texto variante="etiqueta" style={estilos.etiqueta}>Tipo</Texto>
      <View style={estilos.chips}>
        <Chip texto="Internación" tono={tipo === "internacion" ? "seleccionado" : "sinSeleccionar"} onPress={() => setTipo("internacion")} />
        <Chip texto="Guardería" tono={tipo === "guarderia" ? "seleccionado" : "sinSeleccionar"} onPress={() => setTipo("guarderia")} />
      </View>
      <Campo estilo={{ marginTop: 14 }} etiqueta="Motivo" placeholder={tipo === "guarderia" ? "Ej: viaje del dueño" : "Ej: gastroenteritis, control posquirúrgico"} value={motivo} onChangeText={setMotivo} maxLength={300} />
      <Campo estilo={{ marginTop: 14 }} etiqueta="Indicaciones (opcional)" placeholder="Medicación, dieta, cuidados…" value={indicaciones} onChangeText={setIndicaciones} multilinea maxLength={2000} />
      {sedes.length > 1 ? (
        <>
          <Texto variante="etiqueta" style={estilos.etiqueta}>Dónde</Texto>
          <View style={estilos.chips}>
            {sedes.map((s) => <Chip key={s.id} texto={s.nombre} tono={sedeId === s.id ? "seleccionado" : "sinSeleccionar"} onPress={() => setSedeId(s.id)} />)}
          </View>
        </>
      ) : null}
      <Boton titulo="Ingresar" alto={50} estilo={{ marginTop: 18 }} cargando={guardando} onPress={() => void guardar()} />
      <Boton titulo="Cancelar" variante="texto" alto={44} onPress={alCerrar} />
    </HojaInferior>
  );
}

function HojaDetalle({ i, alCerrar, alCambiar }: { i: InternacionDto; alCerrar: () => void; alCambiar: () => void }) {
  const [cargando, setCargando] = useState(false);
  const [estado, setEstado] = useState<EstadoGeneralInternacion>("estable");
  const [temperatura, setTemperatura] = useState("");
  const [fc, setFc] = useState("");
  const [fr, setFr] = useState("");
  const [comio, setComio] = useState<NuevoControlInternacionDto["comio"]>(null);
  const [medicacion, setMedicacion] = useState("");
  const [nota, setNota] = useState("");

  const registrar = async () => {
    const t = numeroDe(temperatura, 30, 45);
    const c = numeroDe(fc, 10, 400);
    const r = numeroDe(fr, 2, 200);
    if (Number.isNaN(t)) return Avisos.error("La temperatura va entre 30 y 45 °C.");
    if (Number.isNaN(c) || Number.isNaN(r)) return Avisos.error("Revisá las frecuencias.");
    setCargando(true);
    try {
      await Servicios.fuente.registrarControlInternacion(i.id, {
        temperatura: t, frecuencia_cardiaca: c == null ? null : Math.round(c), frecuencia_respiratoria: r == null ? null : Math.round(r),
        comio, estado_general: estado, medicacion: medicacion.trim() || null, nota: nota.trim() || null,
      });
      setTemperatura(""); setFc(""); setFr(""); setComio(null); setMedicacion(""); setNota("");
      Avisos.mostrar("Control guardado: le avisamos al dueño", "exito");
      alCambiar();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setCargando(false);
    }
  };

  const darAlta = () => {
    Avisos.confirmar({
      titulo: `¿Dar el alta a ${i.mascota}?`, mensaje: "Le avisamos al dueño para que lo retire. Los controles quedan en la ficha.",
      textoAceptar: "Dar el alta", peligro: false, icono: "checkCirculo",
      alAceptar: () => {
        void Servicios.fuente.darAltaInternacion(i.id, nota.trim() || null)
          .then(() => { Avisos.mostrar("Alta registrada: le avisamos al dueño", "exito"); alCambiar(); alCerrar(); })
          .catch((e) => Avisos.error(Errores.mensaje(e)));
      },
    });
  };

  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{i.mascota}</Texto>
      <View style={{ marginTop: 10 }}><InternacionVista i={i} maximoControles={5} /></View>

      <Texto variante="titulo" tamano={16} style={{ marginTop: 18 }}>Nuevo control</Texto>
      <View style={[estilos.chips, { marginTop: 8 }]}>
        {(Object.keys(ESTADO_GENERAL) as EstadoGeneralInternacion[]).map((e) => (
          <Chip key={e} texto={ESTADO_GENERAL[e].texto} tono={estado === e ? "seleccionado" : "sinSeleccionar"} onPress={() => setEstado(e)} />
        ))}
      </View>
      <View style={estilos.medidas}>
        <Campo estilo={{ flex: 1 }} etiqueta="Temp. °C" placeholder="38,5" value={temperatura} onChangeText={setTemperatura} keyboardType="decimal-pad" maxLength={4} />
        <Campo estilo={{ flex: 1 }} etiqueta="FC" placeholder="lpm" value={fc} onChangeText={setFc} keyboardType="number-pad" maxLength={3} />
        <Campo estilo={{ flex: 1 }} etiqueta="FR" placeholder="rpm" value={fr} onChangeText={setFr} keyboardType="number-pad" maxLength={3} />
      </View>
      <Texto variante="etiqueta" style={estilos.etiqueta}>¿Comió?</Texto>
      <View style={estilos.chips}>
        {([["si", "Sí"], ["poco", "Poco"], ["no", "No"]] as const).map(([v, t]) => (
          <Chip key={v} texto={t} tono={comio === v ? "seleccionado" : "sinSeleccionar"} onPress={() => setComio(comio === v ? null : v)} />
        ))}
      </View>
      <Campo estilo={{ marginTop: 14 }} etiqueta="Medicación dada (opcional)" placeholder="Ej: amoxicilina 250 mg" value={medicacion} onChangeText={setMedicacion} maxLength={500} />
      <Campo estilo={{ marginTop: 14 }} etiqueta="Nota para el dueño (opcional)" placeholder="Cómo pasó la noche, qué sigue…" value={nota} onChangeText={setNota} multilinea maxLength={1000} />
      <Boton titulo="Guardar control" alto={50} estilo={{ marginTop: 16 }} cargando={cargando} onPress={() => void registrar()} />
      <Boton titulo="Dar el alta" variante="secundario" icono="checkCirculo" alto={48} estilo={{ marginTop: 8 }} onPress={darAlta} />
      <Boton titulo="Cerrar" variante="texto" alto={44} onPress={alCerrar} />
    </HojaInferior>
  );
}

function TarjetaInternada({ i, alAbrir }: { i: InternacionDto; alAbrir: () => void }) {
  const ultimo = i.controles[0] ?? null;
  return (
    <Tarjeta relleno={14} estilo={{ marginTop: 10 }} onPress={alAbrir} accessibilityLabel={`${i.mascota}, ${textoTipoInternacion(i.tipo)}`}>
      <View style={estilos.filaPaciente}>
        <Avatar nombre={i.mascota} fotoPath={i.foto_path} tamano={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Texto variante="cuerpo" peso="bold">{i.mascota}</Texto>
            <Chip texto={textoTipoInternacion(i.tipo)} tono="info" />
            {ultimo ? <Chip texto={ESTADO_GENERAL[ultimo.estado_general].texto} tono={ESTADO_GENERAL[ultimo.estado_general].tono} /> : null}
          </View>
          <Texto variante="chico" tamano={12.5} numberOfLines={1}>{i.motivo}</Texto>
          <Texto variante="chico" tamano={12}>{ultimo ? `Último control: ${medicionesDe(ultimo) || ESTADO_GENERAL[ultimo.estado_general].texto}` : textoDesde(i)}</Texto>
        </View>
      </View>
    </Tarjeta>
  );
}

export default function InternacionPantalla() {
  useSesionRequerida();
  useDatos();
  const [lista, setLista] = useState<InternacionDto[] | null>(null);
  const [nueva, setNueva] = useState(false);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);

  const cargar = useCallback(() => {
    Servicios.fuente.internacionesAbiertas().then(setLista).catch((e) => { setLista([]); Avisos.error(Errores.mensaje(e)); });
  }, []);
  useEffect(cargar, [cargar]);
  const abierta = lista?.find((i) => i.id === abiertaId) ?? null;

  return (
    <PantallaBase
      titulo="Internación y guardería" alVolver={cerrarPantalla}
      subtitulo={lista == null ? undefined : lista.length === 1 ? "1 ingresado" : `${lista.length} ingresados`}
    >
      <Boton titulo="Ingresar un paciente" icono="mas" alto={48} estilo={{ marginTop: 6 }} onPress={() => setNueva(true)} />
      {lista == null ? <ActivityIndicator color={Colores.primaryTeal} style={{ marginTop: 30 }} /> : lista.length === 0 ? (
        <EstadoVacio icono="botiquin" estilo={{ marginTop: 14 }} titulo="No hay pacientes ingresados" mensaje="Cuando internes o dejes en guardería a un paciente lo vas a ver acá, con sus controles." />
      ) : lista.map((i) => <TarjetaInternada key={i.id} i={i} alAbrir={() => setAbiertaId(i.id)} />)}
      {nueva ? <HojaNueva alCerrar={() => setNueva(false)} alListo={cargar} /> : null}
      {abierta ? <HojaDetalle i={abierta} alCerrar={() => setAbiertaId(null)} alCambiar={cargar} /> : null}
    </PantallaBase>
  );
}

const estilos = StyleSheet.create({
  etiqueta: { marginTop: 14, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filaPaciente: { flexDirection: "row", alignItems: "center", gap: 12 },
  medidas: { flexDirection: "row", gap: 8, marginTop: 14 },
});
