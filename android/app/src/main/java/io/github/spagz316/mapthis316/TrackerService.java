package io.github.spagz316.mapthis316;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Keeps GPS running while the screen is off, with a notification the whole time.
 * Uses Android's own GPS (LocationManager), not Google Play services, so it works on GrapheneOS with or without
 * sandboxed Google Play. When you've been parked for 3 minutes it asks for a fix only every 30 seconds; driving off
 * switches back to every second.
 * Dec 21: with no fix at all for 2 minutes (indoors, a garage, the sleeper berth) it eases off step by step, asking
 * every 10 s, then 30 s, then 60 s, instead of searching every second all night. The next fix puts it back to normal.
 */
public class TrackerService extends Service implements LocationListener {
    static final String ACTION_STOP = "io.github.spagz316.mapthis316.STOP_TRACKING";
    static final String CHANNEL = "trip";
    static final int NOTE_ID = 316;
    static volatile boolean running = false;

    private static final long FAST_MS = 1000;
    private static final long REST_MS = 30000;
    private static final long PARK_MS = 3 * 60000;
    private static final float PARK_M = 40f;
    private static final long NO_FIX_MS = 2 * 60000;               // no fix for this long: ease off one step
    private static final long[] SEARCH_MS = { 10000, 30000, 60000 }; // the steps
    private static final long CHECK_MS = 15000;

    private LocationManager lm;
    private boolean listening = false; // this service has asked Android for GPS (the map's "running" flag can be set before the service starts)
    private boolean resting = false;
    private double[] still = null; // where and when you stopped moving
    private long askedMs = FAST_MS; // how often GPS is asked for now
    private boolean searching = false; // eased off because no fix came
    private long quietSince = 0; // when the last fix came, or the last ease-off step (elapsed time)
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable noFixCheck = new Runnable() {
        @Override
        public void run() {
            if (!listening) return;
            if (SystemClock.elapsedRealtime() - quietSince >= NO_FIX_MS) {
                for (long ms : SEARCH_MS) {
                    if (ms > askedMs) {
                        searching = true;
                        request(ms);
                        break;
                    }
                }
                quietSince = SystemClock.elapsedRealtime(); // the next step waits another 2 minutes
            }
            handler.postDelayed(this, CHECK_MS);
        }
    };

    static boolean start(Context ctx) {
        Intent i = new Intent(ctx, TrackerService.class);
        try {
            ContextCompat.startForegroundService(ctx, i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static void stop(Context ctx) {
        ctx.stopService(new Intent(ctx, TrackerService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Trip tracking", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shows while MapTHis316 keeps your trail and odometers counting with the screen off");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            ServiceCompat.startForeground(this, NOTE_ID, buildNote(), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        if (!listening) {
            listening = true;
            resting = false;
            still = null;
            searching = false;
            quietSince = SystemClock.elapsedRealtime();
            request(FAST_MS);
            handler.removeCallbacks(noFixCheck);
            handler.postDelayed(noFixCheck, CHECK_MS);
        }
        // If Android ever stops the app, don't restart tracking by itself: you turn it back on in the map.
        return START_NOT_STICKY;
    }

    private Notification buildNote() {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Intent stop = new Intent(this, TrackerService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_trip)
            .setContentTitle("MapTHis316 is tracking your trip")
            .setContentText("Your trail and odometers keep counting with the screen off.")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(openPi)
            .addAction(0, "Stop tracking", stopPi)
            .build();
    }

    @SuppressLint("MissingPermission") // checked in onStartCommand before tracking starts
    private void request(long everyMs) {
        if (lm == null) return;
        try {
            lm.removeUpdates(this);
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, everyMs, 0f, this, Looper.getMainLooper());
            askedMs = everyMs;
        } catch (SecurityException | IllegalArgumentException e) {
            stopSelf();
        }
    }

    @Override
    public void onLocationChanged(@NonNull Location l) {
        quietSince = SystemClock.elapsedRealtime();
        boolean wasSearching = searching;
        searching = false;
        double[] p = TrackStore.add(l);
        TrackStore.Sink s = TrackStore.sink;
        if (s != null) {
            try {
                s.onFix(p);
            } catch (Exception ignored) {}
        }
        // alerts the map handed over for while the screen is off (low bridges, places, state lines, hours clock)
        try {
            BgAlerts.onFix(this, l);
        } catch (Exception ignored) {}
        // parked or driving?
        boolean fast = l.hasSpeed() && l.getSpeed() > 2f;
        if (still == null || fast || TrackStore.metres(still, p) > (resting ? 60 : PARK_M)) {
            still = p;
            if (resting) {
                resting = false;
                request(FAST_MS);
            }
        } else if (!resting && p[1] - still[1] >= PARK_MS) {
            resting = true;
            request(REST_MS);
        }
        // a fix after easing off: back to how often it asked before (every second, or every 30 s parked)
        long normal = resting ? REST_MS : FAST_MS;
        if (wasSearching && askedMs != normal) request(normal);
    }

    @Override
    public void onProviderDisabled(@NonNull String provider) {}

    @Override
    public void onProviderEnabled(@NonNull String provider) {}

    @Override
    public void onDestroy() {
        running = false;
        listening = false;
        handler.removeCallbacks(noFixCheck);
        if (lm != null) {
            try {
                lm.removeUpdates(this);
            } catch (Exception ignored) {}
        }
        TrackStore.Sink s = TrackStore.sink;
        if (s != null) {
            try {
                s.onStopped();
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
