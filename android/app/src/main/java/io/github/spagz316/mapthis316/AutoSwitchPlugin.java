package io.github.spagz316.mapthis316;

import android.app.Activity;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Auto Car/Truck Switch, the phone side (the map page uses it when it's there; the website works without it):
 * - Bluetooth: pick the truck's stereo (or any paired device) once; when the phone connects to it the map switches.
 *   Android's own "connected / disconnected" message wakes BtReceiver, which is switched on only while a device is
 *   picked and switched off again when the switch is turned off, so nothing runs or polls otherwise.
 * - NFC: tap a sticker. While the map is open and the switch is on, the map hears every tag it's held to
 *   (foreground dispatch, not reader mode, so tap-to-pay keeps working). Setup can write the switch link onto a sticker.
 * - Links: a sticker or QR code holding mapthis316://switch/truck or mapthis316://switch/car opens the app and switches,
 *   even when the map is closed. Nothing else is accepted.
 * No Google Play services, no Firebase, nothing sent anywhere by this code.
 */
@CapacitorPlugin(name = "AutoSwitch", permissions = { @Permission(alias = "nearby", strings = { "android.permission.BLUETOOTH_CONNECT" }) })
public class AutoSwitchPlugin extends Plugin {
    static final String PREFS = "autoswitch";
    static final String K_ADDRESS = "btAddress";
    static final String K_BT = "pendingBt";        // "1|AA:BB:..|1734700000000" (connected|address|at)
    static final String K_LINK = "pendingLink";    // "nfc|mapthis316://switch/truck|1734700000000" (via|uri|at)
    private static final Pattern SWITCH_LINK = Pattern.compile("^mapthis316://switch/(truck|car)/?$", Pattern.CASE_INSENSITIVE);
    private static final long SETUP_WAIT_MS = 20000;

    /** The plugin while the map is open, so BtReceiver can tell the page straight away (null when it's closed). */
    static volatile AutoSwitchPlugin live;

    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean listenOn = false;   // the switch's NFC option is on
    private boolean resumed = false;       // the map is on screen
    private boolean dispatchOn = false;    // NFC foreground dispatch is running
    private PluginCall setupCall;          // a sticker setup waiting for a tap
    private Runnable setupTimeout;
    private String lastSetupUid = "";      // the sticker just set up, so it doesn't also count as a tap
    private volatile long lastSetupAt = 0;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    @Override
    public void load() {
        live = this;
        // opened by a sticker or a QR code link while the app was closed
        Activity a = getActivity();
        if (a != null) handleLink(a.getIntent());
    }

    // ---------- NFC on/off ----------
    @PluginMethod
    public void status(PluginCall call) {
        JSObject o = new JSObject();
        NfcAdapter nfc = nfc();
        o.put("nfc", nfc == null ? "none" : (nfc.isEnabled() ? "on" : "off"));
        call.resolve(o);
    }

    private NfcAdapter nfc() {
        try { return NfcAdapter.getDefaultAdapter(getContext()); } catch (Exception e) { return null; }
    }

    // ---------- Bluetooth ----------
    private String btState() {
        if (Build.VERSION.SDK_INT < 31) return "granted";   // Android 11 and older: the plain Bluetooth permission covers it
        PermissionState s = getPermissionState("nearby");
        if (s == PermissionState.GRANTED) return "granted";
        if (s == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    @PluginMethod
    public void btPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31 && Boolean.TRUE.equals(call.getBoolean("ask", false)) && getPermissionState("nearby") != PermissionState.GRANTED) {
            // Android 12 and up: "Nearby devices", asked only when you pick a Bluetooth device for the switch
            requestPermissionForAlias("nearby", call, "afterBtPermission");
            return;
        }
        JSObject o = new JSObject();
        o.put("bt", btState());
        call.resolve(o);
    }

    @PermissionCallback
    private void afterBtPermission(PluginCall call) {
        JSObject o = new JSObject();
        o.put("bt", btState());
        call.resolve(o);
    }

    @PluginMethod
    public void btDevices(PluginCall call) {
        JSObject o = new JSObject();
        JSArray list = new JSArray();
        boolean off = true;
        try {
            BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter ad = bm != null ? bm.getAdapter() : null;
            if (ad != null && ad.isEnabled()) {
                off = false;
                Set<BluetoothDevice> paired = ad.getBondedDevices();
                if (paired != null) for (BluetoothDevice d : paired) {
                    JSObject one = new JSObject();
                    String name = null;
                    try { name = d.getName(); } catch (SecurityException ignored) { }
                    one.put("name", name == null || name.isEmpty() ? d.getAddress() : name);
                    one.put("address", d.getAddress());
                    list.put(one);
                }
            }
        } catch (SecurityException e) {
            // "Nearby devices" not allowed: an empty list, and the page asks again with btPermission
            off = false;
            o.put("denied", true);
        } catch (Exception ignored) { }
        o.put("devices", list);
        o.put("off", off);
        call.resolve(o);
    }

    @PluginMethod
    public void btWatch(PluginCall call) {
        String address = call.getString("address", "");
        address = address == null ? "" : address.trim().toUpperCase(Locale.ROOT);
        Context c = getContext();
        boolean on = !address.isEmpty();
        if (on) prefs(c).edit().putString(K_ADDRESS, address).apply();
        else prefs(c).edit().remove(K_ADDRESS).remove(K_BT).apply();
        try {
            // BtReceiver only exists to Android while a device is picked: nothing wakes up while the switch is off
            c.getPackageManager().setComponentEnabledSetting(new ComponentName(c, BtReceiver.class),
                on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP);
        } catch (Exception ignored) { }
        call.resolve(new JSObject());
    }

    /** From BtReceiver, on the main thread. */
    void btEvent(boolean connected, String address, long at) {
        JSObject o = new JSObject();
        o.put("connected", connected);
        o.put("address", address);
        o.put("at", at);
        notifyListeners("bt", o);
    }

    // ---------- NFC tags ----------
    @PluginMethod
    public void nfcListen(PluginCall call) {
        listenOn = Boolean.TRUE.equals(call.getBoolean("on", false));
        main.post(this::updateDispatch);
        call.resolve(new JSObject());
    }

    @PluginMethod
    public void nfcSetup(PluginCall call) {
        // only the map's own two links are ever written onto a tag; anything else pairs the tag by its number only
        final String asked = call.getString("uri", "");
        final String uri = asked != null && SWITCH_LINK.matcher(asked).matches() ? asked : "";
        main.post(() -> {
            if (setupCall != null) { PluginCall old = setupCall; clearSetup(); old.reject("cancelled"); }
            if (nfc() == null) { call.reject("This phone has no NFC", "NO_NFC"); return; }
            call.getData().put("uri", uri == null ? "" : uri);
            setupCall = call;
            setupTimeout = () -> {
                if (setupCall == call) { clearSetup(); updateDispatch(); call.reject("timeout"); }
            };
            main.postDelayed(setupTimeout, SETUP_WAIT_MS);
            updateDispatch();
        });
    }

    private void clearSetup() {
        if (setupTimeout != null) main.removeCallbacks(setupTimeout);
        setupTimeout = null;
        setupCall = null;
    }

    /** Main thread only. Foreground dispatch runs only while the map is on screen and the switch or a setup wants it. */
    private void updateDispatch() {
        Activity a = getActivity();
        NfcAdapter nfc = nfc();
        boolean want = resumed && (listenOn || setupCall != null) && a != null && nfc != null;
        try {
            if (want && !dispatchOn) {
                Intent i = new Intent(a, a.getClass()).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                // mutable on Android 12 and up, so Android can add the tag to it
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pi = PendingIntent.getActivity(a, 316, i, flags);
                nfc.enableForegroundDispatch(a, pi, null, null);
                dispatchOn = true;
            } else if (!want && dispatchOn) {
                if (a != null && nfc != null) nfc.disableForegroundDispatch(a);
                dispatchOn = false;
            }
        } catch (Exception e) {
            dispatchOn = false;
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        resumed = true;
        updateDispatch();
    }

    @Override
    protected void handleOnPause() {
        // Android needs foreground dispatch turned off before the map leaves the screen
        resumed = false;
        updateDispatch();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        if (setupCall != null) { PluginCall old = setupCall; clearSetup(); old.reject("cancelled"); }
        resumed = false;
        updateDispatch();
        if (live == this) live = null;
        super.handleOnDestroy();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null) return;
        String action = intent.getAction();
        boolean tagAction = NfcAdapter.ACTION_TAG_DISCOVERED.equals(action) || NfcAdapter.ACTION_TECH_DISCOVERED.equals(action)
            || NfcAdapter.ACTION_NDEF_DISCOVERED.equals(action);
        Tag tag = tagAction ? tagOf(intent) : null;
        // a sticker being set up is only the setup, never a tap or a link as well
        if (tag != null && setupCall != null) {
            final PluginCall call = setupCall;
            final String uri = call.getData().getString("uri", "");
            clearSetup();
            updateDispatch();
            consume(intent);
            final String uid = hex(tag.getId());
            lastSetupUid = uid;
            lastSetupAt = System.currentTimeMillis();
            new Thread(() -> {
                boolean wrote = write(tag, uri);
                lastSetupAt = System.currentTimeMillis();
                JSObject o = new JSObject();
                o.put("uid", uid);
                o.put("wrote", wrote);
                call.resolve(o);
            }, "MapTHis316 NFC setup").start();
            return;
        }
        // a switch link (sticker read by Android while the map was in the background, or a QR code / web link)
        if (handleLink(intent)) return;
        if (tag != null) {
            consume(intent);
            if (!listenOn) return;
            String uid = hex(tag.getId());
            if (uid.equals(lastSetupUid) && System.currentTimeMillis() - lastSetupAt < 3000) return;
            JSObject o = new JSObject();
            o.put("uid", uid);
            o.put("uri", firstUri(intent, tag));
            notifyListeners("tag", o);
        }
    }

    @SuppressWarnings("deprecation")
    private static Tag tagOf(Intent i) {
        try {
            if (Build.VERSION.SDK_INT >= 34) return i.getParcelableExtra(NfcAdapter.EXTRA_TAG, Tag.class);
            return i.getParcelableExtra(NfcAdapter.EXTRA_TAG);
        } catch (Exception e) {
            return null;
        }
    }

    static String hex(byte[] b) {
        if (b == null) return "";
        StringBuilder s = new StringBuilder(b.length * 2);
        for (byte x : b) s.append(String.format(Locale.ROOT, "%02X", x & 0xff));
        return s.toString();
    }

    /** The first web or app link stored on the tag, or "" (read from what Android already handed over, no extra reading). */
    @SuppressWarnings("deprecation")
    private static String firstUri(Intent i, Tag tag) {
        try {
            Parcelable[] raw = Build.VERSION.SDK_INT >= 34
                ? i.getParcelableArrayExtra(NfcAdapter.EXTRA_NDEF_MESSAGES, NdefMessage.class)
                : i.getParcelableArrayExtra(NfcAdapter.EXTRA_NDEF_MESSAGES);
            NdefMessage msg = null;
            if (raw != null && raw.length > 0 && raw[0] instanceof NdefMessage) msg = (NdefMessage) raw[0];
            if (msg == null) {
                Ndef n = Ndef.get(tag);
                if (n != null) msg = n.getCachedNdefMessage();
            }
            if (msg == null) return "";
            for (NdefRecord r : msg.getRecords()) {
                Uri u = r.toUri();
                if (u != null) return u.toString();
            }
        } catch (Exception ignored) { }
        return "";
    }

    /** Writes one link onto the sticker, off the main thread. False if it can't be written (locked, too small, no link). */
    private static boolean write(Tag tag, String uri) {
        if (uri == null || uri.isEmpty() || uri.length() > 512) return false;
        try {
            NdefMessage msg = new NdefMessage(new NdefRecord[] { NdefRecord.createUri(uri) });
            Ndef ndef = Ndef.get(tag);
            if (ndef != null) {
                try {
                    ndef.connect();
                    if (!ndef.isWritable() || ndef.getMaxSize() < msg.toByteArray().length) return false;
                    ndef.writeNdefMessage(msg);
                    return true;
                } finally {
                    try { ndef.close(); } catch (Exception ignored) { }
                }
            }
            NdefFormatable f = NdefFormatable.get(tag);
            if (f != null) {
                try {
                    f.connect();
                    f.format(msg);
                    return true;
                } finally {
                    try { f.close(); } catch (Exception ignored) { }
                }
            }
        } catch (Exception ignored) { }
        return false;
    }

    // ---------- switch links ----------
    /** True if the intent held a switch link (kept for pending() and told to the page). Anything else is ignored. */
    private boolean handleLink(Intent intent) {
        if (intent == null) return false;
        Uri data = intent.getData();
        if (data == null) return false;
        String action = intent.getAction();
        boolean ndef = NfcAdapter.ACTION_NDEF_DISCOVERED.equals(action);
        if (!ndef && !Intent.ACTION_VIEW.equals(action)) return false;
        String uri = data.toString();
        if (!SWITCH_LINK.matcher(uri).matches()) return false;
        consume(intent);
        String via = ndef ? "nfc" : "link";
        long at = System.currentTimeMillis();
        prefs(getContext()).edit().putString(K_LINK, via + "|" + uri + "|" + at).apply();
        JSObject o = new JSObject();
        o.put("uri", uri);
        o.put("via", via);
        o.put("at", at);
        notifyListeners("link", o);
        return true;
    }

    /** Marks a tag or link as handled, so reloading the map (recreate) doesn't switch again. */
    private void consume(Intent intent) {
        try {
            intent.setData(null);
            intent.setAction(Intent.ACTION_MAIN);
            intent.removeExtra(NfcAdapter.EXTRA_TAG);
            Activity a = getActivity();
            Intent cur = a != null ? a.getIntent() : null;
            if (cur != null && cur != intent) {
                String ca = cur.getAction();
                if (Intent.ACTION_VIEW.equals(ca) || NfcAdapter.ACTION_NDEF_DISCOVERED.equals(ca) || NfcAdapter.ACTION_TAG_DISCOVERED.equals(ca) || NfcAdapter.ACTION_TECH_DISCOVERED.equals(ca)) {
                    cur.setData(null);
                    cur.setAction(Intent.ACTION_MAIN);
                    cur.removeExtra(NfcAdapter.EXTRA_TAG);
                }
            }
        } catch (Exception ignored) { }
    }

    // ---------- what happened while the map was closed ----------
    @PluginMethod
    public void pending(PluginCall call) {
        SharedPreferences p = prefs(getContext());
        JSObject o = new JSObject();
        o.put("bt", parseBt(p.getString(K_BT, null)));
        o.put("link", parseLink(p.getString(K_LINK, null)));
        p.edit().remove(K_BT).remove(K_LINK).apply();
        call.resolve(o);
    }

    private static Object parseBt(String s) {
        try {
            String[] f = s.split("\\|");
            JSObject o = new JSObject();
            o.put("connected", "1".equals(f[0]));
            o.put("address", f[1]);
            o.put("at", Long.parseLong(f[2]));
            return o;
        } catch (Exception e) {
            return JSObject.NULL;
        }
    }

    private static Object parseLink(String s) {
        try {
            // the link itself can't hold "|" (it matched the switch pattern), so three fields
            String[] f = s.split("\\|");
            JSObject o = new JSObject();
            o.put("via", f[0]);
            o.put("uri", f[1]);
            o.put("at", Long.parseLong(f[2]));
            return o;
        } catch (Exception e) {
            return JSObject.NULL;
        }
    }
}
