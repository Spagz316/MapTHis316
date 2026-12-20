package io.github.spagz316.mapthis316;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.media.AudioAttributes;
import android.media.VolumeProvider;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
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
 * - setPtt / learnPtt / clearPtt / pttStatus: a Bluetooth or wired push-to-talk button, press and hold to talk
 *   (MJ, Dec 19). Sends "ptt" {down} on press and let go; "Set PTT Button" learns any button you press.
 *   A volume key set as the PTT button also works with the screen off or the app in the background (MJ, Dec 20):
 *   the media session then takes the volume keys (a "remote" volume), and the other volume key still changes the
 *   music volume as usual.
 * No Google Play services, no Firebase, nothing sent anywhere by this code.
 */
@CapacitorPlugin(name = "Walkie", permissions = { @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" }) })
public class WalkiePlugin extends Plugin {
    static final String CALLS = "walkie_calls";
    static final String EXTRA_HERE = "io.github.spagz316.mapthis316.WALKIE_HERE";
    private static final int CALL_NOTE_ID = 320;

    private boolean routed = false;

    // ---------- push-to-talk button ----------
    static WalkiePlugin instance;
    private boolean pttOn = false, learning = false;
    private int pttCode = -1;
    private MediaSession session;
    // everything below runs on the main thread: keys from the activity, the session's callbacks and the timers
    private final Handler main = new Handler(Looper.getMainLooper());
    // what was last sent to the map ("ptt" {down}), so the same press is never sent twice from two paths
    private boolean sentDown = false;
    // true while the session holds the volume keys (a volume key is the PTT button and PTT is on)
    private boolean remoteVolume = false;
    private VolumeProvider volumeKeys;
    // the volume-key path (screen off or another app in front): is the PTT key held, did key repeats arrive,
    // and is the other volume key being pressed right now
    private boolean volDown = false, volRepeats = false, otherVolHeld = false;
    // Android sends repeats while a key is held only when a window gets the key (screen on). With the screen off it
    // sends one "down" and then one "up" (an adjust of 0), so the let-go comes from that "up". Once repeats are seen,
    // a gap of about 700 ms with none also counts as let go. If neither ever comes, the mic closes after 60 seconds.
    private static final long QUIET_MS = 700, SAFETY_MS = 60000;
    private final Runnable volLetGo = () -> { volDown = false; volRepeats = false; setDown(false); };

    private SharedPreferences prefs() { return getContext().getSharedPreferences("walkie", Context.MODE_PRIVATE); }
    private static boolean headsetKey(int c) {
        return c == KeyEvent.KEYCODE_HEADSETHOOK || c == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || c == KeyEvent.KEYCODE_MEDIA_PLAY || c == KeyEvent.KEYCODE_MEDIA_PAUSE;
    }
    private static boolean volumeKey(int c) { return c == KeyEvent.KEYCODE_VOLUME_UP || c == KeyEvent.KEYCODE_VOLUME_DOWN; }
    private static boolean neverTake(int c) {
        return c == KeyEvent.KEYCODE_BACK || c == KeyEvent.KEYCODE_HOME || c == KeyEvent.KEYCODE_POWER || c == KeyEvent.KEYCODE_APP_SWITCH;
    }
    static String keyName(int c) {
        String n = KeyEvent.keyCodeToString(c);
        return n.startsWith("KEYCODE_") ? n.substring(8).replace('_', ' ') : n;
    }
    /** Tells the map the PTT button went down or came up, only when that changes. */
    private void setDown(boolean down) {
        if (down == sentDown) return;
        sentDown = down;
        JSObject o = new JSObject(); o.put("down", down); notifyListeners("ptt", o);
    }
    /** From the activity (keys while the map is on screen) and the media session (Bluetooth buttons). */
    boolean handleKey(KeyEvent e) {
        if (e == null) return false;
        int c = e.getKeyCode();
        if (neverTake(c)) return false;
        if (learning) {
            if (e.getAction() == KeyEvent.ACTION_UP) {
                learning = false; pttCode = c; prefs().edit().putInt("pttCode", c).apply(); updateSession();
                JSObject o = new JSObject(); o.put("code", c); o.put("name", keyName(c)); notifyListeners("pttLearned", o);
            }
            return true;
        }
        if (!pttOn) return false;
        boolean match = pttCode >= 0 ? c == pttCode : headsetKey(c);
        if (!match) return false;
        // the map is on screen and has the key itself (true hold to talk), so the volume-key path stands down
        main.removeCallbacks(volLetGo); volDown = false; volRepeats = false;
        if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) setDown(true);
        else if (e.getAction() == KeyEvent.ACTION_UP) setDown(false);
        return true;
    }
    /** Volume keys that reach the session (screen off, or another app in front): +1 up, -1 down, 0 when a key is let go. */
    private void onVolumeKey(int direction) {
        boolean ptt = pttOn && !learning && volumeKey(pttCode);
        int mine = pttCode == KeyEvent.KEYCODE_VOLUME_UP ? 1 : -1;
        if (ptt && direction == mine) {
            otherVolHeld = false;   // a PTT press: whatever the other key was doing is over
            main.removeCallbacks(volLetGo);
            if (volDown) volRepeats = true; else { volDown = true; setDown(true); }
            main.postDelayed(volLetGo, volRepeats ? QUIET_MS : SAFETY_MS);
            return;
        }
        if (direction == 0) {
            // a key came up. While talking, any let-go ends the talk: a mic left open is worse than an early stop
            if (volDown) { otherVolHeld = false; main.removeCallbacks(volLetGo); volLetGo.run(); return; }
            otherVolHeld = false;
            return;
        }
        // the other volume key still changes the music volume, so the phone isn't stuck at one volume
        otherVolHeld = true;
        try {
            AudioManager am = audio();
            // the stream in use (call audio while talking over a Bluetooth headset, music otherwise), like the phone would
            if (am != null) am.adjustSuggestedStreamVolume(direction > 0 ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, AudioManager.USE_DEFAULT_STREAM_TYPE, AudioManager.FLAG_SHOW_UI);
        } catch (Exception ignored) {}
    }
    /** The session is kept only while PTT is on or a button is being learned (battery). */
    private void updateSession() {
        // only buttons that come in as media or volume keys need the session; any other learned key comes through the
        // activity while the map is on screen, so music apps keep their headset buttons
        boolean want = learning || (pttOn && (pttCode < 0 || headsetKey(pttCode) || volumeKey(pttCode)));
        if (want && session == null) {
            session = new MediaSession(getContext(), "MapTHis316 Walkie-Talkie");
            session.setCallback(new MediaSession.Callback() {
                @Override
                public boolean onMediaButtonEvent(Intent i) {
                    KeyEvent ke = i.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                    if (handleKey(ke)) return true;
                    return super.onMediaButtonEvent(i);
                }
            }, main);
            session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE)
                .setState(PlaybackState.STATE_PLAYING, 0, 1f).build());
            session.setActive(true);
            remoteVolume = false;
        } else if (!want && session != null) {
            session.setActive(false); session.release(); session = null; remoteVolume = false;
        }
        // a volume key as the PTT button: the session takes the volume keys so they arrive with the screen off too.
        // Otherwise the volume keys stay with the phone as usual.
        boolean wantRemote = session != null && pttOn && !learning && volumeKey(pttCode);
        if (session != null && wantRemote != remoteVolume) {
            if (wantRemote) {
                if (volumeKeys == null) volumeKeys = new VolumeProvider(VolumeProvider.VOLUME_CONTROL_RELATIVE, 100, 50) {
                    @Override
                    public void onAdjustVolume(int direction) { main.post(() -> onVolumeKey(direction)); }
                };
                session.setPlaybackToRemote(volumeKeys);
            } else {
                session.setPlaybackToLocal(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).build());
            }
            remoteVolume = wantRemote;
        }
        if (!wantRemote) { main.removeCallbacks(volLetGo); volDown = false; volRepeats = false; otherVolHeld = false; }
        // PTT turned off (or the button changed) in the middle of a press: let go so the mic doesn't stay open
        if (!pttOn && sentDown) setDown(false);
    }
    private JSObject pttInfo() {
        JSObject o = new JSObject(); o.put("on", pttOn); o.put("learning", learning); o.put("code", pttCode);
        o.put("name", pttCode >= 0 ? keyName(pttCode) : ""); return o;
    }
    // the plugin methods run on Capacitor's own thread; the session work goes to the main thread like the keys
    @PluginMethod
    public void setPtt(PluginCall call) { boolean on = Boolean.TRUE.equals(call.getBoolean("on", false)); main.post(() -> { pttOn = on; updateSession(); call.resolve(pttInfo()); }); }
    @PluginMethod
    public void learnPtt(PluginCall call) { boolean on = !Boolean.FALSE.equals(call.getBoolean("on", true)); main.post(() -> { learning = on; updateSession(); call.resolve(pttInfo()); }); }
    @PluginMethod
    public void clearPtt(PluginCall call) { main.post(() -> { pttCode = -1; prefs().edit().remove("pttCode").apply(); if (sentDown) setDown(false); updateSession(); call.resolve(pttInfo()); }); }
    @PluginMethod
    public void pttStatus(PluginCall call) { main.post(() -> call.resolve(pttInfo())); }

    @Override
    public void load() {
        instance = this;
        // the learned PTT button stays saved across restarts; only Use Headset Button (clearPtt) removes it.
        // PTT itself comes back on when the map calls setPtt at start (pttSync in talk.js).
        pttCode = prefs().getInt("pttCode", -1);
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
        pttOn = false; learning = false; updateSession(); if (instance == this) instance = null;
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
