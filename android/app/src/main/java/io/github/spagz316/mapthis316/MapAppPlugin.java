package io.github.spagz316.mapthis316;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.List;

/**
 * MapTHis316's own bridge between the map page and the phone:
 * trip tracking with the screen off (TrackerService), saving files to Downloads, sharing text, and the
 * battery and settings screens. No Google Play services, no analytics, nothing sent anywhere.
 */
@CapacitorPlugin(
    name = "MapApp",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
public class MapAppPlugin extends Plugin implements TrackStore.Sink {
    private volatile boolean onScreen = true;

    @Override
    public void load() {
        TrackStore.sink = this;
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        onScreen = true;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        onScreen = false;
    }

    @Override
    protected void handleOnDestroy() {
        if (TrackStore.sink == this) TrackStore.sink = null;
        super.handleOnDestroy();
    }

    // ---------- events from the tracking service ----------
    @Override
    public void onFix(double[] p) {
        if (!onScreen) return; // the map catches up from the kept fixes when it comes back on screen
        notifyListeners("fix", fixJson(p));
    }

    @Override
    public void onStopped() {
        notifyListeners("stopped", new JSObject());
    }

    private static JSObject fixJson(double[] p) {
        JSObject o = new JSObject();
        o.put("seq", (long) p[0]);
        o.put("time", (long) p[1]);
        o.put("lat", p[2]);
        o.put("lng", p[3]);
        if (!Double.isNaN(p[4])) o.put("acc", p[4]);
        if (!Double.isNaN(p[5])) o.put("alt", p[5]);
        if (!Double.isNaN(p[6])) o.put("speed", p[6]);
        if (!Double.isNaN(p[7])) o.put("heading", p[7]);
        return o;
    }

    private JSObject statusJson() {
        JSObject o = new JSObject();
        o.put("running", TrackerService.running);
        o.put("lastSeq", TrackStore.lastSeq());
        o.put("batteryUnrestricted", batteryUnrestricted());
        o.put("gpsOn", gpsOn());
        o.put("location", String.valueOf(getPermissionState("location")).toLowerCase());
        o.put("notifications", Build.VERSION.SDK_INT >= 33 ? String.valueOf(getPermissionState("notifications")).toLowerCase() : "granted");
        return o;
    }

    private boolean batteryUnrestricted() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private boolean gpsOn() {
        LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        try {
            return lm != null && lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
        } catch (Exception e) {
            return false;
        }
    }

    // ---------- trip tracking ----------
    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusJson());
    }

    @PluginMethod
    public void startTracking(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "afterLocation");
            return;
        }
        afterLocation(call);
    }

    @PermissionCallback
    private void afterLocation(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Location isn't allowed for MapTHis316", "NO_LOCATION");
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED && !call.getBoolean("askedNotes", false)) {
            call.getData().put("askedNotes", true);
            requestPermissionForAlias("notifications", call, "afterNotifications");
            return;
        }
        afterNotifications(call);
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) {
        // Tracking runs even if notifications were turned down; Android then shows it only in its list of running apps.
        if (!TrackerService.start(getContext())) {
            call.reject("Android wouldn't start trip tracking", "NO_START");
            return;
        }
        TrackerService.running = true; // the service flips this itself too; set now so the answer is right
        call.resolve(statusJson());
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        TrackerService.stop(getContext());
        TrackerService.running = false;
        call.resolve(statusJson());
    }

    /** Keeps the screen on while the map is open and in front (like a navigation app), or lets it sleep as usual. */
    @PluginMethod
    public void keepScreenOn(PluginCall call) {
        final boolean on = call.getBoolean("on", true);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            JSObject o = new JSObject();
            o.put("on", on);
            call.resolve(o);
        });
    }

    /** Fixes kept since `after`, oldest first. */
    @PluginMethod
    public void drain(PluginCall call) {
        long after = call.getLong("after", 0L);
        int limit = call.getInt("limit", 2000);
        List<double[]> list = TrackStore.after(after, Math.max(1, Math.min(limit, 5000)));
        JSArray arr = new JSArray();
        for (double[] p : list) arr.put(fixJson(p));
        JSObject o = new JSObject();
        o.put("points", arr);
        o.put("lastSeq", TrackStore.lastSeq());
        call.resolve(o);
    }

    /** Panic Wipe: erase the fixes kept for the screen-off catch-up, so the trail and miles can't rebuild from them. */
    @PluginMethod
    public void clearTrack(PluginCall call) {
        TrackStore.clear();
        call.resolve(statusJson());
    }

    // ---------- alerts with the screen off ----------
    /**
     * {active: true, ahead, rings, states, timed}: the map is going to the background, watch these.
     * {active: false}: the map is back; answers {fired: [ids]} so it doesn't say them again.
     */
    @PluginMethod
    public void setBackground(PluginCall call) {
        JSObject o = new JSObject();
        if (call.getBoolean("active", false)) {
            BgAlerts.configure(getContext(), call.getData());
            o.put("watching", true);
        } else {
            JSArray ids = new JSArray();
            for (String id : BgAlerts.stop(getContext())) ids.put(id);
            o.put("fired", ids);
        }
        call.resolve(o);
    }

    /** Says something out loud with the phone's own voice (the web page has none inside the app). */
    @PluginMethod
    public void speak(PluginCall call) {
        Speaker.say(getContext(), call.getString("text", ""));
        call.resolve();
    }

    // the phone's own offline voices, for the turn-by-turn Voice picker (the WebView lists none of them)
    @PluginMethod
    public void voices(PluginCall call) {
        Speaker.whenReady(getContext(), () -> {
            com.getcapacitor.JSArray list = new com.getcapacitor.JSArray();
            for (String[] v : Speaker.voices()) { JSObject o = new JSObject(); o.put("name", v[0]); o.put("lang", v[1]); list.put(o); }
            JSObject r = new JSObject(); r.put("voices", list); r.put("chosen", Speaker.chosen());
            call.resolve(r);
        });
    }

    @PluginMethod
    public void setVoice(PluginCall call) {
        String name = call.getString("name", "");
        Speaker.whenReady(getContext(), () -> { JSObject r = new JSObject(); r.put("ok", Speaker.setVoice(name)); call.resolve(r); });
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        Speaker.stop();
        call.resolve();
    }

    // ---------- battery and settings ----------
    @PluginMethod
    public void requestBatteryUnrestricted(PluginCall call) {
        Context ctx = getContext();
        if (batteryUnrestricted()) {
            call.resolve(statusJson());
            return;
        }
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.getPackageName()));
            getActivity().startActivity(i);
        } catch (Exception e) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ignored) {}
        }
        call.resolve(statusJson());
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't open settings");
        }
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't open settings");
        }
    }

    // ---------- files and sharing ----------
    /** Saves a file the map made (a backup, a CSV, a KML) in the phone's Downloads folder. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "mapthis316-file");
        String mime = call.getString("mime", "application/octet-stream");
        String b64 = call.getString("data", "");
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new Exception("no uri");
                try (OutputStream out = cr.openOutputStream(uri)) {
                    if (out == null) throw new Exception("no stream");
                    out.write(bytes);
                }
                v.clear();
                v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                cr.update(uri, v, null, null);
            } else {
                File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new Exception("no folder");
                try (FileOutputStream out = new FileOutputStream(new File(dir, name))) {
                    out.write(bytes);
                }
            }
            JSObject o = new JSObject();
            o.put("name", name);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("Couldn't save " + name, "NO_SAVE");
        }
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "");
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, text);
            if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            getActivity().startActivity(Intent.createChooser(send, title == null || title.isEmpty() ? "Share" : title));
            call.resolve();
        } catch (Exception e) {
            call.reject("Couldn't share", "NO_SHARE");
        }
    }
}
