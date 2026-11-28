import { useLocalSearchParams } from "expo-router";
import { LocalDate } from "../../../util/tiempo";
import NuevoEventoPantalla from "../../../ui/dueno/NuevoEventoPantalla";

/** `/dueno/evento-nuevo?fecha=AAAA-MM-DD&mascota=Nombre&vez=…`: cada "vez" arranca el asistente de cero. */
export default function EventoNuevo() {
  const { fecha, mascota, vez } = useLocalSearchParams<{ fecha?: string; mascota?: string; vez?: string }>();
  let dia: LocalDate | null = null;
  try {
    dia = fecha ? LocalDate.parse(fecha) : null;
  } catch {
    dia = null;
  }
  return <NuevoEventoPantalla key={vez ?? ""} fecha={dia} mascota={mascota ?? null} />;
}
