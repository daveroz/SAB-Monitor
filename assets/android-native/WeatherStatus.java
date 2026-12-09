package com.sabbogota.idiger;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The ongoing (persistent) notification with the temperature and humidity of the stations nearest to you. It's
 * WeatherService's foreground notification while that runs; the checks update it in place.
 */
final class WeatherStatus {
    static final String CHANNEL_ID = "weather-status";
    static final int NOTIFICATION_ID = 1001;
    /** When the notification was last posted with new readings (ms). */
    static final String KEY_POSTED = "wx_posted";
    private static final String KEY_TITLE = "wx_title";
    private static final String KEY_TEXT = "wx_text";
    private static final String KEY_BIG = "wx_big";

    private WeatherStatus() {}

    static String update(Context ctx, Locations.Fix here, JSONArray temps, JSONArray hums) {
        JSONObject temp = RainChecker.nearest(temps, here.lat, here.lng, true);
        JSONObject hum = RainChecker.nearest(hums, here.lat, here.lng, true);
        if (temp == null && hum == null) return "no station data (temp and humidity both empty)"; // keep whatever is showing

        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) return "notifications are disabled in Android settings";

        String tempText = temp != null
            ? String.format(Locale.US, "%.1f °C", temp.optDouble("VALORLECTURA")) : "-- °C";
        String humText = hum != null
            ? String.format(Locale.US, "%d %%", Math.round(hum.optDouble("VALORLECTURA"))) : "-- %";
        String title = tempText + "  •  Humedad " + humText;
        String text;
        String big = null;
        if (temp == null || hum == null || sameStation(temp, hum)) {
            JSONObject s = temp != null ? temp : hum;
            text = join(" · ", name(s), prettyLocalidad(str(s, "LOCALIDAD")));
        } else {
            text = "Temp.: " + name(temp) + "  ·  Humedad: " + name(hum);
            big = "Temperatura: " + nameAndPlace(temp) + "\nHumedad: " + nameAndPlace(hum);
        }
        long now = System.currentTimeMillis();
        try {
            nm.notify(NOTIFICATION_ID, build(ctx, title, text, big, now));
        } catch (SecurityException e) {
            return "SecurityException: notification permission not granted";
        }
        ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_TITLE, title)
            .putString(KEY_TEXT, text)
            .putString(KEY_BIG, big)
            .putLong(KEY_POSTED, now)
            .putString("used_lat", String.valueOf(here.lat))
            .putString("used_lng", String.valueOf(here.lng))
            .apply();
        return "posted: " + title + " / " + text;
    }

    /** The notification as last posted (for the service to show while it starts), or a placeholder. */
    static Notification current(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE);
        String title = p.getString(KEY_TITLE, null);
        if (title == null) return build(ctx, "SAB Monitor", "Buscando la estación más cercana…", null, 0);
        return build(ctx, title, p.getString(KEY_TEXT, ""), p.getString(KEY_BIG, null), p.getLong(KEY_POSTED, 0));
    }

    /** The position the notification's stations were picked for, or null. */
    static double[] usedLocation(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(RainChecker.PREFS, Context.MODE_PRIVATE);
        try {
            String lat = p.getString("used_lat", null);
            String lng = p.getString("used_lng", null);
            if (lat == null || lng == null) return null;
            return new double[] { Double.parseDouble(lat), Double.parseDouble(lng) };
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Temperatura y humedad", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Notificación fija con la temperatura y humedad cerca de ti");
            ch.setShowBadge(false);
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    private static Notification build(Context ctx, String title, String text, String big, long when) {
        ensureChannel(ctx);
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open == null) open = new Intent(ctx, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            ctx, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        int icon = ctx.getResources().getIdentifier("ic_stat_temp", "drawable", ctx.getPackageName());

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_dialog_info)
            .setColor(0xFFB2B2B2)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(when > 0) // "5 min": how old the readings are
            .setWhen(when > 0 ? when : System.currentTimeMillis())
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(pi);
        if (big != null && !big.isEmpty()) b.setStyle(new NotificationCompat.BigTextStyle().bigText(big));
        return b.build();
    }

    private static boolean sameStation(JSONObject a, JSONObject b) {
        int ia = a.optInt("IDESTACION", -1);
        int ib = b.optInt("IDESTACION", -1);
        if (ia != -1 && ia == ib) return true;
        return !name(a).isEmpty() && name(a).equalsIgnoreCase(name(b));
    }

    private static String name(JSONObject s) {
        return str(s, "ESTACION");
    }

    private static String str(JSONObject s, String key) {
        return s.isNull(key) ? "" : s.optString(key, "").trim();
    }

    /** "El Codito (Usaquén)" */
    private static String nameAndPlace(JSONObject s) {
        String place = prettyLocalidad(str(s, "LOCALIDAD"));
        String name = name(s);
        if (place.isEmpty()) return name;
        if (name.isEmpty()) return place;
        return name + " (" + place + ")";
    }

    private static String join(String sep, String a, String b) {
        if (a.isEmpty()) return b;
        if (b.isEmpty()) return a;
        return a + sep + b;
    }

    private static final String[] LOCALIDADES = {
        "Usaquén", "Chapinero", "Santa Fe", "San Cristóbal", "Usme", "Tunjuelito", "Bosa",
        "Kennedy", "Fontibón", "Engativá", "Suba", "Barrios Unidos", "Teusaquillo",
        "Los Mártires", "Antonio Nariño", "Puente Aranda", "La Candelaria",
        "Rafael Uribe Uribe", "Ciudad Bolívar", "Sumapaz"
    };

    /** "ENGATIVA" -> "Engativá" (restores accents for the 20 Bogotá localidades). */
    private static String prettyLocalidad(String raw) {
        String key = stripAccents(raw).trim().toLowerCase(Locale.ROOT);
        if (key.isEmpty()) return "";
        for (String name : LOCALIDADES) {
            if (stripAccents(name).toLowerCase(Locale.ROOT).equals(key)) return name;
        }
        StringBuilder sb = new StringBuilder();
        for (String w : key.split("\\s+")) {
            if (w.isEmpty()) continue;
            if (sb.length() > 0) sb.append(' ');
            sb.append(Character.toUpperCase(w.charAt(0))).append(w.substring(1));
        }
        return sb.toString();
    }

    private static String stripAccents(String s) {
        return java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
    }
}
