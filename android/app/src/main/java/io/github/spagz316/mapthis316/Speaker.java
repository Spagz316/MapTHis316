package io.github.spagz316.mapthis316;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Says alerts out loud with the phone's own text-to-speech engine (whatever the phone has installed; on GrapheneOS
 * that's usually RHVoice or eSpeak, no Google needed). Speaks as navigation guidance, so music ducks under it.
 * The voice you pick in the map (turn-by-turn, Voice button) is kept in SharedPreferences "speaker"/"voice" and used
 * for everything the map says. Only voices that work without a connection are offered (no data, no battery drain).
 */
final class Speaker {
    private static TextToSpeech tts;
    private static boolean ready = false;
    private static boolean failed = false;
    private static final List<String> waiting = new ArrayList<>();
    private static int n = 0;
    private static final List<Runnable> onReady = new ArrayList<>();
    private static Context app;

    private Speaker() {}

    private static SharedPreferences prefs() { return app.getSharedPreferences("speaker", Context.MODE_PRIVATE); }

    /** Starts the engine if needed and runs r once it's ready (or right away if it failed, so callers never hang). */
    static synchronized void whenReady(Context ctx, Runnable r) {
        app = ctx.getApplicationContext();
        if (ready || failed) { r.run(); return; }
        onReady.add(r);
        if (tts == null) {
            try { tts = new TextToSpeech(app, status -> onInit(status)); }
            catch (Exception e) { failed = true; runReady(); }
        }
    }

    private static void runReady() {
        List<Runnable> rs = new ArrayList<>(onReady); onReady.clear();
        for (Runnable r : rs) { try { r.run(); } catch (Exception ignored) {} }
    }

    /** The phone's offline voices: name, language and whether it's the one in use. Empty if the engine has none. */
    static synchronized List<String[]> voices() {
        List<String[]> out = new ArrayList<>();
        if (!ready || tts == null) return out;
        try {
            Set<Voice> vs = tts.getVoices();
            if (vs == null) return out;
            for (Voice v : vs) {
                if (v == null || v.isNetworkConnectionRequired()) continue;
                Set<String> f = v.getFeatures();
                if (f != null && f.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                Locale l = v.getLocale();
                out.add(new String[] { v.getName(), l == null ? "" : l.toLanguageTag() });
            }
        } catch (Exception ignored) {}
        return out;
    }

    static synchronized String chosen() { return app == null ? "" : prefs().getString("voice", ""); }

    /** Picks a voice by name ("" = the phone's default) and keeps it for next time. */
    static synchronized boolean setVoice(String name) {
        if (app == null) return false;
        prefs().edit().putString("voice", name == null ? "" : name).apply();
        return applyVoice();
    }

    private static boolean applyVoice() {
        if (!ready || tts == null) return false;
        String want = chosen();
        try {
            if (want.isEmpty()) { Voice d = tts.getDefaultVoice(); if (d != null) tts.setVoice(d); return true; }
            Set<Voice> vs = tts.getVoices();
            if (vs != null) for (Voice v : vs) if (v != null && want.equals(v.getName()) && !v.isNetworkConnectionRequired()) { return tts.setVoice(v) == TextToSpeech.SUCCESS; }
        } catch (Exception ignored) {}
        return false;
    }

    /** Stops whatever the map is saying right now (Weather Radio's Stop button). */
    static synchronized void stop() {
        waiting.clear();
        try { if (tts != null) tts.stop(); } catch (Exception ignored) {}
    }

    static synchronized void say(Context ctx, String text) {
        if (text == null || text.trim().isEmpty() || failed) return;
        app = ctx.getApplicationContext();
        if (tts == null) {
            waiting.add(text);
            try {
                tts = new TextToSpeech(ctx.getApplicationContext(), status -> onInit(status));
            } catch (Exception e) {
                failed = true;
                waiting.clear();
                runReady();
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
            runReady();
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
        if (app != null) applyVoice();
        for (String t : waiting) speakNow(t);
        waiting.clear();
        runReady();
    }

    private static void speakNow(String text) {
        try {
            tts.speak(text, TextToSpeech.QUEUE_ADD, new Bundle(), "mapthis316-" + (++n));
        } catch (Exception ignored) {}
    }
}
