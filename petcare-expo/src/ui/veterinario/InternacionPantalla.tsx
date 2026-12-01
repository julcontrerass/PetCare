/*
 * Internación y guardería del veterinario: las mascotas que están ingresadas (de los pacientes a los que tiene acceso).
 * Arriba un resumen (ingresados, para controlar y graves) que también filtra; la lista va ordenada para atender
 * primero a los críticos, a los que empeoraron y a los que pasaron demasiadas horas sin control. Cada tarjeta muestra
 * el estado con su color, el día de estadía, hace cuánto fue el último control y el alta prevista.
 * Desde acá se ingresa una (internación o guardería, motivo, indicaciones, alta prevista y lugar), se cargan controles
 * (cómo está, temperatura, frecuencias, si comió, medicación y nota para el dueño) y se le da el alta con las
 * indicaciones para casa. El dueño recibe un aviso en cada paso y lo sigue desde su app. Ruta: `/vet/internacion`.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { PacientesRepo } from "../../data/repositorio/pacientesRepo";
import { PerfilVetRepo } from "../../data/repositorio/perfilVetRepo";
import type { EstadoGeneralInternacion, InternacionDto, NuevoControlInternacionDto } from "../../data/remoto/dtos";
import { Servicios } from "../../data/servicios";
import { Errores } from "../../util/errores";
import { Fechas } from "../../util/fechas";
import { LocalDate } from "../../util/tiempo";
import { Avatar } from "../common/Avatar";
import { Avisos } from "../common/Avisos";
import { Boton } from "../common/Boton";
import { BotonIcono } from "../common/BotonIcono";
import { coincide } from "../common/Buscador";
import { Campo } from "../common/Campo";
import { Chip } from "../common/Chip";
import { EstadoVacio } from "../common/EstadoVacio";
import { Grilla } from "../common/Grilla";
import { HojaInferior } from "../common/HojaInferior";
import { Icono, type NombreIcono } from "../common/Icono";
import {
  COLOR_ESTADO, diaDeEstadia, ESTADO_GENERAL, EstadoAhora, HORAS_ENTRE_CONTROLES, horasSinControl, InternacionVista, necesitaControl,
  prioridadInternacion, textoAltaPrevista, textoTipoInternacion,
} from "../common/InternacionVista";
import { PantallaBase } from "../common/PantallaBase";
import { SelectorFecha } from "../common/SelectorFecha";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { cursorTocable, useEscritorio } from "../common/Web";
import { cerrarPantalla } from "./estadoVet";

/** "38,5" → 38.5; vacío → null; fuera de [min, max] o mal escrito → NaN (para avisar). */
export function numeroDe(texto: string, min: number, max: number): number | null {
  const t = texto.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= min && n <= max ? n : NaN;
}

/** Aviso debajo del campo de temperatura si se sale de lo normal en perros y gatos (37,5 a 39,2 °C). */
export function ayudaTemperatura(texto: string): string | undefined {
  const t = numeroDe(texto, 30, 45);
  if (t == null || Number.isNaN(t)) return undefined;
  if (t > 39.2) return "Por encima de lo normal (37,5 a 39,2 °C)";
  if (t < 37.5) return "Por debajo de lo normal (37,5 a 39,2 °C)";
  return undefined;
}

export type FiltroInternacion = "todos" | "internacion" | "guarderia" | "controlar" | "graves";

export function filtrarInternaciones(lista: InternacionDto[], filtro: FiltroInternacion): InternacionDto[] {
  const pasa = (i: InternacionDto) => {
    switch (filtro) {
      case "internacion": case "guarderia": return i.tipo === filtro;
      case "controlar": return necesitaControl(i);
      case "graves": return prioridadInternacion(i) <= 1;
      default: return true;
    }
  };
  return lista.filter(pasa).sort((a, b) => prioridadInternacion(a) - prioridadInternacion(b) || a.ingreso_at.localeCompare(b.ingreso_at));
}

function HojaNueva({ ingresados, alCerrar, alListo }: { ingresados: Set<string>; alCerrar: () => void; alListo: () => void }) {
  const [busqueda, setBusqueda] = useState("");
  const [mascotaId, setMascotaId] = useState<string | null>(null);
  const [tipo, setTipo] = useState<"internacion" | "guarderia">("internacion");
  const [motivo, setMotivo] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const [altaPrevista, setAltaPrevista] = useState<LocalDate | null>(null);
  const [eligiendoFecha, setEligiendoFecha] = useState(false);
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
        mascota_id: mascotaId, tipo, motivo: motivo.trim(), indicaciones: indicaciones.trim() || null,
        alta_prevista: altaPrevista ? altaPrevista.toString() : null, sede_id: sedeId,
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
          {pacientes.length === 0 ? <Texto variante="chico" style={{ marginTop: 8 }}>No hay pacientes con ese nombre.</Texto> : pacientes.map((p) => {
            const yaEsta = ingresados.has(p.id);
            return (
              <Pressable
                key={p.id} accessibilityRole="button" accessibilityLabel={p.nombre} accessibilityState={{ disabled: yaEsta }} disabled={yaEsta}
                onPress={() => setMascotaId(p.id)} style={[estilos.filaPaciente, { paddingVertical: 8, opacity: yaEsta ? 0.55 : 1 }, yaEsta ? null : cursorTocable]}
              >
                <Avatar nombre={p.nombre} fotoPath={p.fotoPath} tamano={36} />
                <View style={{ flex: 1 }}>
                  <Texto variante="cuerpo" peso="bold">{p.nombre}</Texto>
                  <Texto variante="chico" tamano={12.5}>{`${p.especie} · ${p.propietario}`}</Texto>
                </View>
                {yaEsta ? <Chip texto="Ya ingresado" tono="neutro" /> : null}
              </Pressable>
            );
          })}
        </>
      )}
      <Texto variante="etiqueta" style={estilos.etiqueta}>Tipo</Texto>
      <View style={estilos.chips}>
        <Chip texto="Internación" icono="botiquin" tono={tipo === "internacion" ? "seleccionado" : "sinSeleccionar"} onPress={() => setTipo("internacion")} />
        <Chip texto="Guardería" icono="inicio" tono={tipo === "guarderia" ? "seleccionado" : "sinSeleccionar"} onPress={() => setTipo("guarderia")} />
      </View>
      <Campo estilo={{ marginTop: 14 }} etiqueta="Motivo" placeholder={tipo === "guarderia" ? "Ej: viaje del dueño" : "Ej: gastroenteritis, control posquirúrgico"} value={motivo} onChangeText={setMotivo} maxLength={300} />
      <Campo estilo={{ marginTop: 14 }} etiqueta="Indicaciones (opcional)" placeholder="Medicación, dieta, cuidados…" value={indicaciones} onChangeText={setIndicaciones} multilinea maxLength={2000} />
      <Texto variante="etiqueta" style={estilos.etiqueta}>{tipo === "guarderia" ? "Retiro previsto (opcional)" : "Alta prevista (opcional)"}</Texto>
      <View style={estilos.chips}>
        <Chip
          texto={altaPrevista ? Fechas.relativaConFecha(altaPrevista) : "Elegir fecha"} icono="calendario"
          tono={altaPrevista ? "seleccionado" : "sinSeleccionar"} onPress={() => setEligiendoFecha(true)}
        />
        {altaPrevista ? <Chip texto="Sin fecha" tono="sinSeleccionar" onPress={() => setAltaPrevista(null)} /> : null}
      </View>
      <Texto variante="chico" tamano={12} style={{ marginTop: 4 }}>El dueño la ve en su app para saber cuándo retirarlo.</Texto>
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
      <SelectorFecha
        visible={eligiendoFecha} valor={altaPrevista} minima={LocalDate.now()} titulo={tipo === "guarderia" ? "Retiro previsto" : "Alta prevista"}
        alElegir={setAltaPrevista} alCerrar={() => setEligiendoFecha(false)}
      />
    </HojaInferior>
  );
}

/** Confirmación del alta con las indicaciones que se lleva el dueño para casa. */
function HojaAlta({ i, alCerrar, alListo }: { i: InternacionDto; alCerrar: () => void; alListo: () => void }) {
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const confirmar = async () => {
    setGuardando(true);
    try {
      await Servicios.fuente.darAltaInternacion(i.id, nota.trim() || null);
      Avisos.mostrar("Alta registrada: le avisamos al dueño", "exito");
      alListo();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
      setGuardando(false);
    }
  };
  return (
    <HojaInferior visible alCerrar={alCerrar}>
      <Texto variante="titulo" tamano={20} accessibilityRole="header">{`Dar el alta a ${i.mascota}`}</Texto>
      <Texto variante="subtitulo" tamano={14} style={{ marginTop: 4 }}>
        {`Le avisamos al dueño para que lo retire. Fueron ${diaDeEstadia(i) === 1 ? "1 día" : `${diaDeEstadia(i)} días`} y ${i.controles.length === 1 ? "1 control" : `${i.controles.length} controles`}; quedan en la ficha.`}
      </Texto>
      <Campo
        estilo={{ marginTop: 14 }} etiqueta="Indicaciones para casa (opcional)" placeholder="Dieta, medicación, cuándo volver a control…"
        value={nota} onChangeText={setNota} multilinea maxLength={1000}
      />
      <Boton titulo="Confirmar el alta" icono="checkCirculo" alto={50} estilo={{ marginTop: 16 }} cargando={guardando} onPress={() => void confirmar()} />
      <Boton titulo="Volver" variante="texto" alto={44} onPress={alCerrar} />
    </HojaInferior>
  );
}

function FormularioControl({ i, alGuardado, alDarAlta }: { i: InternacionDto; alGuardado: () => void; alDarAlta: () => void }) {
  const anterior = i.controles[0] ?? null;
  const [cargando, setCargando] = useState(false);
  const [estado, setEstado] = useState<EstadoGeneralInternacion>(anterior?.estado_general ?? "estable");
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
      alGuardado();
    } catch (e) {
      Avisos.error(Errores.mensaje(e));
    } finally {
      setCargando(false);
    }
  };

  return (
    <View>
      <Texto variante="titulo" tamano={16} accessibilityRole="header">Nuevo control</Texto>
      <Texto variante="etiqueta" style={estilos.etiqueta}>¿Cómo está?</Texto>
      <View style={estilos.chips}>
        {(Object.keys(ESTADO_GENERAL) as EstadoGeneralInternacion[]).map((e) => (
          <Chip key={e} texto={ESTADO_GENERAL[e].texto} icono={ESTADO_GENERAL[e].icono} tono={estado === e ? "seleccionado" : "sinSeleccionar"} onPress={() => setEstado(e)} />
        ))}
      </View>
      <View style={estilos.medidas}>
        <Campo estilo={{ flex: 1 }} etiqueta="Temp. °C" placeholder="38,5" value={temperatura} onChangeText={setTemperatura} keyboardType="decimal-pad" maxLength={4} />
        <Campo estilo={{ flex: 1 }} etiqueta="FC" placeholder="lpm" value={fc} onChangeText={setFc} keyboardType="number-pad" maxLength={3} />
        <Campo estilo={{ flex: 1 }} etiqueta="FR" placeholder="rpm" value={fr} onChangeText={setFr} keyboardType="number-pad" maxLength={3} />
      </View>
      {ayudaTemperatura(temperatura) ? (
        <View style={[estilos.filaIcono, { marginTop: 6 }]}>
          <Icono nombre="advertencia" tamano={15} color={Colores.accentOrangeDark} />
          <Texto variante="chico" tamano={12.5} color={Colores.accentOrangeDark}>{ayudaTemperatura(temperatura)}</Texto>
        </View>
      ) : null}
      <Texto variante="etiqueta" style={estilos.etiqueta}>¿Comió?</Texto>
      <View style={estilos.chips}>
        {([["si", "Sí"], ["poco", "Poco"], ["no", "No"]] as const).map(([v, t]) => (
          <Chip key={v} texto={t} tono={comio === v ? "seleccionado" : "sinSeleccionar"} onPress={() => setComio(comio === v ? null : v)} />
        ))}
      </View>
      <Campo estilo={{ marginTop: 14 }} etiqueta="Medicación dada (opcional)" placeholder="Ej: amoxicilina 250 mg" value={medicacion} onChangeText={setMedicacion} maxLength={500} />
      {anterior?.medicacion && medicacion.trim() === "" ? (
        <View style={[estilos.chips, { marginTop: 8 }]}>
          <Chip texto={`Repetir: ${anterior.medicacion}`} icono="refrescar" tono="info" onPress={() => setMedicacion(anterior.medicacion ?? "")} />
        </View>
      ) : null}
      <Campo
        estilo={{ marginTop: 14 }} etiqueta="Nota para el dueño (opcional)" ayuda="La ve en su app junto con el control."
        placeholder="Cómo pasó la noche, qué sigue…" value={nota} onChangeText={setNota} multilinea maxLength={1000}
      />
      <Boton titulo="Guardar control" alto={50} estilo={{ marginTop: 16 }} cargando={cargando} onPress={() => void registrar()} />
      <Boton titulo="Dar el alta" variante="secundario" icono="checkCirculo" alto={48} estilo={{ marginTop: 8 }} onPress={alDarAlta} />
    </View>
  );
}

function HojaDetalle({ i, alCerrar, alCambiar }: { i: InternacionDto; alCerrar: () => void; alCambiar: () => void }) {
  const escritorio = useEscritorio();
  const [dandoAlta, setDandoAlta] = useState(false);
  const formulario = <FormularioControl i={i} alGuardado={alCambiar} alDarAlta={() => setDandoAlta(true)} />;
  return (
    <HojaInferior visible alCerrar={alCerrar} anchoMaximo={escritorio ? 920 : undefined}>
      <View style={estilos.filaPaciente}>
        <Avatar nombre={i.mascota} fotoPath={i.foto_path} tamano={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto variante="titulo" tamano={20} accessibilityRole="header">{i.mascota}</Texto>
          {i.tipo_mascota ? <Texto variante="chico" tamano={12.5}>{i.tipo_mascota}</Texto> : null}
        </View>
      </View>
      {escritorio ? (
        <View style={estilos.dosColumnas}>
          <View style={{ flex: 1, minWidth: 0 }}><InternacionVista i={i} maximoControles={8} /></View>
          <View style={estilos.columnaFormulario}>{formulario}</View>
        </View>
      ) : (
        <>
          <View style={{ marginTop: 12 }}><EstadoAhora i={i} /></View>
          <View style={{ marginTop: 18 }}>{formulario}</View>
          <View style={estilos.separador} />
          <InternacionVista i={i} maximoControles={5} sinEstado />
        </>
      )}
      <Boton titulo="Cerrar" variante="texto" alto={44} estilo={{ marginTop: 8 }} onPress={alCerrar} />
      {dandoAlta ? <HojaAlta i={i} alCerrar={() => setDandoAlta(false)} alListo={() => { setDandoAlta(false); alCambiar(); alCerrar(); }} /> : null}
    </HojaInferior>
  );
}

function TarjetaInternada({ i, alAbrir }: { i: InternacionDto; alAbrir: () => void }) {
  const ultimo = i.controles[0] ?? null;
  const color = COLOR_ESTADO[ultimo ? ultimo.estado_general : "sinControl"];
  const atrasado = necesitaControl(i);
  const horas = Math.floor(horasSinControl(i));
  const alta = textoAltaPrevista(i);
  const cuando = ultimo
    ? `Último control ${Fechas.haceTexto(ultimo.registrado_at).toLowerCase()}`
    : `Sin controles · ingresó ${Fechas.haceTexto(i.ingreso_at).toLowerCase()}`;
  return (
    <Tarjeta relleno={0} estilo={{ marginTop: 10, overflow: "hidden" }} onPress={alAbrir} accessibilityLabel={`${i.mascota}, ${textoTipoInternacion(i.tipo)}`}>
      <View style={estilos.tarjetaFila}>
        <View style={[estilos.franja, { backgroundColor: color.fuerte }]} />
        <View style={estilos.tarjetaContenido}>
          <View style={estilos.filaPaciente}>
            <Avatar nombre={i.mascota} fotoPath={i.foto_path} tamano={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Texto variante="cuerpo" peso="bold" numberOfLines={1}>{i.mascota}</Texto>
              <Texto variante="chico" tamano={12.5} numberOfLines={1}>{i.motivo}</Texto>
            </View>
            {ultimo ? <Chip texto={ESTADO_GENERAL[ultimo.estado_general].texto} tono={ESTADO_GENERAL[ultimo.estado_general].tono} icono={ESTADO_GENERAL[ultimo.estado_general].icono} /> : null}
          </View>
          <View style={[estilos.chips, { marginTop: 10 }]}>
            <Chip texto={textoTipoInternacion(i.tipo)} tono="info" icono={i.tipo === "guarderia" ? "inicio" : "botiquin"} />
            <Chip texto={`Día ${diaDeEstadia(i)}`} tono="neutro" icono="calendario" />
            {alta ? <Chip texto={alta.texto} tono={alta.vencida ? "aviso" : "ok"} /> : null}
          </View>
          <View style={[estilos.filaIcono, { marginTop: 8 }]}>
            <Icono nombre={atrasado ? "advertencia" : "reloj"} tamano={15} color={atrasado ? Colores.accentOrangeDark : Colores.textGray} />
            <Texto variante="chico" tamano={12.5} color={atrasado ? Colores.accentOrangeDark : undefined} style={{ flex: 1 }} numberOfLines={1}>
              {atrasado ? `${cuando} · toca controlar (${horas} h)` : cuando}
            </Texto>
          </View>
          {ultimo?.nota ? <Texto variante="cuerpo" tamano={13} numberOfLines={2} style={{ marginTop: 4 }}>{`“${ultimo.nota}”`}</Texto> : null}
        </View>
      </View>
    </Tarjeta>
  );
}

function Resumen({ icono, fondo, color, valor, etiqueta, activo, alTocar }: {
  icono: NombreIcono; fondo: string; color: string; valor: number; etiqueta: string; activo: boolean; alTocar: () => void;
}) {
  return (
    <Tarjeta relleno={12} onPress={alTocar} seleccionada={activo} accessibilityLabel={`${etiqueta}: ${valor}`} estilo={{ flex: 1 }}>
      <View style={{ alignItems: "center" }}>
        <View style={[estilos.cajaIcono, { backgroundColor: fondo }]}>
          <Icono nombre={icono} tamano={20} color={color} />
        </View>
        <Texto variante="cuerpo" tamano={17} negrita style={{ marginTop: 6 }}>{String(valor)}</Texto>
        <Texto variante="chico" tamano={11.5} centrado numberOfLines={1}>{etiqueta}</Texto>
      </View>
    </Tarjeta>
  );
}

const FILTROS: { clave: FiltroInternacion; texto: string }[] = [
  { clave: "todos", texto: "Todos" },
  { clave: "internacion", texto: "Internación" },
  { clave: "guarderia", texto: "Guardería" },
  { clave: "controlar", texto: "Para controlar" },
  { clave: "graves", texto: "Críticos o peor" },
];

export default function InternacionPantalla() {
  useSesionRequerida();
  useDatos();
  const [lista, setLista] = useState<InternacionDto[] | null>(null);
  const [refrescando, setRefrescando] = useState(false);
  const [filtro, setFiltro] = useState<FiltroInternacion>("todos");
  const [nueva, setNueva] = useState(false);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);

  const cargar = useCallback(() => {
    return Servicios.fuente.internacionesAbiertas().then(setLista).catch((e) => { setLista((l) => l ?? []); Avisos.error(Errores.mensaje(e)); });
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  const refrescar = () => { setRefrescando(true); void cargar().finally(() => setRefrescando(false)); };

  const abierta = lista?.find((i) => i.id === abiertaId) ?? null;
  const visibles = useMemo(() => (lista ? filtrarInternaciones(lista, filtro) : []), [lista, filtro]);
  const ingresados = useMemo(() => new Set((lista ?? []).map((i) => i.mascota_id)), [lista]);
  const paraControlar = (lista ?? []).filter((i) => necesitaControl(i)).length;
  const graves = (lista ?? []).filter((i) => prioridadInternacion(i) <= 1).length;
  const alternar = (f: FiltroInternacion) => setFiltro(filtro === f ? "todos" : f);

  return (
    <PantallaBase
      titulo="Internación y guardería" alVolver={cerrarPantalla} refrescando={refrescando} alRefrescar={refrescar}
      subtitulo={lista == null ? undefined : lista.length === 1 ? "1 ingresado" : `${lista.length} ingresados`}
      derecha={<BotonIcono icono="refrescar" accessibilityLabel="Actualizar" onPress={refrescar} />}
    >
      <Boton titulo="Ingresar un paciente" icono="mas" alto={48} estilo={{ marginTop: 6 }} onPress={() => setNueva(true)} />
      {lista == null ? <ActivityIndicator color={Colores.primaryTeal} style={{ marginTop: 30 }} /> : lista.length === 0 ? (
        <EstadoVacio icono="botiquin" estilo={{ marginTop: 14 }} titulo="No hay pacientes ingresados" mensaje="Cuando internes o dejes en guardería a un paciente lo vas a ver acá, con sus controles." />
      ) : (
        <>
          <View style={estilos.resumenes}>
            <Resumen icono="botiquin" fondo={Colores.lightTeal} color={Colores.primaryTeal} valor={lista.length} etiqueta="Ingresados" activo={filtro === "todos"} alTocar={() => setFiltro("todos")} />
            <Resumen icono="reloj" fondo={Colores.lightOrange} color={Colores.accentOrange} valor={paraControlar} etiqueta="Para controlar" activo={filtro === "controlar"} alTocar={() => alternar("controlar")} />
            <Resumen icono="advertencia" fondo={Colores.lightRed} color={Colores.dangerRed} valor={graves} etiqueta="Críticos o peor" activo={filtro === "graves"} alTocar={() => alternar("graves")} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={estilos.filtros} contentContainerStyle={estilos.filaFiltros}>
            {FILTROS.map((f) => <Chip key={f.clave} texto={f.texto} tono={filtro === f.clave ? "seleccionado" : "sinSeleccionar"} onPress={() => setFiltro(f.clave)} />)}
          </ScrollView>
          <Texto variante="chico" tamano={12} style={{ marginTop: 8 }}>
            {`Primero los críticos y los que pasaron más de ${HORAS_ENTRE_CONTROLES.internacion} h (internación) o ${HORAS_ENTRE_CONTROLES.guarderia} h (guardería) sin control.`}
          </Texto>
          {visibles.length === 0 ? (
            <EstadoVacio icono="checkCirculo" estilo={{ marginTop: 14 }} titulo="Nadie en este filtro" mensaje="No hay pacientes que coincidan. Probá con Todos." textoBoton="Ver todos" alBoton={() => setFiltro("todos")} />
          ) : (
            <Grilla columnas={2}>
              {visibles.map((i) => <TarjetaInternada key={i.id} i={i} alAbrir={() => setAbiertaId(i.id)} />)}
            </Grilla>
          )}
        </>
      )}
      {nueva ? <HojaNueva ingresados={ingresados} alCerrar={() => setNueva(false)} alListo={() => void cargar()} /> : null}
      {abierta ? <HojaDetalle key={abierta.id} i={abierta} alCerrar={() => setAbiertaId(null)} alCambiar={() => void cargar()} /> : null}
    </PantallaBase>
  );
}

const estilos = StyleSheet.create({
  etiqueta: { marginTop: 14, marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // flexGrow 0: en la web el ScrollView horizontal crece para llenar el alto sobrante
  filtros: { marginTop: 12, flexGrow: 0, flexShrink: 0 },
  filaFiltros: { flexDirection: "row", gap: 8 },
  filaPaciente: { flexDirection: "row", alignItems: "center", gap: 12 },
  filaIcono: { flexDirection: "row", alignItems: "center", gap: 6 },
  medidas: { flexDirection: "row", gap: 8, marginTop: 14 },
  resumenes: { flexDirection: "row", gap: 10, marginTop: 14 },
  cajaIcono: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  tarjetaFila: { flexDirection: "row" },
  franja: { width: 5 },
  tarjetaContenido: { flex: 1, minWidth: 0, padding: 14 },
  dosColumnas: { flexDirection: "row", gap: 24, marginTop: 14, alignItems: "flex-start" },
  columnaFormulario: { width: 360, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: Colores.dividerColor },
  separador: { height: 1, backgroundColor: Colores.dividerColor, marginVertical: 18 },
});
