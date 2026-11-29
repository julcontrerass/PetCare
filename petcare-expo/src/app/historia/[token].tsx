import { useLocalSearchParams } from "expo-router";
import HistoriaCompartidaPantalla from "../../ui/common/HistoriaCompartidaPantalla";

/** `/historia/[token]`: la historia clínica que compartió un dueño. Pública: no pide sesión. */
export default function HistoriaCompartida() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <HistoriaCompartidaPantalla token={String(token ?? "")} />;
}
