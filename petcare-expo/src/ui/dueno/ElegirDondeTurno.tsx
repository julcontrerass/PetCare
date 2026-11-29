/*
 * Al sacar un turno, dónde y con quién: "Por veterinaria" muestra las veterinarias (y consultorios) donde se atiende el
 * servicio elegido, con su logo, su dirección y cuántos veterinarios lo atienden; tocar una muestra esos veterinarios y
 * elegir uno ya fija el lugar. "Por veterinario" es la lista de veterinarios de siempre (y, si atiende en varios
 * lugares, dónde). Las dos tienen buscador y "Más cercanas primero", que pide la ubicación en ese momento (no se guarda)
 * y ordena por distancia a los lugares marcados en el mapa.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { CatalogoMedico } from "../../data/catalogoMedico";
import { distanciaASede, DuenoRepo, masCerca, porCercania, type LugarDeTurno } from "../../data/repositorio/duenoRepo";
import { Ubicacion } from "../../data/ubicacion";
import { pesos } from "../../model/comercio";
import { textoHorarioSede, textoLugarSede, type SedeVet, type VeterinarioAcceso } from "../../model/modelos";
import { textoDistancia, type Punto } from "../../util/geo";
import { Avatar } from "../common/Avatar";
import { coincide } from "../common/Buscador";
import { Campo } from "../common/Campo";
import { Chip } from "../common/Chip";
import { Icono } from "../common/Icono";
import { LogoVeterinaria } from "../common/LogoVeterinaria";
import { Tarjeta } from "../common/Tarjeta";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { cursorTocable } from "../common/Web";

export function textoEstadoVeterinario(estado: VeterinarioAcceso["estado"]): string {
  switch (estado) {
    case "ACTIVO": return "Con acceso";
    case "INACTIVO": return "Sin acceso · se restablece al agendar";
    default: return "Tendrá acceso al agendar";
  }
}

function textoPrecio(sede: SedeVet | null | undefined, categoria: string | null): string | null {
  if (!sede || !categoria) return null;
  const precio = sede.precios[categoria];
  return precio == null ? "Precio a consultar" : `Precio: ${pesos(precio)}`;
}

type Modo = "veterinaria" | "veterinario";

function FilaVeterinario({ v, categoria, elegido, alTocar, detalle, distancia = null, sede = null }: {
  v: VeterinarioAcceso; categoria: string | null; elegido: boolean; alTocar: () => void;
  detalle?: string; distancia?: number | null; sede?: SedeVet | null;
}) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={v.nombre} accessibilityState={{ selected: elegido }} onPress={alTocar}
      style={[estilos.filaVet, elegido ? estilos.filaVetElegida : null, cursorTocable]}
    >
      <Avatar nombre={v.nombre} fotoPath={v.fotoPath} tamano={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto variante="cuerpo" peso="bold" numberOfLines={1}>{v.nombre}</Texto>
        <Texto variante="chico" tamano={12.5}>
          {[
            distancia != null ? textoDistancia(distancia) : null,
            detalle,
            `${v.matricula} · ${textoEstadoVeterinario(v.estado)}`,
            `Turno de ${CatalogoMedico.textoDuracion(v.duracionDe(categoria))}`,
            textoPrecio(sede, categoria),
          ].filter(Boolean).join("\n")}
        </Texto>
      </View>
      <Icono nombre={elegido ? "checkCirculo" : "chevronDerecha"} tamano={24} color={elegido ? Colores.primaryTeal : Colores.textGray} />
    </Pressable>
  );
}

function TarjetaLugar({ l, categoria, abierto, alAbrir, veterinario, sedeId, alElegir, origen }: {
  l: LugarDeTurno; categoria: string | null; abierto: boolean; alAbrir: () => void;
  veterinario: string | null; sedeId: string | null; alElegir: (v: VeterinarioAcceso, s: SedeVet) => void; origen: Punto | null;
}) {
  const elegidoAca = l.atienden.find((a) => a.vet.nombre === veterinario && (sedeId == null || a.sede.id === sedeId));
  const cuantos = l.atienden.length === 1 ? "1 veterinario" : `${l.atienden.length} veterinarios`;
  return (
    <Tarjeta relleno={0} seleccionada={!!elegidoAca} estilo={{ marginBottom: 10, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={l.nombre} accessibilityState={{ expanded: abierto }} onPress={alAbrir} style={[estilos.cabeceraLugar, cursorTocable]}>
        {l.esVeterinaria ? (
          <LogoVeterinaria logoPath={l.logoPath} nombre={l.nombre} tamano={48} />
        ) : (
          <View style={estilos.consultorio}><Icono nombre="sede" tamano={24} color={Colores.primaryTeal} /></View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Texto variante="cuerpo" peso="bold" numberOfLines={1}>{l.nombre}</Texto>
          {l.direccion || l.distanciaKm != null ? (
            <Texto variante="chico" tamano={12.5} numberOfLines={1}>
              {[l.distanciaKm != null ? textoDistancia(l.distanciaKm) : null, l.direccion].filter(Boolean).join(" · ")}
            </Texto>
          ) : null}
          <Texto variante="chico" tamano={12.5} color={Colores.primaryTeal}>
            {elegidoAca ? `Con ${elegidoAca.vet.nombre}` : `${cuantos} ${l.atienden.length === 1 ? "atiende" : "atienden"} ${categoria ?? "acá"}`}
          </Texto>
        </View>
        <Icono nombre={abierto ? "chevronArriba" : "chevronAbajo"} tamano={22} color={Colores.textGray} />
      </Pressable>
      {abierto ? (
        <View style={estilos.adentro}>
          {l.atienden.map((a) => (
            <FilaVeterinario
              key={a.vet.id} v={a.vet} categoria={categoria} detalle={textoHorarioSede(a.sede)} distancia={l.esVeterinaria ? null : distanciaASede(a.sede, origen)}
              sede={a.sede} elegido={a.vet.nombre === veterinario && (sedeId == null || a.sede.id === sedeId)} alTocar={() => alElegir(a.vet, a.sede)}
            />
          ))}
        </View>
      ) : null}
    </Tarjeta>
  );
}

export function ElegirDondeTurno({ categoria, tipoMascota, elegibles, veterinario, sedeId, lugaresDelElegido, sedeDelElegido, alElegirVeterinario, alElegirSede }: {
  categoria: string | null;
  tipoMascota: string | null;
  /** Los veterinarios que se pueden elegir (por servicio y tipo de mascota). */
  elegibles: VeterinarioAcceso[];
  veterinario: string | null;
  sedeId: string | null;
  /** Lugares del veterinario elegido donde atiende el servicio, y el que quedó elegido. */
  lugaresDelElegido: SedeVet[];
  sedeDelElegido: SedeVet | null;
  alElegirVeterinario: (v: VeterinarioAcceso) => void;
  alElegirSede: (s: SedeVet) => void;
}) {
  const [origen, setOrigen] = useState<Punto | null>(null);
  const [ubicando, setUbicando] = useState(false);
  const [avisoUbicacion, setAvisoUbicacion] = useState<string | null>(null);
  const lugares = DuenoRepo.lugaresParaTurno(categoria, tipoMascota, origen);
  const [modo, setModo] = useState<Modo>(lugares.length > 0 ? "veterinaria" : "veterinario");
  const [busqueda, setBusqueda] = useState("");
  // Abierta: la veterinaria donde está el veterinario elegido (al editar) o la única que hay
  const [abierta, setAbierta] = useState<string | null>(() =>
    lugares.find((l) => l.atienden.some((a) => a.vet.nombre === veterinario))?.clave ?? (lugares.length === 1 ? lugares[0].clave : null));

  const lugaresFiltrados = lugares.filter((l) => coincide(l.nombre, busqueda) || coincide(l.direccion, busqueda) || l.atienden.some((a) => coincide(a.vet.nombre, busqueda)));
  const distanciaVet = (v: VeterinarioAcceso) => masCerca(DuenoRepo.lugaresPara(v, categoria).map((s) => distanciaASede(s, origen)));
  const vetsFiltrados = porCercania(
    elegibles.filter((v) => coincide(v.nombre, busqueda) || v.sedes.some((s) => coincide(s.nombre, busqueda))),
    distanciaVet, (v) => v.nombre,
  );

  const alternarCercania = async () => {
    if (origen) return setOrigen(null);
    setUbicando(true);
    setAvisoUbicacion(null);
    const r = await Ubicacion.actual();
    setUbicando(false);
    if ("punto" in r) return setOrigen(r.punto);
    setAvisoUbicacion(r.error === "sin_permiso"
      ? "Sin permiso para usar tu ubicación: se ordenan por nombre."
      : "No pudimos saber dónde estás: se ordenan por nombre.");
  };
  const elegido = elegibles.find((v) => v.nombre === veterinario) ?? null;

  return (
    <View>
      <View style={estilos.modos} accessibilityRole="tablist">
        {(["veterinaria", "veterinario"] as Modo[]).map((m) => (
          <Pressable
            key={m} accessibilityRole="tab" accessibilityState={{ selected: modo === m }} accessibilityLabel={m === "veterinaria" ? "Por veterinaria" : "Por veterinario"}
            onPress={() => { setModo(m); setBusqueda(""); }} style={[estilos.modo, modo === m ? estilos.modoElegido : null, cursorTocable]}
          >
            <Icono nombre={m === "veterinaria" ? "sede" : "veterinario"} tamano={18} color={modo === m ? Colores.white : Colores.primaryTeal} />
            <Texto tamano={14} negrita color={modo === m ? Colores.white : Colores.primaryTeal}>{m === "veterinaria" ? "Por veterinaria" : "Por veterinario"}</Texto>
          </Pressable>
        ))}
      </View>
      <Campo
        estilo={{ marginTop: 10 }} icono="buscar" forma="pildora" value={busqueda} onChangeText={setBusqueda} autoCorrect={false}
        placeholder={modo === "veterinaria" ? "Buscar veterinaria, dirección o veterinario…" : "Buscar veterinario…"}
      />
      <View style={estilos.cercania}>
        {ubicando ? <ActivityIndicator color={Colores.primaryTeal} /> : (
          <Chip
            texto={origen ? "Más cercanas primero" : "Ordenar por cercanía"} icono="ubicacion"
            tono={origen ? "seleccionado" : "sinSeleccionar"} onPress={() => void alternarCercania()}
          />
        )}
        {avisoUbicacion ? <Texto variante="chico" tamano={12.5} style={{ flex: 1 }}>{avisoUbicacion}</Texto> : null}
      </View>
      <View style={{ marginTop: 10 }}>
        {modo === "veterinaria" ? (
          lugaresFiltrados.length === 0 ? (
            <Texto variante="subtitulo" tamano={14}>{busqueda.trim() ? "No hay veterinarias con ese nombre." : "Todavía no hay veterinarias para este servicio: probá por veterinario."}</Texto>
          ) : lugaresFiltrados.map((l) => (
            <TarjetaLugar
              key={l.clave} l={l} categoria={categoria} abierto={abierta === l.clave} alAbrir={() => setAbierta(abierta === l.clave ? null : l.clave)}
              veterinario={veterinario} sedeId={sedeId} origen={origen}
              alElegir={(v, s) => { alElegirVeterinario(v); alElegirSede(s); }}
            />
          ))
        ) : (
          <>
            {vetsFiltrados.length === 0 ? (
              <Texto variante="subtitulo" tamano={14}>No hay veterinarios con ese nombre.</Texto>
            ) : vetsFiltrados.map((v) => {
              const sedes = DuenoRepo.lugaresPara(v, categoria);
              return (
                <Tarjeta key={v.nombre} relleno={0} seleccionada={v.nombre === veterinario} estilo={{ marginBottom: 10, overflow: "hidden" }}>
                  <FilaVeterinario
                    v={v} categoria={categoria} elegido={v.nombre === veterinario} alTocar={() => alElegirVeterinario(v)}
                    distancia={distanciaVet(v)} sede={sedes.length === 1 ? sedes[0] : null}
                  />
                </Tarjeta>
              );
            })}
            {elegido && elegido.sedes.length > 1 && lugaresDelElegido.length === 1 ? (
              <Texto variante="chico" tamano={13} style={{ marginTop: 4 }}>
                {`${elegido.nombre} atiende ${categoria ?? "este servicio"} en ${textoLugarSede(lugaresDelElegido[0])}`}
              </Texto>
            ) : null}
            {elegido && lugaresDelElegido.length > 1 ? (
              <View>
                <Texto variante="cuerpo" peso="bold" style={{ marginTop: 8, marginBottom: 4 }}>{`¿Dónde querés atenderte con ${elegido.nombre}?`}</Texto>
                {lugaresDelElegido.map((s) => (
                  <Tarjeta key={s.id} onPress={() => alElegirSede(s)} seleccionada={sedeDelElegido?.id === s.id} relleno={14} estilo={{ marginTop: 8 }} accessibilityLabel={s.nombre}>
                    <Texto variante="cuerpo" peso="bold">{s.nombre}</Texto>
                    <Texto variante="chico">{[s.direccion, textoHorarioSede(s)].filter((x) => x.trim() !== "").join("\n")}</Texto>
                    <Texto variante="chico" tamano={12.5} color={Colores.primaryTeal}>{textoPrecio(s, categoria)}</Texto>
                  </Tarjeta>
                ))}
              </View>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  modos: { flexDirection: "row", gap: 8, marginTop: 10, padding: 4, borderRadius: 16, backgroundColor: Colores.lightTeal },
  modo: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 42, borderRadius: 12 },
  modoElegido: { backgroundColor: Colores.primaryTeal },
  cercania: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, minHeight: 32 },
  cabeceraLugar: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  consultorio: { width: 48, height: 48, borderRadius: 12, backgroundColor: Colores.lightTeal, alignItems: "center", justifyContent: "center" },
  adentro: { paddingHorizontal: 8, paddingBottom: 8, borderTopWidth: 1, borderTopColor: Colores.dividerLight },
  filaVet: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14 },
  filaVetElegida: { backgroundColor: Colores.lightTeal },
});
