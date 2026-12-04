package com.sabbogota.idiger;

import android.Manifest;
import android.app.Notification;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.content.ContextCompat;
import java.util.List;

/**
 * Keeps the temperature/humidity notification current with the app closed. It's a foreground service whose
 * notification is that one, so Android keeps the app running and lets it use the network in Doze. It:
 *  - refreshes every 5 minutes (woken by RainAlarm's exact alarm, and by its own timer while the phone is awake),
 *    and as soon as the screen comes on if the last refresh is more than 2 minutes old;
 *  - follows your location (Android's low-power network/fused position, and other apps' fixes) and refreshes as
 *    soon as you're 250 m from where the notification's stations were picked, so it always shows the nearest ones.
 * Location with the app closed needs the service started from the open app (it keeps that access while it runs),
 * or the "all the time" location permission (then it also works after a reboot).
 */
public class WeatherService extends Service implements LocationListener {
    private static final String EXTRA_FROM_APP = "from_app";
    /** A scheduled refresh runs if the last one is older than this. */
    static final long DUE_MS = RainAlarm.INTERVAL_MS - 60_000L;
    private static final long LOOP_MS = RainAlarm.INTERVAL_MS;
    private static final long SCREEN_ON_DUE_MS = 2 * 60_000L;
    /** After you move, refresh, but not more often than this. */
    private static final long MOVED_DUE_MS = 60_000L;
    private static final double MOVED_M = 250;
    private static final long LOCATION_INTERVAL_MS = 2 * 60_000L;
    private static final long GPS_INTERVAL_MS = 5 * 60_000L;
    private static final float LOCATION_MIN_DISTANCE_M = 100f;
    private static final long WAKE_MS = 60_000L;

    private static volatile WeatherService instance;

    private HandlerThread thread;
    private Handler handler;
    private boolean foreground;
    /** It may get your location with the app closed. */
    private volatile boolean locationReady;
    private BroadcastReceiver screenReceiver;
    private final Runnable loop = () -> refresh(DUE_MS);
    private final Runnable afterMove = () -> refresh(MOVED_DUE_MS);

    static boolean isRunning() {
        return instance != null;
    }

    /**
     * Makes sure the service runs and asks it for a refresh. fromApp: called by the open app, which lets the
     * service use your location from then on. Returns false if Android wouldn't start it (from the background,
     * Android 12+ only allows it after a reboot or an update, from an exact alarm, or with battery optimisation
     * off for the app).
     */
    static boolean start(Context ctx, boolean fromApp) {
        WeatherService s = instance;
        if (s != null && (!fromApp || s.locationReady || !Locations.permitted(ctx))) {
            s.refresh(DUE_MS);
            return true;
        }
        Intent i = new Intent(ctx, WeatherService.class).putExtra(EXTRA_FROM_APP, fromApp);
        try {
            ContextCompat.startForegroundService(ctx, i);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("sab-weather");
        thread.start();
        handler = new Handler(thread.getLooper());
        screenReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                refresh(SCREEN_ON_DUE_MS); // you're about to look at it
            }
        };
        try {
            ContextCompat.registerReceiver(this, screenReceiver, new IntentFilter(Intent.ACTION_SCREEN_ON),
                ContextCompat.RECEIVER_NOT_EXPORTED);
        } catch (RuntimeException e) {
            screenReceiver = null;
        }
        instance = this;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        boolean fromApp = intent != null && intent.getBooleanExtra(EXTRA_FROM_APP, false);
        if (!foreground || fromApp) goForeground(fromApp);
        if (!foreground) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startLocationUpdates();
        refresh(DUE_MS);
        return START_STICKY;
    }

    private void goForeground(boolean fromApp) {
        Notification n = WeatherStatus.current(this);
        boolean withLocation = Locations.permitted(this) && (fromApp || Locations.backgroundPermitted(this));
        if (Build.VERSION.SDK_INT >= 34) {
            int special = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
            if (withLocation) {
                try {
                    startForeground(WeatherStatus.NOTIFICATION_ID, n, special | ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
                    foreground = true;
                    locationReady = true;
                    return;
                } catch (RuntimeException e) {
                    // Android won't let it use your location from here: run without it.
                }
            }
            try {
                startForeground(WeatherStatus.NOTIFICATION_ID, n, special);
                foreground = true;
                locationReady = false;
            } catch (RuntimeException ignored) {
            }
        } else {
            // Android 10-13 take the manifest's types (location among them); before 10 there's no such thing.
            try {
                startForeground(WeatherStatus.NOTIFICATION_ID, n);
                foreground = true;
                locationReady = Build.VERSION.SDK_INT < 29 ? Locations.permitted(this) : withLocation;
            } catch (RuntimeException ignored) {
            }
        }
    }

    /** Asks for a refresh if the last one is older than dueMs. Any thread; keeps the phone awake until it's done. */
    void refresh(final long dueMs) {
        final PowerManager.WakeLock wl = wakeLock();
        boolean posted = handler.post(() -> {
            try {
                RainChecker.checkIfDue(getApplicationContext(), dueMs);
            } catch (Throwable ignored) {
            } finally {
                release(wl);
                handler.removeCallbacks(loop);
                handler.postDelayed(loop, LOOP_MS);
            }
        });
        if (!posted) release(wl);
    }

    private PowerManager.WakeLock wakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            PowerManager.WakeLock wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SABMonitor:refresh");
            wl.setReferenceCounted(false);
            wl.acquire(WAKE_MS);
            return wl;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static void release(PowerManager.WakeLock wl) {
        try {
            if (wl != null && wl.isHeld()) wl.release();
        } catch (RuntimeException ignored) {
        }
    }

    private void startLocationUpdates() {
        stopLocationUpdates();
        if (!Locations.permitted(this)) return;
        LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return;
        List<String> all;
        try {
            all = lm.getAllProviders();
        } catch (RuntimeException e) {
            return;
        }
        // One low-power source (Wi-Fi and cell towers), GPS only if there's nothing else...
        if (Build.VERSION.SDK_INT >= 31 && all.contains(LocationManager.FUSED_PROVIDER)) {
            listen(lm, LocationManager.FUSED_PROVIDER, LOCATION_INTERVAL_MS);
        } else if (all.contains(LocationManager.NETWORK_PROVIDER)) {
            listen(lm, LocationManager.NETWORK_PROVIDER, LOCATION_INTERVAL_MS);
        } else if (all.contains(LocationManager.GPS_PROVIDER)
            && ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED) {
            listen(lm, LocationManager.GPS_PROVIDER, GPS_INTERVAL_MS);
        }
        // ...and every fix another app (maps, navigation) gets, at no cost.
        if (all.contains(LocationManager.PASSIVE_PROVIDER)) {
            listen(lm, LocationManager.PASSIVE_PROVIDER, 30_000L);
        }
    }

    private void listen(LocationManager lm, String provider, long intervalMs) {
        try {
            lm.requestLocationUpdates(provider, intervalMs, LOCATION_MIN_DISTANCE_M, this, thread.getLooper());
        } catch (RuntimeException ignored) {
            // Not allowed, or the provider is gone.
        }
    }

    private void stopLocationUpdates() {
        try {
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) lm.removeUpdates(this);
        } catch (RuntimeException ignored) {
        }
    }

    @Override
    public void onLocationChanged(Location location) {
        if (!Locations.offer(this, location)) return;
        // Far from where the notification's stations were picked: the nearest ones may have changed.
        double[] used = WeatherStatus.usedLocation(this);
        if (used != null
            && RainChecker.distance(used[0], used[1], location.getLatitude(), location.getLongitude()) < MOVED_M) {
            return;
        }
        long lastOk = getSharedPreferences(RainChecker.PREFS, MODE_PRIVATE).getLong(WeatherStatus.KEY_POSTED, 0);
        long since = RainChecker.age(System.currentTimeMillis(), lastOk);
        handler.removeCallbacks(afterMove);
        handler.postDelayed(afterMove, since >= MOVED_DUE_MS ? 0 : MOVED_DUE_MS - since);
    }

    // Needed before Android 11, where these have no default.
    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        stopLocationUpdates();
        if (screenReceiver != null) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (RuntimeException ignored) {
            }
        }
        handler.removeCallbacksAndMessages(null);
        thread.quitSafely();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
