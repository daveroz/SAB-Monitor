import { Capacitor, registerPlugin } from '@capacitor/core';

export interface BackgroundStatus {
  /** Location allowed "all the time" (with the app closed). */
  backgroundLocation: boolean;
  /** Battery optimisation is off for the app, so Android doesn't hold back its refreshes. */
  batteryUnrestricted: boolean;
  /** The service that keeps the temperature/humidity notification current is running. */
  serviceRunning: boolean;
}

export interface RainAlertsPlugin {
  setLocation(options: { lat: number; lng: number; accuracy?: number }): Promise<void>;
  start(): Promise<void>;
  checkNow(): Promise<void>;
  /** The one-time asks for location "all the time" and no battery optimisation. */
  setupBackground(): Promise<BackgroundStatus>;
  diagnose(): Promise<
    BackgroundStatus & {
      notificationsEnabled: boolean;
      locationPermitted: boolean;
      exactAlarms: boolean;
      lat: string;
      lng: string;
      locationTime: number;
      time: number;
      rain: string;
      weather: string;
    }
  >;
}

// Native Android plugin (assets/android-native/RainAlertsPlugin.java)
export const RainAlerts = registerPlugin<RainAlertsPlugin>('RainAlerts');

const yesNo = (v: boolean) => (v ? 'sí' : 'NO');
const clock = (t: number) => (t ? new Date(t).toLocaleTimeString() : 'nunca');

/** Runs a check immediately and returns a readable report. */
export async function diagnoseNotifications(): Promise<string> {
  if (!Capacitor.isNativePlatform()) return 'Solo disponible en la app de Android.';
  try {
    const r = await RainAlerts.diagnose();
    return [
      `Notificaciones permitidas: ${yesNo(r.notificationsEnabled)}`,
      `Servicio en segundo plano: ${yesNo(r.serviceRunning)}`,
      `Ubicación permitida: ${yesNo(r.locationPermitted)} (todo el tiempo: ${yesNo(r.backgroundLocation)})`,
      `Sin optimización de batería: ${yesNo(r.batteryUnrestricted)}`,
      `Alarmas exactas: ${yesNo(r.exactAlarms)}`,
      `Ubicación guardada: ${r.lat}, ${r.lng} (${clock(r.locationTime)})`,
      `Última revisión: ${clock(r.time)}`,
      `Lluvia: ${r.rain}`,
      `Temp/Humedad: ${r.weather}`,
    ].join('\n');
  } catch (e) {
    return 'Error al ejecutar el diagnóstico: ' + String(e);
  }
}
