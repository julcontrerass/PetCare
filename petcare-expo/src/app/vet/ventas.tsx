/* "Ventas y stock" de la veterinaria (ui/comercio/ComercioPantalla). */
import { router } from "expo-router";
import { ComercioPantalla } from "../../ui/comercio/ComercioPantalla";
import { useSesionRequerida } from "../../ui/common/useSesionRequerida";

export default function Ventas() {
  useSesionRequerida();
  return <ComercioPantalla alVolver={() => (router.canGoBack() ? router.back() : router.navigate("/vet/perfil"))} />;
}
