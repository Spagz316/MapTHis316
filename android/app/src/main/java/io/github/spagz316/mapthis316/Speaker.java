package io.github.spagz316.mapthis316;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Says alerts out loud with the phone's own text-to-speech engine (whatever the phone has installed; on GrapheneOS
 * that's usually RHVoice or eSpeak, no Google needed). Speaks as navigation guidance, so music ducks under it.
 */
final class Speaker {
    private static TextToSpeech tts;
    private static boolean ready = false;
    private static boolean failed = false;
    private static final List<String> waiting = new ArrayList<>();
    private static int n = 0;

    private Speaker() {}

    static synchronized void say(Context ctx, String text) {
        if (text == null || text.trim().isEmpty() || failed) return;
        if (tts == null) {
            waiting.add(text);
            try {
                tts = new TextToSpeech(ctx.getApplicationContext(), status -> onInit(status));
            } catch (Exception e) {
                failed = true;
                waiting.clear();
            }
            return;
        }
        if (!ready) {
            waiting.add(text);
            return;
        }
        speakNow(text);
    }

    private static synchronized void onInit(int status) {
        if (status != TextToSpeech.SUCCESS || tts == null) {
            failed = true;
            waiting.clear();
            return;
        }
        ready = true;
        try {
            int r = tts.setLanguage(Locale.getDefault());
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.US);
            tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
        } catch (Exception ignored) {}
        for (String t : waiting) speakNow(t);
        waiting.clear();
    }

    private static void speakNow(String text) {
        try {
            tts.speak(text, TextToSpeech.QUEUE_ADD, new Bundle(), "mapthis316-" + (++n));
        } catch (Exception ignored) {}
    }
}
