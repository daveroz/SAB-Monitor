package com.sabbogota.idiger;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * One check: where you are (Locations), the SAB's temperature, humidity and rain lists, then the
 * temperature/humidity notification (WeatherStatus) and the rain alert: a system notification when the
 * nearest rain station's status changes to any rain level, never for "Sin lluvia".
 */
final class RainChecker {
    static final String PREFS = "rain_alerts";
    static final String CHANNEL_ID = "rain-alerts";
    private static final String NO_RAIN = "Sin lluvia";
    private static final String URL_BASE = "https://app.sab.gov.co/sab/ServletTipoSensores?idtiposensor=";
    /** A reading older than this is from a station that's off the air: the nearest one with a recent reading wins. */
    private static final long FRESH_MS = 3 * 3600_000L;
    /** After a check that didn't get through, the scheduled ones wait this long before trying again. */
    private static final long RETRY_MS = 45_000L;
    private static final long FETCH_TIMEOUT_S = 30;
    private static final TimeZone BOGOTA = TimeZone.getTimeZone("America/Bogota");
    private static final ReentrantLock LOCK = new ReentrantLock();

    private RainChecker() {}

    /** Runs a check now (after the one running, if any). */
    static void check(Context ctx) {
        LOCK.lock();
        try {
            run(ctx);
        } finally {
            LOCK.unlock();
        }
    }

    /**
     * Runs a check unless the notification was refreshed less than maxAgeMs ago, a check is already running,
     * or the last one failed less than RETRY_MS ago. The alarm, the worker and the service all ask, so this
     * keeps them from doubling up. Returns true if it ran.
     */
    static boolean checkIfDue(Context ctx, long maxAgeMs) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long lastOk = p.getLong(WeatherStatus.KEY_POSTED, 0);
        long lastTry = p.getLong("last_try", 0);
        if (age(now, lastOk) < maxAgeMs) return false;
        if (lastTry > lastOk && age(now, lastTry) < RETRY_MS) return false;
        if (!LOCK.tryLock()) return false;
        try {
            run(ctx);
        } finally {
            LOCK.unlock();
        }
        return true;
    }

    /** How long ago t was; "forever" if never, or if the clock was turned back past it. */
    static long age(long now, long t) {
        return t <= 0 || t > now ? Long.MAX_VALUE : now - t;
    }

    private static void run(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        p.edit().putLong("last_try", System.currentTimeMillis()).apply();
        Locations.Fix here = Locations.best(ctx);
        if (here == null) {
            p.edit()
                .putLong("dbg_time", System.currentTimeMillis())
                .putString("dbg_rain", "no location saved yet")
                .putString("dbg_weather", "no location saved yet")
                .apply();
            return;
        }
        // The three lists at once: one wait for a slow server (or a short network window in Doze), not three.
        Fetch rain = new Fetch(URL_BASE + 5);
        Fetch temp = new Fetch(URL_BASE + 1);
        Fetch hum = new Fetch(URL_BASE + 2);

        String weatherResult;
        try {
            weatherResult = WeatherStatus.update(ctx, here, temp.get(), hum.get());
        } catch (Exception e) {
            weatherResult = "error: " + e;
        }
        String rainResult = "ok";
        try {
            checkRain(ctx, p, here, rain.get());
        } catch (Exception e) {
            // Network or parsing problem: try again on the next run.
            rainResult = "error: " + e;
        }
        p.edit()
            .putLong("dbg_time", System.currentTimeMillis())
            .putString("dbg_rain", rainResult)
            .putString("dbg_weather", weatherResult)
            .apply();
    }

    /** Downloads one sensor list on its own thread. */
    private static final class Fetch {
        private final FutureTask<JSONArray> task;

        Fetch(String url) {
            task = new FutureTask<>(() -> new JSONObject(httpGet(url)).getJSONArray("TipoSensores"));
            Thread t = new Thread(task, "sab-fetch");
            t.setDaemon(true);
            t.start();
        }

        JSONArray get() throws Exception {
            try {
                return task.get(FETCH_TIMEOUT_S, TimeUnit.SECONDS);
            } catch (ExecutionException e) {
                Throwable cause = e.getCause();
                throw cause instanceof Exception ? (Exception) cause : e;
            }
        }
    }

    private static void checkRain(Context ctx, SharedPreferences p, Locations.Fix here, JSONArray arr) {
        JSONObject nearest = nearest(arr, here.lat, here.lng, false);
        if (nearest == null) return;

        int id = nearest.optInt("IDSENSOR", -1);
        String status = statusFor(nearest);
        int prevId = p.getInt("last_id", -1);
        String prevStatus = p.getString("last_status", null);
        p.edit().putInt("last_id", id).putString("last_status", status).apply();

        // First reading, or the nearest station changed: just remember it.
        if (prevStatus == null || prevId != id) return;
        if (!status.equals(prevStatus) && !status.equals(NO_RAIN)) {
            notifyUser(ctx, status, nearest);
        }
    }

    /**
     * The station nearest to (lat, lng) among those with a recent reading; if none has one, the nearest of all.
     * needsReading: skip stations without a value.
     */
    static JSONObject nearest(JSONArray arr, double lat, double lng, boolean needsReading) {
        long now = System.currentTimeMillis();
        JSONObject any = null;
        JSONObject fresh = null;
        double anyD = Double.MAX_VALUE;
        double freshD = Double.MAX_VALUE;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject s = arr.optJSONObject(i);
            if (s == null) continue;
            double sLat = s.optDouble("LATITUD", 0);
            double sLng = s.optDouble("LONGITUD", 0);
            if (Double.isNaN(sLat) || Double.isNaN(sLng) || (sLat == 0 && sLng == 0)) continue;
            if (needsReading && Double.isNaN(s.optDouble("VALORLECTURA", Double.NaN))) continue;
            double d = distance(lat, lng, sLat, sLng);
            if (d < anyD) {
                anyD = d;
                any = s;
            }
            if (d < freshD && isFresh(s, now)) {
                freshD = d;
                fresh = s;
            }
        }
        return fresh != null ? fresh : any;
    }

    static boolean isFresh(JSONObject s, long now) {
        long t = readingTime(s);
        return t > 0 && now - t < FRESH_MS;
    }

    /** FECHALECTURA ("2026-10-17 17:17:00.0", Bogotá time) in ms, or 0 if it's missing. */
    static long readingTime(JSONObject s) {
        String f = s.isNull("FECHALECTURA") ? "" : s.optString("FECHALECTURA", "");
        if (f.length() < 16) return 0;
        try {
            Calendar c = Calendar.getInstance(BOGOTA, Locale.US);
            c.clear();
            c.set(Integer.parseInt(f.substring(0, 4)), Integer.parseInt(f.substring(5, 7)) - 1,
                Integer.parseInt(f.substring(8, 10)), Integer.parseInt(f.substring(11, 13)),
                Integer.parseInt(f.substring(14, 16)));
            return c.getTimeInMillis();
        } catch (RuntimeException e) {
            return 0;
        }
    }

    private static String statusFor(JSONObject s) {
        double now = s.optDouble("VALORLECTURA", 0);
        if (!(now > 0)) return NO_RAIN;
        double acc = s.optDouble("ACUMULADODIA", Double.NaN);
        if (Double.isNaN(acc)) acc = now;
        if (acc <= 10) return "Lluvia leve";
        if (acc <= 30) return "Lluvia moderada";
        if (acc <= 50) return "Lluvia fuerte";
        return "Lluvia muy fuerte";
    }

    private static void notifyUser(Context ctx, String status, JSONObject station) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Alertas de lluvia", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Aviso cuando empieza a llover cerca de ti");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent pi = PendingIntent.getActivity(
            ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String name = station.optString("ESTACION", "cercana");
        String loc = station.optString("LOCALIDAD", "Bogotá");
        int icon = ctx.getResources().getIdentifier("ic_stat_rain", "drawable", ctx.getPackageName());

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_dialog_info)
            .setColor(0xFFEB9438)
            .setContentTitle(status)
            .setContentText("Estación " + name + " (" + loc + ")")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi);
        try {
            nm.notify((int) (System.currentTimeMillis() / 1000L), b.build());
        } catch (SecurityException ignored) {
            // Notification permission not granted.
        }
    }

    static String httpGet(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(15000);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) SAB-Bogota");
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
            return sb.toString();
        } finally {
            c.disconnect();
        }
    }

    static double distance(double lat1, double lon1, double lat2, double lon2) {
        double R = 6371000;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
            * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }
}
