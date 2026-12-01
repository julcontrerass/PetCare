/*
 * "Ventas y stock" de la veterinaria. La usan la recepción y la titularidad (modo recepción) y los veterinarios del
 * equipo (solo para vender y ver sus ventas). Pestañas: Resumen (el panel), Vender, Stock y Ventas; un veterinario ve
 * Vender y Mis ventas. Si la cuenta está en más de una veterinaria, arriba se elige en cuál. El panel y Vender pueden
 * mandar a Stock a abrir un producto o a cargar uno nuevo con el código recién leído.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { ComercioRepo } from "../../data/repositorio/comercioRepo";
import { Errores } from "../../util/errores";
import { ChipRegistro } from "../auth/ChipRegistro";
import { Avisos } from "../common/Avisos";
import { EstadoVacio } from "../common/EstadoVacio";
import { LogoVeterinaria } from "../common/LogoVeterinaria";
import { PantallaBase } from "../common/PantallaBase";
import { useDatos } from "../common/useDatos";
import { ANCHO_CONTENIDO } from "../common/Web";
import { PestanasVet } from "../veterinario/PestanasVet";
import { ResumenComercioPanel } from "./ResumenComercio";
import { StockComercio, type PedidoStock } from "./StockComercio";
import { VenderComercio } from "./VenderComercio";
import { VentasComercio } from "./VentasComercio";
import { TurnosPorCobrar } from "./TurnosPorCobrar";

export function ComercioPantalla({ alVolver }: { alVolver?: () => void }) {
  useDatos();
  const [pestana, setPestana] = useState<string | null>(null);
  const [pedido, setPedido] = useState<PedidoStock>(null);
  const [porCobrar, setPorCobrar] = useState(0);
  const clinica = ComercioRepo.clinica;
  const verStock = ComercioRepo.puedeVerStock(clinica);
  const gestiona = ComercioRepo.puedeGestionar(clinica);
  const pestanas = verStock ? ["Resumen", "Vender", "Turnos", "Stock", "Ventas"] : ["Vender", "Turnos", "Mis ventas"];
  const actual = pestana && pestanas.includes(pestana) ? pestana : pestanas[0];

  // Se piden al entrar y cada vez que se elige otra veterinaria
  const clinicaId = clinica?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      if (!clinicaId) return;
      ComercioRepo.cargarProductos().catch((e) => Avisos.error(Errores.mensaje(e)));
      // Cuántos turnos faltan cobrar, para la etiqueta de la pestaña
      ComercioRepo.turnosPorCobrar().then((l) => setPorCobrar(l.length), () => {});
    }, [clinicaId]),
  );

  if (!clinica) {
    return (
      <PantallaBase titulo="Ventas y stock" alVolver={alVolver}>
        <EstadoVacio icono="sede" titulo="Sin veterinaria" mensaje="Las ventas y el stock son de una veterinaria aprobada donde formes parte del equipo." />
      </PantallaBase>
    );
  }

  const irAStock = (p: PedidoStock) => {
    setPedido(p);
    setPestana("Stock");
  };
  const alertas = ComercioRepo.conAlertas.length;
  const etiquetas = pestanas.map((t) => (
    t === "Stock" && alertas > 0 ? `Stock (${alertas})` : t === "Turnos" && porCobrar > 0 ? `Turnos (${porCobrar})` : t));
  return (
    <PantallaBase
      titulo="Ventas y stock" subtitulo={clinica.nombre} alVolver={alVolver} scroll={false} bordes={["top"]} anchoMaximo={ANCHO_CONTENIDO}
      derecha={<LogoVeterinaria logoPath={clinica.logo_path} nombre={clinica.nombre} tamano={40} />}
    >
      {ComercioRepo.veterinarias.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
          {ComercioRepo.veterinarias.map((c) => (
            <ChipRegistro key={c.id} texto={c.nombre} marcado={c.id === clinica.id} alCambiar={() => { ComercioRepo.elegir(c.id); void ComercioRepo.cargarProductos(); }} />
          ))}
        </ScrollView>
      ) : null}
      <PestanasVet etiquetas={etiquetas} seleccionada={pestanas.indexOf(actual)} alElegir={(i) => setPestana(pestanas[i])} />
      {actual === "Vender" ? (
        <View style={{ flex: 1 }}>
          <VenderComercio gestiona={gestiona} alCrearConCodigo={(codigo) => irAStock({ tipo: "nuevo", codigo })} />
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
          <View style={{ paddingBottom: 28 }}>
            {actual === "Resumen" ? (
              <ResumenComercioPanel
                alVender={() => setPestana("Vender")} alVerStock={() => setPestana("Stock")}
                alAbrirProducto={(p) => irAStock({ tipo: "producto", id: p.id })}
              />
            ) : actual === "Turnos" ? (
              <TurnosPorCobrar alCambiar={setPorCobrar} />
            ) : actual === "Stock" ? (
              <StockComercio gestiona={gestiona} pedido={pedido} alAtender={() => setPedido(null)} />
            ) : (
              <VentasComercio gestiona={gestiona} />
            )}
          </View>
        </ScrollView>
      )}
    </PantallaBase>
  );
}

export default ComercioPantalla;
