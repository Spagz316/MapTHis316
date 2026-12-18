package io.github.spagz316.mapthis316;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the map watches for while the screen is off, worked out on the phone itself from each GPS fix:
 * - points ahead (a low bridge or a weigh station about 2 miles ahead on the way you're driving)
 * - geofence rings (arriving at and leaving a place)
 * - state lines
 * - timed warnings (the hours-of-service clock)
 * The map hands over the list when the screen goes off and takes it back, with what was already said, when you look
 * again. Plain Java with no Android parts, so it can be checked on a computer.
 */
final class BgWatch {
    static final class Alert {
        final String id, title, text, say;
        final boolean voice;

        Alert(String id, String title, String text, String say, boolean voice) {
            this.id = id;
            this.title = title;
            this.text = text;
            this.say = say;
            this.voice = voice;
        }
    }

    static final class State {
        final String name, code;
        final double[] bb; // min lng, min lat, max lng, max lat
        final List<List<double[]>> polys; // each polygon: outer ring, then holes; each ring flat lng,lat,lng,lat...

        State(String name, String code, List<List<double[]>> polys) {
            this.name = name;
            this.code = code;
            this.polys = polys;
            double[] b = { 180, 90, -180, -90 };
            for (List<double[]> poly : polys) {
                double[] r = poly.get(0);
                for (int i = 0; i + 1 < r.length; i += 2) {
                    b[0] = Math.min(b[0], r[i]);
                    b[1] = Math.min(b[1], r[i + 1]);
                    b[2] = Math.max(b[2], r[i]);
                    b[3] = Math.max(b[3], r[i + 1]);
                }
            }
            bb = b;
        }
    }

    private static final class Ahead {
        String id, say, title, text;
        double lat, lng, xt, reach, cone, rearm;
        boolean voice;
    }

    private static final class Ring {
        String id, name;
        double lat, lng, r;
        Boolean inside = null; // not known until the first good fix
        int votes = 0;
    }

    private static final class Timed {
        String id, title, text, say;
        long at;
        boolean voice;
    }

    static final double MAX_ACC = 150; // fixes rougher than this (metres) are ignored
    static final long STATE_EVERY_MS = 10000;
    static final long LATE_MS = 3 * 3600000L; // a timed warning more than 3 hours late isn't worth saying

    private final List<Ahead> ahead = new ArrayList<>();
    private final Map<String, double[]> alerted = new HashMap<>(); // id -> where the point is, until you're past it
    private final List<Ring> rings = new ArrayList<>();
    private final List<Timed> timed = new ArrayList<>();
    private final List<State> states;
    private final LinkedHashSet<String> fired = new LinkedHashSet<>();
    private double[] prev = null; // last place we took a heading from: lat, lng
    private double heading = Double.NaN;
    private boolean stateKnown = false;
    private String curState = null, pendState = null;
    private int pendN = 0;
    private long stateAt = 0;

    BgWatch(JSONObject cfg, List<State> states) {
        this.states = cfg.optBoolean("states", false) ? states : null;
        JSONArray a = cfg.optJSONArray("ahead");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null || !o.has("lat") || !o.has("lng")) continue;
            Ahead p = new Ahead();
            p.id = o.optString("id", "ahead:" + i);
            p.lat = o.optDouble("lat");
            p.lng = o.optDouble("lng");
            p.say = o.optString("say", "");
            p.title = o.optString("title", "Heads-up");
            p.text = o.optString("text", "");
            p.xt = o.optDouble("xt", 300);
            p.reach = o.optDouble("reach", 3218.7);
            p.cone = o.optDouble("cone", 25);
            p.rearm = o.optDouble("rearm", 8046.7);
            p.voice = o.optBoolean("voice", true);
            if (Double.isNaN(p.lat) || Double.isNaN(p.lng)) continue;
            ahead.add(p);
        }
        JSONArray r = cfg.optJSONArray("rings");
        for (int i = 0; r != null && i < r.length(); i++) {
            JSONObject o = r.optJSONObject(i);
            if (o == null || !o.has("lat") || !o.has("lng")) continue;
            Ring g = new Ring();
            g.id = o.optString("id", "place:" + i);
            g.name = o.optString("name", "your place");
            g.lat = o.optDouble("lat");
            g.lng = o.optDouble("lng");
            g.r = Math.max(30, o.optDouble("r", 150));
            if (Boolean.TRUE.equals(o.opt("inside"))) g.inside = true;
            if (Boolean.FALSE.equals(o.opt("inside"))) g.inside = false;
            if (Double.isNaN(g.lat) || Double.isNaN(g.lng)) continue;
            rings.add(g);
        }
        JSONArray t = cfg.optJSONArray("timed");
        for (int i = 0; t != null && i < t.length(); i++) {
            JSONObject o = t.optJSONObject(i);
            if (o == null || !o.has("at")) continue;
            Timed m = new Timed();
            m.id = o.optString("id", "timed:" + i);
            m.at = o.optLong("at");
            m.title = o.optString("title", "MapTHis316");
            m.text = o.optString("text", "");
            m.say = o.optString("say", m.text);
            m.voice = o.optBoolean("voice", false);
            timed.add(m);
        }
    }

    int aheadCount() {
        return ahead.size();
    }

    int ringCount() {
        return rings.size();
    }

    boolean watchesStates() {
        return states != null;
    }

    synchronized List<String> fired() {
        return new ArrayList<>(fired);
    }

    /** Everything a new fix sets off, in order. */
    synchronized List<Alert> onFix(double lat, double lng, long time, double speed, double bearing, double acc) {
        List<Alert> out = new ArrayList<>();
        if (!Double.isNaN(acc) && acc > MAX_ACC) return out;
        double[] here = { lat, lng };
        // which way you're going: the phone's own heading when moving, otherwise from the last 20 m you covered
        if (!Double.isNaN(bearing) && !Double.isNaN(speed) && speed > 2) {
            heading = bearing;
            prev = here;
        } else if (prev == null) {
            prev = here;
        } else if (metres(prev, here) >= 20) {
            heading = bearingTo(prev, here);
            prev = here;
        }
        checkAhead(here, out);
        checkRings(here, out);
        if (states != null && time - stateAt >= STATE_EVERY_MS) {
            stateAt = time;
            checkState(lat, lng, out);
        }
        out.addAll(due(time));
        return out;
    }

    private void checkAhead(double[] here, List<Alert> out) {
        double cosLat = Math.max(0.2, Math.cos(Math.toRadians(here[0])));
        for (Ahead p : ahead) {
            double[] pt = { p.lat, p.lng };
            if (alerted.containsKey(p.id)) {
                // ready to warn again once you're well past it
                if (Math.abs(p.lat - here[0]) * 111320 > p.rearm || metres(here, pt) > p.rearm) alerted.remove(p.id);
                continue;
            }
            if (Math.abs(p.lat - here[0]) * 111320 > p.reach || Math.abs(p.lng - here[1]) * 111320 * cosLat > p.reach) continue;
            double d = metres(here, pt);
            if (d > p.reach) continue;
            if (d > 60) {
                if (Double.isNaN(heading)) continue;
                double diff = angleDiff(heading, bearingTo(here, pt));
                if (diff > p.cone) continue;
                if (d * Math.sin(Math.toRadians(diff)) > p.xt) continue;
            }
            alerted.put(p.id, pt);
            fired.add(p.id);
            out.add(new Alert(p.id, p.title, p.text, p.say, p.voice));
        }
    }

    private void checkRings(double[] here, List<Alert> out) {
        for (Ring g : rings) {
            double d = metres(here, new double[] { g.lat, g.lng });
            boolean in = d <= g.r, out1 = d > g.r * 1.25;
            if (g.inside == null) {
                if (in || out1) g.inside = in; // first good fix: just note where you are
                continue;
            }
            boolean change = g.inside ? out1 : in;
            if (!change) {
                g.votes = 0;
                continue;
            }
            if (++g.votes < 2) continue; // two fixes in a row, so GPS wobble at the edge doesn't count
            g.votes = 0;
            g.inside = !g.inside;
            String id = g.id + (g.inside ? ":in" : ":out");
            fired.add(id);
            out.add(g.inside
                ? new Alert(id, "Arrived at " + g.name, "The arrival time is logged.", "Arrived at " + g.name, true)
                : new Alert(id, "Left " + g.name, "The time you left is logged.", "Left " + g.name, true));
        }
    }

    private void checkState(double lat, double lng, List<Alert> out) {
        State s = stateAt(lat, lng);
        String code = s == null ? null : s.code;
        if (!stateKnown) {
            stateKnown = true;
            curState = code;
            return;
        }
        if (eq(code, curState)) {
            pendState = null;
            pendN = 0;
            return;
        }
        if (eq(code, pendState)) pendN++;
        else {
            pendState = code;
            pendN = 1;
        }
        if (pendN < 2) return;
        String was = curState;
        curState = code;
        pendState = null;
        pendN = 0;
        if (was != null && s != null) {
            String id = "state:" + s.code;
            fired.add(id);
            out.add(new Alert(id, "Entering " + s.name, "Truck rules can change here: weight and length limits, speed limits, tolls and permits.", "Welcome to " + s.name, false));
        }
    }

    State stateAt(double lat, double lng) {
        if (states == null) return null;
        for (State s : states) {
            if (lng < s.bb[0] || lng > s.bb[2] || lat < s.bb[1] || lat > s.bb[3]) continue;
            for (List<double[]> poly : s.polys) {
                if (!inRing(lng, lat, poly.get(0))) continue;
                boolean hole = false;
                for (int h = 1; h < poly.size() && !hole; h++) hole = inRing(lng, lat, poly.get(h));
                if (!hole) return s;
            }
        }
        return null;
    }

    /** Timed warnings that are due by `now`. */
    synchronized List<Alert> due(long now) {
        List<Alert> out = new ArrayList<>();
        for (Timed m : timed) {
            if (fired.contains(m.id) || m.at > now) continue;
            fired.add(m.id);
            if (now - m.at > LATE_MS) continue;
            out.add(new Alert(m.id, m.title, m.text, m.say, m.voice));
        }
        return out;
    }

    /** When the next timed warning is due, or 0 for none. */
    synchronized long nextDue() {
        long best = 0;
        for (Timed m : timed) if (!fired.contains(m.id) && (best == 0 || m.at < best)) best = m.at;
        return best;
    }

    // ---------- geometry ----------
    static double metres(double[] a, double[] b) {
        double r = Math.PI / 180;
        double x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r);
        double y = (b[0] - a[0]) * r;
        return Math.sqrt(x * x + y * y) * 6371000;
    }

    static double bearingTo(double[] a, double[] b) {
        double r = Math.PI / 180, f1 = a[0] * r, f2 = b[0] * r, dl = (b[1] - a[1]) * r;
        double y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
        return (Math.toDegrees(Math.atan2(y, x)) + 360) % 360;
    }

    static double angleDiff(double a, double b) {
        double d = Math.abs(((a - b) % 360 + 540) % 360 - 180);
        return d;
    }

    static boolean inRing(double x, double y, double[] r) {
        boolean in = false;
        int n = r.length / 2;
        for (int i = 0, j = n - 1; i < n; j = i++) {
            double xi = r[2 * i], yi = r[2 * i + 1], xj = r[2 * j], yj = r[2 * j + 1];
            if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) in = !in;
        }
        return in;
    }

    private static boolean eq(String a, String b) {
        return a == null ? b == null : a.equals(b);
    }

    /** The map's us-states.json: [{n: name, a: code, p: [[[lng,lat,...], hole...], ...]}]. */
    static List<State> parseStates(String json) throws Exception {
        JSONArray arr = new JSONArray(json);
        List<State> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.getJSONObject(i);
            JSONArray ps = o.getJSONArray("p");
            List<List<double[]>> polys = new ArrayList<>();
            for (int k = 0; k < ps.length(); k++) {
                JSONArray rs = ps.getJSONArray(k);
                List<double[]> poly = new ArrayList<>();
                for (int m = 0; m < rs.length(); m++) {
                    JSONArray ring = rs.getJSONArray(m);
                    double[] v = new double[ring.length()];
                    for (int q = 0; q < v.length; q++) v[q] = ring.getDouble(q);
                    poly.add(v);
                }
                if (!poly.isEmpty()) polys.add(poly);
            }
            if (!polys.isEmpty()) out.add(new State(o.optString("n"), o.optString("a"), polys));
        }
        return out;
    }
}
