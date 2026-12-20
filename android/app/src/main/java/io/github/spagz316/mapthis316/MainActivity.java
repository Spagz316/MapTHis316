package io.github.spagz316.mapthis316;

import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import android.webkit.WebView;
import android.view.KeyEvent;
import android.webkit.RenderProcessGoneDetail;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.util.Log;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The app's own plugin: trip tracking with the screen off, saving files to Downloads, sharing text.
        registerPlugin(MapAppPlugin.class);
        // The Walkie-Talkie's phone side: Stay On Air with the screen off, Bluetooth headsets, call notifications.
        registerPlugin(WalkiePlugin.class);
        // Auto Car/Truck Switch: a paired Bluetooth device, an NFC sticker or a QR code link switches the map.
        registerPlugin(AutoSwitchPlugin.class);
        super.onCreate(savedInstanceState);
        // MJ (Dec 19): if the app closes by itself, keep what happened so it can be copied and fixed, and if the map's
        // web view crashes (out of memory, a graphics fault), reload the map instead of closing the whole app.
        keepCrashes();
        if (getBridge() != null) getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                boolean crashed = Build.VERSION.SDK_INT >= 26 && detail != null && detail.didCrash();
                writeCrash("The map's web view stopped (" + (crashed ? "crashed" : "closed by Android to free memory") + "). The map reloaded.\n");
                recreate();
                return true;
            }
        });
        showLastCrash();
        EdgeToEdge.enable(this);
        // Like a navigation app, the screen stays on while the map is open and in front. Android drops this by itself
        // when you leave the app or lock the phone. The map's "Keep screen on" switch can turn it off.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Back (button or gesture) goes back inside the map first: an open menu or box closes before the app leaves
        // (MJ, Dec 19). The map adds a Back step while a menu is open; with none left, Back leaves the app as usual.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv != null && wv.canGoBack()) { wv.goBack(); return; }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }

    // a push-to-talk button (Bluetooth, wired or built in) goes to the Walkie-Talkie first while it's set up.
    // While the map is on screen this is the path for a volume key too (true hold to talk); a key taken here never
    // reaches the session's volume-key path, and the plugin sends each press only once either way.
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        WalkiePlugin w = WalkiePlugin.instance;
        if (w != null && w.handleKey(event)) return true;
        return super.dispatchKeyEvent(event);
    }

    private String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; } }
    private File crashFile() { return new File(getFilesDir(), "last-crash.txt"); }
    private void writeCrash(String text) {
        try (FileOutputStream o = new FileOutputStream(crashFile())) {
            o.write(("MapTHis316 " + version() + ", Android " + Build.VERSION.RELEASE + ", " + Build.MODEL + "\n"
                + new java.util.Date() + "\n" + text).getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }
    private void keepCrashes() {
        final Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            StringWriter sw = new StringWriter(); e.printStackTrace(new PrintWriter(sw));
            String st = sw.toString(); if (st.length() > 8000) st = st.substring(0, 8000);
            writeCrash("The app closed: " + st);
            if (before != null) before.uncaughtException(t, e);
        });
    }
    private void showLastCrash() {
        File f = crashFile();
        if (!f.exists()) return;
        String text;
        try { text = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); } catch (Exception e) { text = ""; }
        f.delete();
        if (text.isEmpty()) return;
        final String details = text;
        try {
            new AlertDialog.Builder(this)
                .setTitle("MapTHis316 Closed Unexpectedly")
                .setMessage("It stopped the last time it was open. Copy the details and send them to get it fixed.")
                .setPositiveButton("Copy Details", (d, w) -> {
                    ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("MapTHis316 crash details", details));
                })
                .setNegativeButton("Dismiss", null)
                .show();
        } catch (Exception e) { Log.w("MapTHis316", "crash dialog", e); }
    }
}
