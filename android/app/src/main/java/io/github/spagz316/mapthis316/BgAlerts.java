package io.github.spagz316.mapthis316;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * Alerts while the screen is off: the map hands BgWatch its list when it goes to the background, and each GPS fix from
 * TrackerService (or an alarm, for the hours clock) is checked here. An alert shows as a notification and, where the map
 * would speak it, is said out loud. All on the phone; nothing is sent anywhere.
 */
final class BgAlerts {
    static final String CHANNEL = "alerts";
    private static BgWatch watch = null;
    private static List<BgWatch.State> states = null;
    private static int noteId = 1000;

    private BgAlerts() {}

    /** The map went to the background: start watching what it handed over. */
    static synchronized void configure(Context ctx, JSONObject cfg) {
        if (cfg.optBoolean("states", false) && states == null) states = loadStates(ctx);
        watch = new BgWatch(cfg, states);
        schedule(ctx);
    }

    /** The map is back on screen: stop, and say which alerts were already given so it doesn't repeat them. */
    static synchronized List<String> stop(Context ctx) {
        List<String> ids = watch == null ? new ArrayList<>() : watch.fired();
        watch = null;
        cancel(ctx);
        return ids;
    }

    static void onFix(Context ctx, Location l) {
        List<BgWatch.Alert> alerts;
        synchronized (BgAlerts.class) {
            if (watch == null) return;
            alerts = watch.onFix(l.getLatitude(), l.getLongitude(), System.currentTimeMillis(),
                l.hasSpeed() ? l.getSpeed() : Double.NaN, l.hasBearing() ? l.getBearing() : Double.NaN, l.hasAccuracy() ? l.getAccuracy() : Double.NaN);
        }
        deliver(ctx, alerts);
        synchronized (BgAlerts.class) {
            if (!alerts.isEmpty()) schedule(ctx);
        }
    }

    static void checkTimed(Context ctx) {
        List<BgWatch.Alert> alerts;
        synchronized (BgAlerts.class) {
            if (watch == null) return;
            alerts = watch.due(System.currentTimeMillis());
            schedule(ctx);
        }
        deliver(ctx, alerts);
    }

    private static void deliver(Context ctx, List<BgWatch.Alert> alerts) {
        if (alerts.isEmpty()) return;
        channel(ctx);
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        // notifications turned off for the app: the spoken alerts still work
        boolean canNote = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        for (BgWatch.Alert a : alerts) {
            if (canNote) try {
                NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat_trip)
                    .setContentTitle(a.title)
                    .setContentText(a.text)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(a.text))
                    .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setAutoCancel(true)
                    .setTimeoutAfter(15 * 60000L)
                    .setContentIntent(openPi);
                NotificationManagerCompat.from(ctx).notify(++noteId, b.build());
            } catch (Exception ignored) {}
            if (a.voice) Speaker.say(ctx, a.say);
        }
    }

    private static void channel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Driving alerts", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Low bridges and weigh stations ahead, arriving at and leaving your places, state lines and hours-of-service warnings while the screen is off");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    // ---------- the hours clock: an alarm for the next warning ----------
    private static PendingIntent alarmPi(Context ctx) {
        Intent i = new Intent(ctx, AlertReceiver.class);
        return PendingIntent.getBroadcast(ctx, 2, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long at = watch == null ? 0 : watch.nextDue();
        PendingIntent pi = alarmPi(ctx);
        if (at <= 0) {
            am.cancel(pi);
            return;
        }
        try {
            // no special permission needed; Android may hold it a few minutes when the phone is idle
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (Exception ignored) {}
    }

    private static void cancel(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(alarmPi(ctx));
    }

    private static List<BgWatch.State> loadStates(Context ctx) {
        try (InputStream in = ctx.getAssets().open("public/us-states.json")) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) buf.write(b, 0, n);
            return BgWatch.parseStates(buf.toString("UTF-8"));
        } catch (Exception e) {
            return null;
        }
    }
}
