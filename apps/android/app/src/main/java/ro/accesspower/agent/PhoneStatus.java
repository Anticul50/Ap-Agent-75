package ro.accesspower.agent;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import android.os.SystemClock;
import android.provider.MediaStore;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Cum stă telefonul: spațiu, memorie, baterie, căldură și fișierele mari care se pot șterge. Ștergerea o confirmă fereastra Android. */
final class PhoneStatus {
    private PhoneStatus() {}

    static String read(Context ctx) {
        try {
            StatFs s = new StatFs(Environment.getDataDirectory().getPath());
            ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
            ctx.getSystemService(ActivityManager.class).getMemoryInfo(m);
            Intent b = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            JSONObject o = new JSONObject().put("total", s.getTotalBytes()).put("free", s.getAvailableBytes()).put("ram", m.totalMem).put("ramFree", m.availMem)
                    .put("thermal", ctx.getSystemService(PowerManager.class).getCurrentThermalStatus()).put("android", Build.VERSION.RELEASE).put("model", Build.MODEL)
                    .put("upHours", SystemClock.elapsedRealtime() / 3600_000);
            if (b != null) o.put("battery", Math.round(100f * b.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) / Math.max(1, b.getIntExtra(BatteryManager.EXTRA_SCALE, 100))))
                    .put("temp", b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0).put("charging", b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0)
                    .put("health", b.getIntExtra(BatteryManager.EXTRA_HEALTH, 0));
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    /** Cele mai mari poze, videouri și sunete: [{ id, kind, name, size, at }]. */
    static String big(Context ctx) {
        JSONArray out = new JSONArray();
        List<JSONObject> all = new ArrayList<>();
        Uri[] where = {MediaStore.Video.Media.EXTERNAL_CONTENT_URI, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, MediaStore.Audio.Media.EXTERNAL_CONTENT_URI};
        String[] kinds = {"video", "poză", "sunet"};
        for (int k = 0; k < where.length; k++) {
            try (Cursor c = ctx.getContentResolver().query(where[k], new String[]{"_id", "_display_name", "_size", "date_added"}, null, null, "_size DESC")) {
                for (int n = 0; c != null && n < 25 && c.moveToNext(); n++)
                    all.add(new JSONObject().put("uri", ContentUris.withAppendedId(where[k], c.getLong(0)).toString()).put("kind", kinds[k]).put("name", String.valueOf(c.getString(1))).put("size", c.getLong(2)).put("at", c.getLong(3) * 1000));
            } catch (Exception ignored) {} // fără permisiune pentru acest fel de fișiere
        }
        all.sort((a, b) -> Long.compare(b.optLong("size"), a.optLong("size")));
        for (int i = 0; i < Math.min(25, all.size()); i++) out.put(all.get(i));
        return out.toString();
    }

    /** Cere ștergerea prin fereastra telefonului. "" = fereastra s-a deschis. */
    static String delete(Activity a, String json, int request) {
        if (Build.VERSION.SDK_INT < 30) return "Pe acest Android șterge-le din Galerie.";
        try {
            List<Uri> uris = new ArrayList<>();
            JSONArray l = new JSONArray(json);
            for (int i = 0; i < l.length() && i < 50; i++) {
                Uri u = Uri.parse(l.getString(i));
                if ("content".equals(u.getScheme()) && MediaStore.AUTHORITY.equals(u.getAuthority())) uris.add(u);
            }
            if (uris.isEmpty()) return "Alege întâi ce ștergem.";
            a.startIntentSenderForResult(MediaStore.createDeleteRequest(a.getContentResolver(), uris).getIntentSender(), request, null, 0, 0, 0);
            return "";
        } catch (Exception e) {
            return "Telefonul nu a deschis fereastra de ștergere.";
        }
    }
}
