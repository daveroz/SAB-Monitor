package com.sabbogota.idiger;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import java.util.Collections;
import java.util.List;

/**
 * Where you are, for the background checks. The prefs keep the best recent position: the GPS fix the app got
 * while open, or a newer one Android has (WeatherService's own location updates, or another app's fix), so the
 * notification follows you with the app closed instead of staying on where you last opened it.
 */
final class Locations {
    /** A fix this much newer than the saved one replaces it even if it's less precise. */
    private static final long MUCH_NEWER_MS = 5 * 60_000L;
    /** A newer fix replaces the saved one right away if it's at least this precise (or as precise as the saved one). */
    private static final float GOOD_ENOUGH_M = 200f;
    /** What the app's own fixes count as when it doesn't say (they're GPS fixes). */
    static final float APP_ACCURACY_M = 50f;

    private Locations() {}

    static final class Fix {
        final double lat;
        final double lng;
        final float accuracy;
        final long time;

        Fix(double lat, double lng, float accuracy, long time) {
            this.lat = lat;
            this.lng = lng;
            this.accuracy = accuracy;
            this.time = time;
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE);
    }

    private static boolean granted(Context ctx, String permission) {
        return ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** Location allowed at all (precise or approximate). */
    static boolean permitted(Context ctx) {
        return granted(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
            || granted(ctx, Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    /** Location allowed "all the time", also with the app closed (before Android 10 that's any location permission). */
    static boolean backgroundPermitted(Context ctx) {
        if (!permitted(ctx)) return false;
        return Build.VERSION.SDK_INT < 29 || granted(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION);
    }

    /** The saved position, or null if there's none yet. */
    static Fix saved(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String lat = p.getString("lat", null);
        String lng = p.getString("lng", null);
        if (lat == null || lng == null) return null;
        try {
            return new Fix(Double.parseDouble(lat), Double.parseDouble(lng),
                p.getFloat("loc_acc", APP_ACCURACY_M), p.getLong("loc_time", 0));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static boolean offer(Context ctx, Location l) {
        if (l == null) return false;
        float accuracy = l.hasAccuracy() ? l.getAccuracy() : 500f;
        return offer(ctx, l.getLatitude(), l.getLongitude(), accuracy, l.getTime(), false);
    }

    /**
     * Offers a position; keeps it if it's better than the saved one: newer, and not much less precise unless it's
     * a lot newer. The open app's own fix (fromApp) always wins. Returns true if it was kept.
     */
    static synchronized boolean offer(Context ctx, double lat, double lng, float accuracy, long time, boolean fromApp) {
        if (Double.isNaN(lat) || Double.isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180
            || (lat == 0 && lng == 0)) {
            return false;
        }
        long now = System.currentTimeMillis();
        if (time <= 0 || time > now) time = now;
        if (!(accuracy > 0)) accuracy = APP_ACCURACY_M;
        Fix cur = saved(ctx);
        if (!fromApp && cur != null && cur.time > 0) {
            if (time <= cur.time) return false;
            boolean muchNewer = time - cur.time >= MUCH_NEWER_MS;
            if (!muchNewer && accuracy > Math.max(cur.accuracy, GOOD_ENOUGH_M)) return false;
        }
        prefs(ctx).edit()
            .putString("lat", String.valueOf(lat))
            .putString("lng", String.valueOf(lng))
            .putFloat("loc_acc", accuracy)
            .putLong("loc_time", time)
            .apply();
        return true;
    }

    /** The freshest position: the saved one, or a newer fix Android already has (no new GPS fix is asked for). */
    static Fix best(Context ctx) {
        if (permitted(ctx)) {
            LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
            List<String> providers = Collections.emptyList();
            try {
                if (lm != null) providers = lm.getAllProviders();
            } catch (RuntimeException ignored) {
            }
            for (String provider : providers) {
                try {
                    offer(ctx, lm.getLastKnownLocation(provider));
                } catch (RuntimeException ignored) {
                    // Not allowed for this provider (GPS with approximate location only), or it's gone.
                }
            }
        }
        return saved(ctx);
    }
}
