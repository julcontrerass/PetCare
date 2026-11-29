/*
 * Si un lugar está atendiendo en este momento según los días, el horario y la pausa que cargó el veterinario, y cuándo
 * cierra o vuelve a abrir. No sabe de feriados ni de bloqueos de agenda: por eso la pantalla pide llamar antes de ir.
 */
import type { LocalDateTime } from "../util/tiempo";
import type { SedeVet } from "./modelos";

export interface EstadoAhora {
  abierto: boolean;
  /** "Abierto · cierra 18:00 hs", "Cerrado · abre mañana 09:00 hs"... */
  texto: string;
}

const DIAS = ["", "el lunes", "el martes", "el miércoles", "el jueves", "el viernes", "el sábado", "el domingo"];

const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** Los tramos de atención de un día, en minutos: con pausa son dos. */
function tramos(sede: SedeVet): [number, number][] {
  const abre = aMinutos(sede.apertura);
  const cierra = aMinutos(sede.cierre);
  if (sede.pausaDesde && sede.pausaHasta) {
    const p1 = aMinutos(sede.pausaDesde);
    const p2 = aMinutos(sede.pausaHasta);
    return [[abre, p1], [p2, cierra]].filter(([a, b]) => b > a) as [number, number][];
  }
  return cierra > abre ? [[abre, cierra]] : [];
}

const texto = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")} hs`;

export function estadoAhora(sede: SedeVet, ahora: LocalDateTime): EstadoAhora {
  const hoy = ahora.date.dayOfWeek; // 1 = lunes ... 7 = domingo
  const minuto = ahora.hour * 60 + ahora.minute;
  const delDia = tramos(sede);
  if (sede.dias.includes(hoy)) {
    const ahoraTramo = delDia.find(([a, b]) => minuto >= a && minuto < b);
    if (ahoraTramo) {
      const ultimo = ahoraTramo === delDia[delDia.length - 1];
      return { abierto: true, texto: `Abierto · ${ultimo ? "cierra" : "pausa desde las"} ${texto(ahoraTramo[1])}` };
    }
    const despues = delDia.find(([a]) => a > minuto);
    if (despues) return { abierto: false, texto: `Cerrado · abre hoy ${texto(despues[0])}` };
  }
  if (delDia.length === 0 || sede.dias.length === 0) return { abierto: false, texto: "Cerrado" };
  for (let i = 1; i <= 7; i++) {
    const dia = ((hoy - 1 + i) % 7) + 1;
    if (sede.dias.includes(dia)) {
      return { abierto: false, texto: `Cerrado · abre ${i === 1 ? "mañana" : DIAS[dia]} ${texto(delDia[0][0])}` };
    }
  }
  return { abierto: false, texto: "Cerrado" };
}
