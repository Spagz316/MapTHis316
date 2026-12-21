package io.github.spagz316.mapthis316;

import android.location.Location;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * GPS fixes kept in memory while trip tracking runs, so the map can catch up on everything that happened while the
 * screen was off. Each fix gets a number (seq). Only useful fixes are kept: a move of 5 m or more, or one every 15 s.
 * Nothing here leaves the phone.
 */
final class TrackStore {
    static final int MAX_KEPT = 40000; // about 2 days of driving at highway speed
    // seq, time (ms), lat, lng, accuracy (m), altitude (m), speed (m/s), bearing (deg); NaN when the phone gave none
    private static final ArrayDeque<double[]> kept = new ArrayDeque<>();
    private static long seq = 0;
    private static double[] lastKept = null;

    interface Sink {
        void onFix(double[] fix);
        void onStopped();
    }

    static volatile Sink sink;

    private TrackStore() {}

    static synchronized double[] add(Location l) {
        seq++;
        double[] p = new double[] {
            seq,
            l.getTime(),
            l.getLatitude(),
            l.getLongitude(),
            l.hasAccuracy() ? l.getAccuracy() : Double.NaN,
            l.hasAltitude() ? l.getAltitude() : Double.NaN,
            l.hasSpeed() ? l.getSpeed() : Double.NaN,
            l.hasBearing() ? l.getBearing() : Double.NaN
        };
        if (lastKept == null || p[1] - lastKept[1] >= 15000 || metres(lastKept, p) >= 5) {
            kept.addLast(p);
            lastKept = p;
            while (kept.size() > MAX_KEPT) kept.removeFirst();
        }
        return p;
    }

    /** Kept fixes numbered after `after`, oldest first, at most `limit`. */
    static synchronized List<double[]> after(long after, int limit) {
        List<double[]> out = new ArrayList<>();
        for (double[] p : kept) {
            if ((long) p[0] <= after) continue;
            out.add(p);
            if (out.size() >= limit) break;
        }
        return out;
    }

    static synchronized long lastSeq() {
        return seq;
    }

    /** Panic Wipe: forget every kept fix. Numbering carries on, so nothing older can come back as new. */
    static synchronized void clear() {
        kept.clear();
        lastKept = null;
    }

    static double metres(double[] a, double[] b) {
        double r = Math.PI / 180;
        double x = (b[3] - a[3]) * r * Math.cos((a[2] + b[2]) / 2 * r);
        double y = (b[2] - a[2]) * r;
        return Math.sqrt(x * x + y * y) * 6371000;
    }
}
