import { useEffect, useState, type ReactNode } from "react";
import { LogBox, Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import {
  useFonts,
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
} from "@expo-google-fonts/nunito";
import { Servicios } from "../../data/servicios";
import { CatalogoRepo } from "../../data/repositorio/catalogoRepo";
import { Avisos } from "./Avisos";
import { AvisosHost } from "./AvisosHost";
import { Colores, Tema, useTema } from "./tema";

// En Expo Go (Android) expo-notifications avisa que no hay notificaciones push: la app solo usa avisos locales, que
// funcionan igual, así que esos dos avisos no dicen nada útil. En una build de desarrollo no aparecen.
LogBox.ignoreLogs([
  "[expo-notifications] Push notifications (remote notifications) are unavailable in Expo Go",
  "`expo-notifications` functionality is not fully supported in Expo Go",
]);

// Mantiene el splash hasta tener las fuentes. En la web no hay splash nativo: no se toca.
if (Platform.OS !== "web") {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

/** Pone el fondo de la página en la web (así no se ve blanco alrededor de la columna central). */
function fondoDelDocumento(): void {
  const doc = (globalThis as unknown as { document?: { body?: { style: { backgroundColor: string; margin: string } }; documentElement?: { style: { backgroundColor: string } } } }).document;
  if (!doc?.body) return;
  doc.body.style.backgroundColor = Colores.loginBg;
  doc.body.style.margin = "0";
  if (doc.documentElement) doc.documentElement.style.backgroundColor = Colores.loginBg;
}

/**
 * Raíz de la app: carga Nunito, mantiene el splash hasta que estén y monta los proveedores (gestos, zona segura),
 * la barra de estado (oscura sobre fondo claro: la app fuerza modo claro) y `<AvisosHost />`.
 */
export function RaizApp({ children }: { children?: ReactNode }) {
  const [cargadas, errorFuentes] = useFonts({ Nunito_400Regular, Nunito_500Medium, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  const modo = useTema();
  // Se espera el tema guardado: así la app no aparece un instante en claro para después pasar a oscuro
  const [temaListo, setTemaListo] = useState(false);
  const listo = (cargadas || !!errorFuentes) && temaListo;

  useEffect(() => {
    void Tema.cargar().finally(() => setTemaListo(true));
    // Los errores de las escrituras en segundo plano se muestran como cartel
    Servicios.alMostrarError = (mensaje) => Avisos.error(mensaje);
    // El catálogo de servicios (lo usa también el registro del veterinario, antes de tener cuenta)
    void CatalogoRepo.cargar();
    return () => {
      Servicios.alMostrarError = null;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") fondoDelDocumento();
  }, [modo]);

  useEffect(() => {
    if (listo && Platform.OS !== "web") SplashScreen.hideAsync().catch(() => {});
  }, [listo]);

  if (!listo) return null;
  return (
    <GestureHandlerRootView style={estilos.raiz}>
      <SafeAreaProvider>
        <StatusBar style={Tema.oscuro() ? "light" : "dark"} />
        {/* Al cambiar el tema se vuelve a dibujar todo: cada pantalla toma sus estilos claros u oscuros */}
        <View key={modo} style={[estilos.raiz, { backgroundColor: Colores.loginBg }]}>
          {children}
          <AvisosHost />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const estilos = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: Colores.loginBg },
});
