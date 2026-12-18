package io.github.spagz316.mapthis316;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

/** Wakes up for an hours-of-service warning that's due while the screen is off, and lets BgAlerts say it. */
public class AlertReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        final PendingResult done = goAsync();
        try {
            BgAlerts.checkTimed(ctx.getApplicationContext());
        } catch (Exception ignored) {}
        // give the voice a few seconds to finish before Android may put the app back to sleep
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                done.finish();
            } catch (Exception ignored) {}
        }, 8000);
    }
}
