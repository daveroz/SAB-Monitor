package com.sabbogota.idiger;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * The 5-minute tick for the temperature/humidity notification and the rain check, on top of the 15-minute
 * WorkManager job (Android doesn't allow periodic work more often than that). An exact alarm that also fires in
 * Doze; each one books the next. It also runs after a reboot or an app update, and whenever the app is opened.
 * Each tick asks WeatherService for a refresh, and restarts it if Android stopped it.
 */
public class RainAlarm extends BroadcastReceiver {
    static final long INTERVAL_MS = 5 * 60_000L;
    private static final String ACTION = "com.sabbogota.idiger.RAIN_TICK";

    static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, RainAlarm.class).setAction(ACTION);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 7, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long at = System.currentTimeMillis() + INTERVAL_MS;
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
        ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE).edit().putLong("alarm_at", at).apply();
    }

    /** Books the next tick if the chain broke: none booked, or the booked one is long overdue. */
    static void ensureScheduled(Context ctx) {
        long at = ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE).getLong("alarm_at", 0);
        long now = System.currentTimeMillis();
        if (at <= 0 || now - at > INTERVAL_MS || at - now > 2 * INTERVAL_MS) schedule(ctx);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context ctx = context.getApplicationContext();
        schedule(ctx); // book the next run first, so a failed check never breaks the chain
        boolean wasRunning = WeatherService.isRunning();
        WeatherService.start(ctx, false); // running: it refreshes (with its own wake lock); stopped: restart it
        if (wasRunning) return;
        // The service may not start (or not in time): refresh from here as well. Only one of the two runs.
        final PendingResult done = goAsync();
        new Thread(() -> {
            try {
                RainChecker.checkIfDue(ctx, WeatherService.DUE_MS);
            } catch (Throwable ignored) {
            } finally {
                done.finish();
            }
        }, "sab-rain-tick").start();
    }
}
