/**
 * En la web no hay canales, permisos del sistema ni notificaciones programadas de expo-notifications (los avisos usan
 * la Notification API del navegador en `avisosDelSistema.ts`). Todo el código que llama a estas funciones ya vuelve
 * antes en la web; si alguna se llamara igual, no hace nada.
 */
import type * as Expo from "expo-notifications";

export const AndroidImportance = { HIGH: 6 } as unknown as typeof Expo.AndroidImportance;
export const AndroidNotificationPriority = { HIGH: "high" } as unknown as typeof Expo.AndroidNotificationPriority;
export const SchedulableTriggerInputTypes = { DATE: "date" } as unknown as typeof Expo.SchedulableTriggerInputTypes;

const sinPermiso = { granted: false, canAskAgain: false, expires: "never", status: "denied" } as unknown as Expo.NotificationPermissionsStatus;

export const setNotificationHandler: typeof Expo.setNotificationHandler = () => {};
export const setNotificationChannelAsync = (async () => null) as unknown as typeof Expo.setNotificationChannelAsync;
export const getPermissionsAsync: typeof Expo.getPermissionsAsync = async () => sinPermiso;
export const requestPermissionsAsync: typeof Expo.requestPermissionsAsync = async () => sinPermiso;
export const scheduleNotificationAsync: typeof Expo.scheduleNotificationAsync = async () => "";
export const cancelAllScheduledNotificationsAsync: typeof Expo.cancelAllScheduledNotificationsAsync = async () => {};
