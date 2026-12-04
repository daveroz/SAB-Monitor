import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { ensureNotificationPermission } from '../services/notifications';
import { RainAlerts } from '../services/rainAlerts';

const FOREGROUND_CHECK_MS = 60000;

let backgroundSetup: Promise<unknown> | null = null;

/**
 * The asks that keep the notification current and on the nearest station with the app closed (location "all
 * the time", no battery optimisation). Each is asked once ever (the native side remembers); this runs them at
 * most once per app start, after the GPS permission has been answered.
 */
function setupBackgroundOnce() {
  if (!backgroundSetup) {
    backgroundSetup = RainAlerts.setupBackground().catch((e) => console.warn('Background setup failed', e));
  }
  return backgroundSetup;
}

/**
 * Rain alerts and the temperature/humidity notification. The checks run natively:
 *  - a foreground service keeps the notification current with the app closed: every 5 minutes, when the
 *    screen comes on, and when you move (it follows your location, so it shows the station nearest to you)
 *  - a 15-minute background job is the safety net
 *  - every minute while the app is open
 * The app's own GPS fix is where they start from, until Android has a newer position.
 * Rain alerts fire when the nearest station changes to any rain status; never for "Sin lluvia".
 */
export function useRainAlert(userLocation: { lat: number; lng: number } | null) {
  // Ask for notification permission and start the background refreshes (once).
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    (async () => {
      try {
        await ensureNotificationPermission();
        await RainAlerts.start();
      } catch (e) {
        console.warn('Rain alerts setup failed', e);
      }
    })();
  }, []);

  // Keep the native side up to date with your location, and check while the app is open.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !userLocation) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    (async () => {
      try {
        await RainAlerts.setLocation({ lat: userLocation.lat, lng: userLocation.lng });
        await RainAlerts.checkNow();
      } catch (e) {
        console.warn('Rain alerts location failed', e);
      }
      if (cancelled) return;
      timer = setInterval(() => {
        RainAlerts.checkNow().catch(() => {});
      }, FOREGROUND_CHECK_MS);
      // Location is allowed (we have a fix): now it makes sense to ask for it with the app closed too.
      setupBackgroundOnce();
    })();
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  // Rounded to ~11 m so small GPS jitter doesn't restart the checks
  }, [userLocation ? userLocation.lat.toFixed(4) : null, userLocation ? userLocation.lng.toFixed(4) : null]);
}
