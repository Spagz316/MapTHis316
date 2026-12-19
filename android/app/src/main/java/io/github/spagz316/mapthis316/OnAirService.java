package io.github.spagz316.mapthis316;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Walkie-Talkie "Stay On Air": keeps the app running with the screen off or the app in the background, so the map
 * page's own connection to the Walkie-Talkie relay and its incoming alert keep working. A notification shows the whole
 * time ("Walkie-Talkie on air · Ch 19") with a Stop button. Nothing here talks to the network itself and nothing is
 * stored: the map page does the listening. No Google Play services.
 */
public class OnAirService extends Service {
    static final String ACTION_STOP = "io.github.spagz316.mapthis316.STOP_ON_AIR";
    static final String EXTRA_CHANNEL = "channel";
    static final String EXTRA_CALL = "call";
    static final String CHANNEL = "walkie_air";
    static final int NOTE_ID = 319;
    // a partial wake lock, kept for at most this long per start (each start or channel change renews it)
    private static final long WAKE_MS = 4L * 60 * 60 * 1000;

    static volatile boolean running = false;
    /** Told when the notification's Stop ends Stay On Air (the plugin passes it on to the map page). */
    static volatile Runnable onStoppedByUser = null;

    private PowerManager.WakeLock wake;

    static boolean start(Context ctx, String channel, String call) {
        Intent i = new Intent(ctx, OnAirService.class).putExtra(EXTRA_CHANNEL, channel).putExtra(EXTRA_CALL, call);
        try {
            ContextCompat.startForegroundService(ctx, i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static void stop(Context ctx) {
        ctx.stopService(new Intent(ctx, OnAirService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Walkie-Talkie on air", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shows while the Walkie-Talkie keeps listening with the screen off");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            Runnable r = onStoppedByUser;
            stopSelf();
            if (r != null) {
                try {
                    r.run();
                } catch (Exception ignored) {}
            }
            return START_NOT_STICKY;
        }
        String channel = intent != null ? intent.getStringExtra(EXTRA_CHANNEL) : null;
        String call = intent != null ? intent.getStringExtra(EXTRA_CALL) : null;
        int type = 0;
        if (Build.VERSION.SDK_INT >= 29) {
            type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
            // with the microphone allowed, talking from a headset button keeps working out of sight too
            if (Build.VERSION.SDK_INT >= 30 && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            }
        }
        try {
            ServiceCompat.startForeground(this, NOTE_ID, buildNote(channel, call), type);
        } catch (Exception e) {
            // the microphone type can be refused (for example when started from the background): try without it
            try {
                ServiceCompat.startForeground(this, NOTE_ID, buildNote(channel, call), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
            } catch (Exception e2) {
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        running = true;
        holdWake();
        // If Android ever stops the app, Stay On Air doesn't come back by itself: you turn it on again in the map.
        return START_NOT_STICKY;
    }

    private void holdWake() {
        try {
            if (wake == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm == null) return;
                wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MapTHis316:WalkieOnAir");
                wake.setReferenceCounted(false);
            }
            wake.acquire(WAKE_MS);
        } catch (Exception ignored) {}
    }

    private Notification buildNote(String channel, String call) {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 2, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Intent stop = new Intent(this, OnAirService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 3, stop, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String ch = channel == null || channel.isEmpty() ? "Walkie-Talkie" : channel;
        String text = call == null || call.isEmpty() ? "Listening with the screen off." : "Listening as " + call + " with the screen off.";
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_trip)
            .setContentTitle("Walkie-Talkie on air \u00b7 " + ch)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(openPi)
            .addAction(0, "Stop", stopPi)
            .build();
    }

    @Override
    public void onDestroy() {
        running = false;
        try {
            if (wake != null && wake.isHeld()) wake.release();
        } catch (Exception ignored) {}
        wake = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
