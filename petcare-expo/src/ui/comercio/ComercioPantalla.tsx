/*
 * "Ventas y stock" de la veterinaria. La usan la recepción y la titularidad (modo recepción) y los veterinarios del
 * equipo (solo para vender y ver sus ventas). Pestañas: Vender, Stock (no para veterinarios) y Ventas. Si la cuenta
 * está en más de una veterinaria, arriba se elige en cuál.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, View } from "react-native";
import { ComercioRepo } from "../../data/repositorio/comercioRepo";
import { Errores } from "../../util/errores";
import { ChipRegistro, GrupoChips } from "../auth/ChipRegistro";
import { Avisos } from "../common/Avisos";
import { EstadoVacio } from "../common/EstadoVacio";
import { PantallaBase } from "../common/PantallaBase";
import { Texto } from "../common/Texto";
import { Colores } from "../common/tema";
import { useDatos } from "../common/useDatos";
import { PestanasVet } from "../veterinario/PestanasVet";
import { StockComercio } from "./StockComercio";
import { VenderComercio } from "./VenderComercio";
import { VentasComercio } from "./VentasComercio";

export function ComercioPantalla({ alVolver }: { alVolver?: () => void }) {
  useDatos();
  const [pestana, setPestana] = useState(0);
  const clinica = ComercioRepo.clinica;
  const verStock = ComercioRepo.puedeVerStock(clinica);
  const gestiona = ComercioRepo.puedeGestionar(clinica);
  const pestanas = verStock ? ["Vender", "Stock", "Ventas"] : ["Vender", "Mis ventas"];
  const actual = pestanas[Math.min(pestana, pestanas.length - 1)];

  // Se piden al entrar y cada vez que se elige otra veterinaria
  const clinicaId = clinica?.id ?? null;
  useFocusEffect(
    useCallback(() => {
      if (clinicaId) ComercioRepo.cargarProductos().catch((e) => Avisos.error(Errores.mensaje(e)));
    }, [clinicaId]),
  );

  if (!clinica) {
    return (
      <PantallaBase titulo="Ventas y stock" alVolver={alVolver}>
        <EstadoVacio icono="sede" titulo="Sin veterinaria" mensaje="Las ventas y el stock son de una veterinaria aprobada donde formes parte del equipo." />
      </PantallaBase>
    );
  }

  const alertas = ComercioRepo.conAlertas.length;
  return (
    <PantallaBase titulo="Ventas y stock" subtitulo={clinica.nombre} alVolver={alVolver} scroll={false} bordes={["top"]}>
      {ComercioRepo.veterinarias.length > 1 ? (
        <GrupoChips espacioVertical={4}>
          {ComercioRepo.veterinarias.map((c) => (
            <ChipRegistro key={c.id} texto={c.nombre} marcado={c.id === clinica.id} alCambiar={() => { ComercioRepo.elegir(c.id); void ComercioRepo.cargarProductos(); }} />
          ))}
        </GrupoChips>
      ) : null}
      <PestanasVet etiquetas={pestanas} seleccionada={pestanas.indexOf(actual)} alElegir={setPestana} />
      {verStock && alertas > 0 && actual === "Vender" ? (
        <Texto variante="chico" tamano={12.5} color={Colores.accentOrangeDark} style={{ marginTop: 8 }}>
          {alertas === 1 ? "1 producto para revisar en Stock (sin stock o por vencer)" : `${alertas} productos para revisar en Stock (sin stock o por vencer)`}
        </Texto>
      ) : null}
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
        <View style={{ paddingBottom: 24 }}>
          {actual === "Vender" ? <VenderComercio /> : actual === "Stock" ? <StockComercio gestiona={gestiona} /> : <VentasComercio gestiona={gestiona} />}
        </View>
      </ScrollView>
    </PantallaBase>
  );
}

export default ComercioPantalla;
