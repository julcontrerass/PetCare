/*
 * Urgencias (abierto ahora), estadísticas del veterinario, internación y guardería, historia clínica compartida con
 * enlace y recordatorios del dueño.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Sesion } from "../../src/data/sesion";
import { EstadoAuth } from "../../src/ui/auth/estadoAuth";
import { estadoAhora } from "../../src/model/abiertoAhora";
import { crearSede } from "../../src/model/modelos";
import { LocalDateTime } from "../../src/util/tiempo";
import { Avisos } from "../../src/ui/common/Avisos";
import HistoriaCompartidaPantalla from "../../src/ui/common/HistoriaCompartidaPantalla";
import { CompartirHistoriaHoja } from "../../src/ui/dueno/CompartirHistoriaHoja";
import { InternacionMascota } from "../../src/ui/dueno/InternacionMascota";
import ConfiguracionDueno from "../../src/ui/dueno/ConfiguracionDueno";
import UrgenciasPantalla from "../../src/ui/dueno/UrgenciasPantalla";
import EstadisticasPantalla, { porcentaje, rangoDe } from "../../src/ui/veterinario/EstadisticasPantalla";
import InternacionPantalla, { ayudaTemperatura, filtrarInternaciones, numeroDe } from "../../src/ui/veterinario/InternacionPantalla";
import { diaDeEstadia, necesitaControl, prioridadInternacion, tendencia, textoAltaPrevista } from "../../src/ui/common/InternacionVista";
import type { ControlInternacionDto, InternacionDto } from "../../src/data/remoto/dtos";
import { LocalDate } from "../../src/util/tiempo";
import { Escenario, accesoDto } from "../soporte/fuenteEnMemoria";
import { fuente, ingresarComo, ingresarComoDueno, ingresarComoVeterinario, limpiarServicios, prepararServicios } from "../soporte/pruebaBase";
import { fijarRuta } from "../soporte/rutas";
import { cargarEscenarioVet } from "./veterinario/escenarioVet";

beforeEach(() => {
  prepararServicios();
  fijarRuta();
  Avisos.reiniciar();
});
afterEach(() => {
  limpiarServicios();
  Avisos.reiniciar();
});

const LUNES_10 = LocalDateTime.of(2026, 11, 30, 10, 0); // lunes
const sede = (extra: Partial<Parameters<typeof crearSede>[0]> = {}) =>
  crearSede({ id: "s1", nombre: "Centro", dias: [1, 2, 3, 4, 5], apertura: "09:00", cierre: "18:00", ...extra });

describe("abierto ahora", () => {
  it("dentro del horario está abierto y dice cuándo cierra", () => {
    expect(estadoAhora(sede(), LUNES_10)).toEqual({ abierto: true, texto: "Abierto · cierra 18:00 hs" });
  });

  it("antes de abrir dice a qué hora abre hoy; en la pausa, cuándo vuelve", () => {
    expect(estadoAhora(sede(), LocalDateTime.of(2026, 11, 30, 8, 0)).texto).toBe("Cerrado · abre hoy 09:00 hs");
    const conPausa = sede({ pausaDesde: "13:00", pausaHasta: "14:00" });
    expect(estadoAhora(conPausa, LocalDateTime.of(2026, 11, 30, 11, 0)).texto).toBe("Abierto · pausa desde las 13:00 hs");
    expect(estadoAhora(conPausa, LocalDateTime.of(2026, 11, 30, 13, 30))).toEqual({ abierto: false, texto: "Cerrado · abre hoy 14:00 hs" });
  });

  it("después de cerrar o el fin de semana dice el próximo día que abre", () => {
    expect(estadoAhora(sede(), LocalDateTime.of(2026, 11, 30, 19, 0)).texto).toBe("Cerrado · abre mañana 09:00 hs");
    expect(estadoAhora(sede(), LocalDateTime.of(2026, 12, 5, 10, 0)).texto).toBe("Cerrado · abre el lunes 09:00 hs"); // sábado
  });
});

describe("Urgencias", () => {
  it("muestra primero las abiertas ahora, con llamar y cómo llegar; 'Todas' suma las cerradas", async () => {
    const abierto = Escenario.veterinario();
    abierto.telefono = "1155551234";
    abierto.veterinarios = { ...abierto.veterinarios!, sedes: [{
      id: "s-24", veterinario_id: abierto.id, nombre: "Guardia 24 hs", direccion: "Av. Rivadavia 100", dias_atencion: [1, 2, 3, 4, 5, 6, 7],
      hora_apertura: "00:00:00", hora_cierre: "23:59:00", activa: true, created_at: "2026-01-01", clinica_id: null, latitud: null, longitud: null,
    }, {
      id: "s-nunca", veterinario_id: abierto.id, nombre: "Consultorio cerrado", direccion: "Calle 1", dias_atencion: [],
      hora_apertura: "09:00:00", hora_cierre: "10:00:00", activa: true, created_at: "2026-01-02", clinica_id: null, latitud: null, longitud: null,
    }] };
    fuente().perfiles.push(Escenario.dueno(), abierto);
    fuente().mascotas.push(Escenario.mascota("m1", "Rex"));
    await ingresarComoDueno();
    await render(<UrgenciasPantalla />);
    await act(async () => {});

    expect(screen.getByText("Guardia 24 hs")).toBeTruthy();
    expect(screen.queryByText("Consultorio cerrado")).toBeNull();
    expect(screen.getByRole("button", { name: "Llamar a Guardia 24 hs" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cómo llegar a Guardia 24 hs" })).toBeTruthy();
    expect(screen.getByText("Sin permiso para usar tu ubicación: no se ordenan por cercanía.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Todas" }));
    expect(screen.getByText("Consultorio cerrado")).toBeTruthy();
  });
});

describe("Estadísticas del veterinario", () => {
  it("los períodos van del primer día del mes, de dos meses antes o del año, hasta el fin del mes o del año", () => {
    const hoy = LocalDate.of(2026, 11, 28);
    expect(rangoDe("mes", hoy).desde.toString()).toBe("2026-11-01");
    expect(rangoDe("trimestre", hoy).desde.toString()).toBe("2026-09-01");
    expect(rangoDe("anio", hoy).desde.toString()).toBe("2026-01-01");
    expect(rangoDe("mes", hoy).hasta.toString()).toBe("2026-11-30");
    expect(rangoDe("trimestre", hoy).hasta.toString()).toBe("2026-11-30");
    expect(rangoDe("anio", hoy).hasta.toString()).toBe("2026-12-31");
    expect(porcentaje(3, 4)).toBe("75 %");
    expect(porcentaje(0, 0)).toBe("—");
  });

  it("muestra los números del período y al cambiarlo los vuelve a pedir", async () => {
    cargarEscenarioVet(fuente());
    await ingresarComoVeterinario();
    fuente().estadisticas = {
      turnos: 10, completados: 7, cancelados: 2, cancelados_por_dueno: 1, sin_cerrar: 1, proximos: 3, pacientes: 5, pacientes_nuevos: 2,
      minutos_atendidos: 210, por_mes: [{ mes: "2026-11", completados: 7, cancelados: 2 }],
      servicios: [{ servicio: "Vacunación", cantidad: 4 }, { servicio: "Consulta general", cantidad: 3 }],
      por_dia: [{ dia: 1, cantidad: 4 }], por_hora: [{ hora: 10, cantidad: 6 }], ventas: { cantidad: 2, total: 15000 },
    };
    await render(<EstadisticasPantalla />);
    await waitFor(() => expect(screen.getByText("Turnos atendidos")).toBeTruthy());
    expect(screen.getByText("70 % de 10 turnos")).toBeTruthy();
    expect(screen.getByText("2 nuevos")).toBeTruthy();
    expect(screen.getByText("3,5 h")).toBeTruthy();
    expect(screen.getByText("Vacunación")).toBeTruthy();
    expect(screen.getByText("Tus ventas")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Este año" }));
    await waitFor(() => expect(fuente().llamadas.some((l) => l.startsWith(`estadisticas:${LocalDate.now().year}-01-01`))).toBe(true));
  });
});

describe("Internación y guardería", () => {
  it("los números de los controles aceptan coma y avisan si están fuera de rango", () => {
    expect(numeroDe("38,5", 30, 45)).toBe(38.5);
    expect(numeroDe("", 30, 45)).toBeNull();
    expect(numeroDe("50", 30, 45)).toBeNaN();
  });

  it("el veterinario ingresa un paciente, carga un control y le da el alta", async () => {
    cargarEscenarioVet(fuente());
    await ingresarComoVeterinario();
    await render(<InternacionPantalla />);
    await waitFor(() => expect(screen.getByText("No hay pacientes ingresados")).toBeTruthy());

    await fireEvent.press(screen.getByRole("button", { name: "Ingresar un paciente" }));
    await fireEvent.press(screen.getByRole("button", { name: "Rex" }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardería" }));
    await fireEvent.changeText(screen.getByPlaceholderText("Ej: viaje del dueño"), "Viaje del dueño");
    await fireEvent.press(screen.getByRole("button", { name: "Ingresar" }));
    await waitFor(() => expect(fuente().llamadas).toContain("internar:m1:guarderia"));
    await waitFor(() => expect(screen.getByText("Viaje del dueño")).toBeTruthy());

    await fireEvent.press(screen.getByRole("button", { name: "Rex, Guardería" }));
    await fireEvent.press(screen.getByRole("button", { name: "Mejor" }));
    await fireEvent.changeText(screen.getByPlaceholderText("38,5"), "38,2");
    await fireEvent.press(screen.getByRole("button", { name: "Sí" }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar control" }));
    await waitFor(() => expect(fuente().llamadas).toContain("controlInternacion:int-1:mejor"));
    expect(fuente().internaciones[0].controles[0]).toMatchObject({ temperatura: 38.2, comio: "si" });

    await fireEvent.press(screen.getByRole("button", { name: "Dar el alta" }));
    await fireEvent.changeText(screen.getByPlaceholderText("Dieta, medicación, cuándo volver a control…"), "Dieta blanda 3 días");
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar el alta" }));
    await waitFor(() => expect(fuente().llamadas).toContain("altaInternacion:int-1"));
    expect(fuente().internaciones[0].nota_alta).toBe("Dieta blanda 3 días");
  });

  it("el dueño ve en la ficha que está internado y cómo sigue", async () => {
    fuente().perfiles.push(Escenario.dueno());
    fuente().mascotas.push(Escenario.mascota("m1", "Rex"));
    fuente().internaciones.push({
      id: "int-9", mascota_id: "m1", mascota: "Rex", tipo_mascota: "Perro", foto_path: null, veterinario_id: Escenario.VET_ID,
      veterinario: "Dr. Vera", lugar: "Clínica Sur", tipo: "internacion", motivo: "Gastroenteritis", indicaciones: "Dieta blanda",
      ingreso_at: "2026-11-27T10:00:00Z", alta_prevista: null, alta_at: null, nota_alta: null,
      controles: [{ id: "c1", registrado_at: "2026-11-28T08:00:00Z", registrado_por: "Dr. Vera", temperatura: 38.4, frecuencia_cardiaca: 100,
        frecuencia_respiratoria: null, comio: "poco", estado_general: "estable", medicacion: null, nota: "Pasó bien la noche" }],
    });
    await ingresarComoDueno();
    await render(<InternacionMascota mascotaId="m1" />);
    await waitFor(() => expect(screen.getByText("Rex está en internación")).toBeTruthy());
    expect(screen.getByText("Gastroenteritis")).toBeTruthy();
    expect(screen.getByText("Dieta blanda")).toBeTruthy();
    expect(screen.getByText("38,4 °C · FC 100 · Comió poco")).toBeTruthy();
    expect(screen.getByText("Pasó bien la noche")).toBeTruthy();
  });
});

describe("Internación: estado, prioridad y alta prevista", () => {
  const control = (estado: ControlInternacionDto["estado_general"], registrado_at: string): ControlInternacionDto => ({
    id: registrado_at, registrado_at, registrado_por: null, temperatura: null, frecuencia_cardiaca: null, frecuencia_respiratoria: null,
    comio: null, estado_general: estado, medicacion: null, nota: null,
  });
  const internacion = (extra: Partial<InternacionDto> = {}): InternacionDto => ({
    id: "i", mascota_id: "m", mascota: "Rex", tipo_mascota: null, foto_path: null, veterinario_id: "v", veterinario: null, lugar: null,
    tipo: "internacion", motivo: "Control", indicaciones: null, ingreso_at: "2026-11-28T12:00:00", alta_prevista: null, alta_at: null,
    nota_alta: null, controles: [], ...extra,
  });
  const ahora = LocalDateTime.of(2026, 11, 30, 12, 0);

  it("cuenta el día de estadía desde el ingreso y dice cuándo es el alta prevista", () => {
    expect(diaDeEstadia(internacion(), LocalDate.of(2026, 11, 30))).toBe(3);
    expect(textoAltaPrevista(internacion({ alta_prevista: "2026-11-30" }), LocalDate.of(2026, 11, 30))).toEqual({ texto: "Alta prevista hoy", vencida: false });
    expect(textoAltaPrevista(internacion({ alta_prevista: "2026-12-01" }), LocalDate.of(2026, 11, 30))?.texto).toBe("Alta prevista mañana");
    expect(textoAltaPrevista(internacion({ alta_prevista: "2026-11-29" }), LocalDate.of(2026, 11, 30))?.vencida).toBe(true);
    expect(textoAltaPrevista(internacion({ alta_prevista: "2026-11-29", alta_at: "2026-11-29T10:00:00" }))).toBeNull();
  });

  it("marca para controlar según las horas sin control de cada tipo y ve si va mejor o peor", () => {
    expect(necesitaControl(internacion({ controles: [control("estable", "2026-11-30T07:00:00")] }), ahora)).toBe(false);
    expect(necesitaControl(internacion({ controles: [control("estable", "2026-11-30T05:00:00")] }), ahora)).toBe(true);
    expect(necesitaControl(internacion({ tipo: "guarderia", controles: [control("estable", "2026-11-30T05:00:00")] }), ahora)).toBe(false);
    expect(tendencia(internacion({ controles: [control("mejor", "b"), control("estable", "a")] }))).toBe("mejora");
    expect(tendencia(internacion({ controles: [control("critico", "b"), control("peor", "a")] }))).toBe("empeora");
    expect(tendencia(internacion({ controles: [control("estable", "a")] }))).toBeNull();
  });

  it("ordena primero los críticos y filtra por tipo", () => {
    const reciente = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const tranquilo = internacion({ id: "a", ingreso_at: "2026-11-01T10:00:00", controles: [control("estable", reciente)] });
    const critico = internacion({ id: "b", ingreso_at: "2026-11-02T10:00:00", controles: [control("critico", reciente)] });
    const guarderia = internacion({ id: "c", tipo: "guarderia", controles: [control("mejor", reciente)] });
    expect(prioridadInternacion(critico)).toBe(0);
    expect(filtrarInternaciones([tranquilo, critico, guarderia], "todos").map((i) => i.id)).toEqual(["b", "a", "c"]);
    expect(filtrarInternaciones([tranquilo, critico, guarderia], "guarderia").map((i) => i.id)).toEqual(["c"]);
    expect(filtrarInternaciones([tranquilo, critico, guarderia], "graves").map((i) => i.id)).toEqual(["b"]);
  });

  it("avisa si la temperatura está fuera de lo normal", () => {
    expect(ayudaTemperatura("38,5")).toBeUndefined();
    expect(ayudaTemperatura("40")).toMatch(/encima/);
    expect(ayudaTemperatura("36,9")).toMatch(/debajo/);
    expect(ayudaTemperatura("")).toBeUndefined();
  });
});

describe("Historia clínica compartida", () => {
  const armar = async () => ({
    paciente: { nombre: "Rex", especie: "Perro", raza: "Mestizo", sexo: "Macho", edad: "3 años", peso: "20 kg", microchip: "", propietario: "Ana" },
    historia: {
      vacunas: [{ fecha: "10 Oct 2026", titulo: "Antirrábica", lineas: ["Próxima dosis: 10 Oct 2027"] }],
      desparasitaciones: [], procedimientos: [], medicamentos: [], documentos: [],
      consultas: [{ fecha: "01 Nov 2026", titulo: "Control", lineas: ["Atendió: Dr. Vera"] }],
    },
  });

  it("el dueño crea el enlace con su QR, lo ve entre los activos y lo corta", async () => {
    process.env.EXPO_PUBLIC_WEB_URL = "https://petcare.ejemplo";
    fuente().mascotas.push(Escenario.mascota("m1", "Rex"));
    await ingresarComoDueno();
    await render(<CompartirHistoriaHoja mascotaId="m1" mascota="Rex" armar={armar} alCerrar={() => {}} />);
    await fireEvent.press(screen.getByRole("button", { name: "24 horas" }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear enlace y QR" }));
    await waitFor(() => expect(fuente().llamadas).toContain("compartirHistoria:m1:24"));
    const token = fuente().historiasGuardadas[0].token;
    expect(screen.getByText(`https://petcare.ejemplo/historia/${token}`)).toBeTruthy();
    expect(screen.getByLabelText("Código QR con el enlace a la historia de Rex")).toBeTruthy();
    expect(screen.getByText("Enlaces activos")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Dejar de compartir este enlace" }));
    Avisos.cerrarCartel(Avisos.estado.carteles[0].id, true);
    await waitFor(() => expect(fuente().llamadas).toContain("revocarHistoria:hc-1"));
    delete process.env.EXPO_PUBLIC_WEB_URL;
  });

  it("quien abre el enlace ve la historia sin cuenta; uno cortado dice que ya no está", async () => {
    const { paciente, historia } = await armar();
    fuente().historiasGuardadas.push({
      id: "hc-1", token: "a".repeat(64), vence_at: "2026-12-05T12:00:00Z", vistas: 0, created_at: "2026-11-28T12:00:00Z",
      mascota_id: "m1", contenido: { paciente, historia, emitida: "2026-11-28" } as never, revocada: false,
    });
    await render(<HistoriaCompartidaPantalla token={"a".repeat(64)} />);
    await waitFor(() => expect(screen.getByText("Historia clínica de Rex")).toBeTruthy());
    expect(screen.getByText("Vacunas (1)")).toBeTruthy();
    expect(screen.getByText("Antirrábica")).toBeTruthy();
    expect(screen.getByText("Consultas (1)")).toBeTruthy();

    await render(<HistoriaCompartidaPantalla token={"b".repeat(64)} />);
    await waitFor(() => expect(screen.getByText("Este enlace ya no está disponible")).toBeTruthy());
  });
});

describe("Recargar una pantalla", () => {
  it("al retomar la sesión se vuelve a la pantalla donde se estaba, si es del mismo panel", () => {
    EstadoAuth.recordarPantalla("/dueno/evento-nuevo?vez=1&fecha=2026-11-30");
    expect(EstadoAuth.tomarPantalla("/vet")).toBeNull();
    EstadoAuth.recordarPantalla("/dueno/mascota/m1");
    expect(EstadoAuth.tomarPantalla("/dueno")).toBe("/dueno/mascota/m1");
    // Se usa una sola vez y el ingreso no cuenta como pantalla para volver
    expect(EstadoAuth.tomarPantalla("/dueno")).toBeNull();
    EstadoAuth.recordarPantalla("/auth");
    expect(EstadoAuth.tomarPantalla("/dueno")).toBeNull();
  });
});

describe("Historia compartida sin registros", () => {
  it("lo dice en vez de mostrar la historia vacía", async () => {
    fuente().historiasGuardadas.push({
      id: "hc-9", token: "c".repeat(64), vence_at: "2026-12-05T12:00:00Z", vistas: 0, created_at: "2026-11-28T12:00:00Z", mascota_id: "m1",
      contenido: { paciente: { nombre: "Toby", especie: "Perro", raza: "", sexo: "", edad: "", peso: "", microchip: "", propietario: "Lucía" },
        historia: { vacunas: [], desparasitaciones: [], procedimientos: [], medicamentos: [], consultas: [], documentos: [] }, emitida: "2026-11-28" } as never,
      revocada: false,
    });
    await render(<HistoriaCompartidaPantalla token={"c".repeat(64)} />);
    await waitFor(() => expect(screen.getByText("Todavía no hay registros")).toBeTruthy());
  });
});

describe("Recordatorios del dueño", () => {
  it("se apagan los correos sin pisar las demás preferencias", async () => {
    const dueno = Escenario.dueno();
    dueno.preferencias = { turnos: false };
    fuente().perfiles.push(dueno, Escenario.veterinario());
    fuente().mascotas.push(Escenario.mascota("m1", "Rex"));
    fuente().accesosGuardados.push(accesoDto("a1", "m1", Escenario.VET_ID, "activo", "dueno"));
    await ingresarComo(dueno);
    await render(<ConfiguracionDueno />);
    await fireEvent.press(screen.getByRole("button", { name: "Recordatorios" }));
    await fireEvent.press(screen.getByText("Por correo (el día antes del turno y una semana antes de cada dosis)"));
    await fireEvent.press(screen.getByText("Guardar"));
    await waitFor(() => expect(fuente().llamadas).toContain("perfil:preferencias"));
    expect(Sesion.perfil?.preferencias).toEqual({ turnos: false, recordatorios: true, recordatorios_correo: false });
  });
});
