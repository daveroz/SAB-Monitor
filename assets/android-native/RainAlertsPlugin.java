package com.sabbogota.idiger;

import android.Manifest;
import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AlertDialog;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.concurrent.TimeUnit;

/** Bridge between the web app and the background rain checker and weather notification. */
@CapacitorPlugin(
    name = "RainAlerts",
    permissions = {
        @Permission(alias = RainAlertsPlugin.BACKGROUND_LOCATION, strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION })
    }
)
public class RainAlertsPlugin extends Plugin {
    static final String BACKGROUND_LOCATION = "backgroundLocation";

    /** The open app's GPS fix: where the checks start from, until Android has a newer one. */
    @PluginMethod
    public void setLocation(PluginCall call) {
        Double lat = call.getDouble("lat");
        Double lng = call.getDouble("lng");
        if (lat == null || lng == null) {
            call.reject("lat and lng are required");
            return;
        }
        Double accuracy = call.getDouble("accuracy");
        Context ctx = getContext();
        Locations.offer(ctx, lat, lng,
            accuracy != null && accuracy > 0 ? accuracy.floatValue() : Locations.APP_ACCURACY_M,
            System.currentTimeMillis(), true);
        // Location is allowed now (the app just got a fix): the service can follow you from here on.
        WeatherService.start(ctx, true);
        call.resolve();
    }

    /**
     * Schedules the background refreshes (they survive closing the app and reboots): the foreground service that
     * holds the temperature/humidity notification, the 5-minute alarm and the 15-minute job.
     */
    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(RainWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build();
        WorkManager.getInstance(ctx)
            .enqueueUniquePeriodicWork("rain-alerts", ExistingPeriodicWorkPolicy.KEEP, request);
        RainAlarm.schedule(ctx);
        // Without a position or a way to get one it would only say "looking for the nearest station".
        if (Locations.saved(ctx) != null || Locations.permitted(ctx)) WeatherService.start(ctx, true);
        call.resolve();
    }

    /** Runs one check right now (used while the app is open). */
    @PluginMethod
    public void checkNow(PluginCall call) {
        final Context ctx = getContext();
        new Thread(() -> {
            try {
                RainChecker.check(ctx);
            } catch (Throwable ignored) {
            }
            RainAlarm.schedule(ctx);
            call.resolve();
        }, "sab-check-now").start();
    }

    /**
     * Once ever, asks for what keeps the notification current and on the nearest station with the app closed:
     * location "all the time" (after a word on why), then no battery optimisation for the app. Resolves with
     * what's allowed now.
     */
    @PluginMethod
    public void setupBackground(PluginCall call) {
        if (getActivity() == null) {
            call.resolve(backgroundStatus());
            return;
        }
        askBackgroundLocation(call);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE);
    }

    private void askBackgroundLocation(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT < 29 || !Locations.permitted(ctx) || Locations.backgroundPermitted(ctx)
            || prefs().getBoolean("asked_bg_location", false)) {
            askBatteryUnrestricted(call);
            return;
        }
        prefs().edit().putBoolean("asked_bg_location", true).apply();
        String choice = Build.VERSION.SDK_INT >= 30
            ? "elige «Permitir todo el tiempo» en la pantalla que se abre."
            : "elige «Permitir todo el tiempo».";
        getActivity().runOnUiThread(() -> {
            try {
                new AlertDialog.Builder(getActivity())
                    .setTitle("Ubicación con la app cerrada")
                    .setMessage("Para que la notificación de temperatura y humedad muestre siempre la estación "
                        + "más cercana a ti, también cuando la app está cerrada, " + choice)
                    .setCancelable(false)
                    .setPositiveButton("Continuar",
                        (d, w) -> requestPermissionForAlias(BACKGROUND_LOCATION, call, "onBackgroundLocation"))
                    .setNegativeButton("Ahora no", (d, w) -> askBatteryUnrestricted(call))
                    .show();
            } catch (RuntimeException e) {
                askBatteryUnrestricted(call);
            }
        });
    }

    @PermissionCallback
    private void onBackgroundLocation(PluginCall call) {
        // With "all the time" the service can follow you after a reboot too.
        if (Locations.backgroundPermitted(getContext())) WeatherService.start(getContext(), true);
        askBatteryUnrestricted(call);
    }

    private void askBatteryUnrestricted(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT < 23 || batteryUnrestricted(ctx) || prefs().getBoolean("asked_battery", false)) {
            call.resolve(backgroundStatus());
            return;
        }
        prefs().edit().putBoolean("asked_battery", true).apply();
        Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:" + ctx.getPackageName()));
        try {
            startActivityForResult(call, i, "onBatteryResult");
        } catch (RuntimeException e) {
            call.resolve(backgroundStatus());
        }
    }

    @ActivityCallback
    private void onBatteryResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        call.resolve(backgroundStatus());
    }

    private static boolean batteryUnrestricted(Context ctx) {
        if (Build.VERSION.SDK_INT < 23) return true;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }

    private JSObject backgroundStatus() {
        Context ctx = getContext();
        JSObject o = new JSObject();
        o.put("backgroundLocation", Locations.backgroundPermitted(ctx));
        o.put("batteryUnrestricted", batteryUnrestricted(ctx));
        o.put("serviceRunning", WeatherService.isRunning());
        return o;
    }

    /** Runs a check now and reports what happened (for the "Probar notificaciones" button). */
    @PluginMethod
    public void diagnose(PluginCall call) {
        final Context ctx = getContext();
        new Thread(() -> {
            try {
                RainChecker.check(ctx);
            } catch (Throwable ignored) {
            }
            SharedPreferences p = ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE);
            JSObject o = backgroundStatus();
            o.put("notificationsEnabled", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
            o.put("lat", p.getString("lat", "none"));
            o.put("lng", p.getString("lng", "none"));
            o.put("locationTime", p.getLong("loc_time", 0));
            o.put("locationPermitted", Locations.permitted(ctx));
            o.put("exactAlarms", exactAlarmsAllowed(ctx));
            o.put("time", p.getLong("dbg_time", 0));
            o.put("rain", p.getString("dbg_rain", "never ran (no location saved?)"));
            o.put("weather", p.getString("dbg_weather", "never ran (no location saved?)"));
            call.resolve(o);
        }, "sab-diagnose").start();
    }

    private static boolean exactAlarmsAllowed(Context ctx) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }
}
