package io.github.spagz316.mapthis316;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import android.webkit.WebView;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The app's own plugin: trip tracking with the screen off, saving files to Downloads, sharing text.
        registerPlugin(MapAppPlugin.class);
        // The Walkie-Talkie's phone side: Stay On Air with the screen off, Bluetooth headsets, call notifications.
        registerPlugin(WalkiePlugin.class);
        super.onCreate(savedInstanceState);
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

    // a push-to-talk button (Bluetooth, wired or built in) goes to the Walkie-Talkie first while it's set up
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        WalkiePlugin w = WalkiePlugin.instance;
        if (w != null && w.handleKey(event)) return true;
        return super.dispatchKeyEvent(event);
    }
}
