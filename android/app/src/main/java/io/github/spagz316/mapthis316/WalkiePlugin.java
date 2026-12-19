package io.github.spagz316.mapthis316;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * The Walkie-Talkie's phone side (talk.js on the map page uses it when it's there; the website works without it):
 * - startOnAir / stopOnAir: "Stay On Air", a foreground service (OnAirService) with a notification, so the page keeps
 *   listening with the screen off or the app in the background
 * - bluetooth({on}): talk and listen through a connected Bluetooth headset or the truck's hands-free (Android's own
 *   AudioManager: setCommunicationDevice on Android 12 and up, Bluetooth SCO before that)
 * - incoming({title, text}): a notification when someone starts talking and the map isn't on screen
 * - requestNotifications: Android 13 and up asks to allow notifications, only when you turn the option on
 * - vibrate(): the buzz that goes with the incoming alert (the web page can't buzz inside the app)
 * No Google Play services, no Firebase, nothing sent anywhere by this code.
 */
@CapacitorPlugin(name = "Walkie", permissions = { @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" }) })
public class WalkiePlugin extends Plugin {
    static final String CALLS = "walkie_calls";
    static final String EXTRA_HERE = "io.github.spagz316.mapthis316.WALKIE_HERE";
    private static final int CALL_NOTE_ID = 320;

    private boolean routed = false;

    @Override
    public void load() {
        OnAirService.onStoppedByUser = () -> notifyListeners("onAirStopped", new JSObject());
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CALLS, "Walkie-Talkie calls", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Someone started talking on the Walkie-Talkie while the map wasn't on screen");
            // the map plays its own loud squawk; this buzzes and shows who
            ch.setSound(null, null);
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[] { 0, 250, 90, 250, 90, 400 });
            NotificationManager nm = getContext().getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null && intent.getBooleanExtra(EXTRA_HERE, false)) {
            intent.removeExtra(EXTRA_HERE);
            notifyListeners("openHere", new JSObject());
        }
    }

    @Override
    protected void handleOnDestroy() {
        // the map page is gone, so there's nothing left to keep on air
        OnAirService.onStoppedByUser = null;
        OnAirService.stop(getContext());
        unroute();
        super.handleOnDestroy();
    }

    private String notesState() {
        if (Build.VERSION.SDK_INT < 33) return "granted";
        return String.valueOf(getPermissionState("notifications")).toLowerCase();
    }

    private JSObject status() {
        JSObject o = new JSObject();
        o.put("running", OnAirService.running);
        o.put("routed", routed);
        o.put("notifications", notesState());
        return o;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    // ---------- Stay On Air ----------
    @PluginMethod
    public void startOnAir(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED && !call.getBoolean("askedNotes", false)) {
            call.getData().put("askedNotes", true);
            requestPermissionForAlias("notifications", call, "afterAirNotes");
            return;
        }
        afterAirNotes(call);
    }

    @PermissionCallback
    private void afterAirNotes(PluginCall call) {
        // Stay On Air runs even if notifications were turned down; Android then lists it only under running apps
        if (!OnAirService.start(getContext(), call.getString("channel", ""), call.getString("call", ""))) {
            call.reject("Android wouldn't start Stay On Air", "NO_START");
            return;
        }
        OnAirService.running = true;
        call.resolve(status());
    }

    @PluginMethod
    public void stopOnAir(PluginCall call) {
        OnAirService.stop(getContext());
        OnAirService.running = false;
        call.resolve(status());
    }

    // ---------- notifications ----------
    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(status());
            return;
        }
        requestPermissionForAlias("notifications", call, "afterNotes");
    }

    @PermissionCallback
    private void afterNotes(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void incoming(PluginCall call) {
        Context ctx = getContext();
        String title = call.getString("title", "Walkie-Talkie");
        String text = call.getString("text", "");
        try {
            Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra(EXTRA_HERE, true);
            PendingIntent openPi = PendingIntent.getActivity(ctx, 4, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CALLS)
                .setSmallIcon(R.drawable.ic_stat_trip)
                .setContentTitle(title)
                .setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVibrate(new long[] { 0, 250, 90, 250, 90, 400 })
                .setAutoCancel(true)
                .setTimeoutAfter(60000)
                .setContentIntent(openPi);
            NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
            if (nm.areNotificationsEnabled()) nm.notify(CALL_NOTE_ID, b.build());
            JSObject o = status();
            o.put("shown", nm.areNotificationsEnabled());
            call.resolve(o);
        } catch (SecurityException e) {
            call.reject("Notifications aren't allowed", "NO_NOTES");
        } catch (Exception e) {
            call.reject("Couldn't show the notification", "NO_NOTE");
        }
    }

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void vibrate(PluginCall call) {
        try {
            Vibrator v = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 250, 90, 250, 90, 400 }, -1));
        } catch (Exception ignored) {}
        call.resolve();
    }

    // ---------- Bluetooth headset or the truck's hands-free ----------
    @PluginMethod
    public void bluetooth(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        JSObject o = new JSObject();
        if (on) {
            String name = route();
            o.put("routed", name != null);
            if (name != null) o.put("device", name);
        } else {
            unroute();
            o.put("routed", false);
        }
        call.resolve(o);
    }

    private AudioManager audio() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    /** Sends the call audio (microphone and sound) to a connected Bluetooth headset; answers its name, or null if none. */
    @SuppressWarnings("deprecation")
    private synchronized String route() {
        AudioManager am = audio();
        if (am == null) return null;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo pick = null;
                for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                    int t = d.getType();
                    if (t == AudioDeviceInfo.TYPE_BLE_HEADSET) {
                        pick = d;
                        break;
                    }
                    if (t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO && pick == null) pick = d;
                }
                if (pick == null) return null;
                am.setMode(AudioManager.MODE_IN_COMMUNICATION);
                if (!am.setCommunicationDevice(pick)) {
                    am.setMode(AudioManager.MODE_NORMAL);
                    return null;
                }
                routed = true;
                CharSequence n = pick.getProductName();
                return n == null || n.length() == 0 ? "Bluetooth" : n.toString();
            }
            // Android 8 to 11: Bluetooth SCO, if a headset with a microphone is connected
            AudioDeviceInfo sco = null;
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                    sco = d;
                    break;
                }
            }
            if (sco == null || !am.isBluetoothScoAvailableOffCall()) return null;
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            am.startBluetoothSco();
            am.setBluetoothScoOn(true);
            routed = true;
            CharSequence n = sco.getProductName();
            return n == null || n.length() == 0 ? "Bluetooth" : n.toString();
        } catch (Exception e) {
            return null;
        }
    }

    @SuppressWarnings("deprecation")
    private synchronized void unroute() {
        if (!routed) return;
        routed = false;
        AudioManager am = audio();
        if (am == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                am.clearCommunicationDevice();
            } else {
                am.setBluetoothScoOn(false);
                am.stopBluetoothSco();
            }
            am.setMode(AudioManager.MODE_NORMAL);
        } catch (Exception ignored) {}
    }
}
