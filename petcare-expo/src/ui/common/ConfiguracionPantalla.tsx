/*
 * Configuración de la cuenta, la misma para cada modo (dueño, veterinario, recepción): apariencia (modo oscuro),
 * notificaciones (el permiso del navegador o del teléfono y lo propio de cada modo), y la cuenta (contraseña, cerrar
 * sesión y darla de baja). El perfil queda para los datos de la persona y su trabajo.
 */
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { Sesion } from "../../data/sesion";
import { DialogoCambiarPassword } from "../veterinario/DialogosPerfilVet";
import { BajaDeCuenta } from "./BajaDeCuenta";
import { Icono, type NombreIcono } from "./Icono";
import { PantallaBase } from "./PantallaBase";
import { Tarjeta } from "./Tarjeta";
import { TarjetaPermiso } from "./TarjetaPermiso";
import { Texto } from "./Texto";
import { Colores, Tema, useTema } from "./tema";
import { cursorTocable } from "./Web";

/** Una fila de la configuración: ícono, título, detalle y, a la derecha, un interruptor o una flecha. */
export function FilaConfiguracion({ icono, titulo, detalle, alTocar, valor, alCambiar, peligro, divisor }: {
  icono: NombreIcono; titulo: string; detalle?: string; alTocar?: () => void;
  /** Si se da, la fila tiene un interruptor con este valor. */
  valor?: boolean; alCambiar?: (v: boolean) => void; peligro?: boolean; divisor?: boolean;
}) {
  const contenido = (
    <>
      <View style={[estilos.icono, { backgroundColor: peligro ? Colores.lightRed : Colores.lightTeal }]}>
        <Icono nombre={icono} tamano={20} color={peligro ? Colores.dangerRed : Colores.primaryTeal} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto variante="cuerpo" peso="bold" color={peligro ? Colores.dangerRed : undefined}>{titulo}</Texto>
        {detalle ? <Texto variante="chico" tamano={12.5}>{detalle}</Texto> : null}
      </View>
      {valor !== undefined ? (
        <Switch
          value={valor} onValueChange={alCambiar} accessibilityLabel={titulo}
          trackColor={{ true: Colores.primaryTeal, false: Colores.dividerColor }} thumbColor="#FFFFFF"
        />
      ) : alTocar ? <Icono nombre="chevronDerecha" tamano={22} color={Colores.textGray} /> : null}
    </>
  );
  const estilo = [estilos.fila, divisor ? estilos.divisor : null];
  if (valor !== undefined || !alTocar) return <View style={estilo}>{contenido}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={titulo} onPress={alTocar} style={[...estilo, cursorTocable]}>
      {contenido}
    </Pressable>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <>
      <Texto variante="titulo" tamano={17} style={estilos.seccion} accessibilityRole="header">{titulo}</Texto>
      <Tarjeta relleno={16} estilo={{ paddingVertical: 4 }}>{children}</Tarjeta>
    </>
  );
}

export function ConfiguracionPantalla({ alVolver, notificaciones, alCerrarSesion }: {
  alVolver: () => void;
  /** Las preferencias de avisos de cada modo (recordatorios del dueño, avisos del veterinario...). */
  notificaciones?: ReactNode;
  alCerrarSesion: () => void;
}) {
  const modo = useTema();
  const [password, setPassword] = useState(false);
  return (
    <PantallaBase titulo="Configuración" alVolver={alVolver} formulario>
      <Seccion titulo="Apariencia">
        <FilaConfiguracion
          icono="ojo" titulo="Modo oscuro" detalle="Colores oscuros en toda la app. Se recuerda en este dispositivo."
          valor={modo === "oscuro"} alCambiar={(v) => void Tema.cambiar(v ? "oscuro" : "claro")}
        />
      </Seccion>

      <Texto variante="titulo" tamano={17} style={estilos.seccion} accessibilityRole="header">Notificaciones</Texto>
      <TarjetaPermiso estilo={{ marginBottom: 10 }} />
      {notificaciones ? <Tarjeta relleno={16} estilo={{ paddingVertical: 4 }}>{notificaciones}</Tarjeta> : null}

      <Seccion titulo="Cuenta">
        <FilaConfiguracion icono="candado" titulo="Cambiar contraseña" alTocar={() => setPassword(true)} />
        <FilaConfiguracion icono="salir" titulo="Cerrar sesión" peligro divisor alTocar={alCerrarSesion} />
        <FilaConfiguracion icono="borrar" titulo="Eliminar mi cuenta" detalle="Borra tus datos de PetCare" peligro divisor alTocar={() => BajaDeCuenta.confirmar()} />
      </Seccion>
      <View style={{ height: 24 }} />
      {password ? <DialogoCambiarPassword email={Sesion.perfil?.email ?? ""} alCerrar={() => setPassword(false)} /> : null}
    </PantallaBase>
  );
}

const estilos = StyleSheet.create({
  seccion: { marginTop: 22, marginBottom: 10 },
  fila: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  divisor: { borderTopWidth: 1, borderTopColor: Colores.dividerLight },
  icono: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
