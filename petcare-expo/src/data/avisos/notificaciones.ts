/**
 * expo-notifications, pasado por acá para que la web no lo cargue: al importarse se anota para escuchar el token de
 * notificaciones push, algo que en la web no existe y solo deja una advertencia en la consola. La web usa
 * `notificaciones.web.ts` (Metro elige ese archivo solo).
 */
export * from "expo-notifications";
