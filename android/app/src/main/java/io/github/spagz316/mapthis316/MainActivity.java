package io.github.spagz316.mapthis316;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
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
    }
}
