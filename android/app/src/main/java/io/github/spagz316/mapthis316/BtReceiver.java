package io.github.spagz316.mapthis316;

import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * Auto Car/Truck Switch: hears Android's own "Bluetooth device connected / disconnected" message.
 * It's switched off in the manifest and switched on only while a device is picked for the switch (AutoSwitchPlugin.btWatch),
 * so it never wakes the phone otherwise. When the picked device connects or drops, it keeps that for the map
 * (read with pending() when the map opens) and tells the map straight away if it's open. Cheap, and never crashes.
 * Only the Bluetooth system can send these two messages (Android marks them protected), and anything else is ignored.
 */
public class BtReceiver extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        try {
            if (intent == null) return;
            String action = intent.getAction();
            boolean connected = BluetoothDevice.ACTION_ACL_CONNECTED.equals(action);
            if (!connected && !BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(action)) return;
            String want = AutoSwitchPlugin.prefs(context).getString(AutoSwitchPlugin.K_ADDRESS, "");
            if (want == null || want.isEmpty()) return;
            // the typed way to read it on Android 14 and up (it misbehaves on 13)
            BluetoothDevice d = Build.VERSION.SDK_INT >= 34
                ? intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class)
                : intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
            String address = d != null ? d.getAddress() : null;
            if (address == null || !address.equalsIgnoreCase(want)) return;
            address = address.toUpperCase(java.util.Locale.ROOT);
            long at = System.currentTimeMillis();
            AutoSwitchPlugin.prefs(context).edit().putString(AutoSwitchPlugin.K_BT, (connected ? "1" : "0") + "|" + address + "|" + at).apply();
            AutoSwitchPlugin p = AutoSwitchPlugin.live;
            if (p != null) p.btEvent(connected, address, at);
        } catch (Exception ignored) {
            // a SecurityException or anything odd: the switch just doesn't fire this time
        }
    }
}
