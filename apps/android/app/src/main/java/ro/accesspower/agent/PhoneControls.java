package ro.accesspower.agent;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.KeyEvent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.util.HashSet;
import java.util.Set;

/**
 * Comenzile simple ale telefonului: deschide aplicații, lanternă, volum, muzică, salvează fișiere în Descărcări.
 * Fiecare metodă întoarce "" când a reușit sau motivul, pe înțelesul omului.
 */
final class PhoneControls {
    private PhoneControls() {}

    /** Aplicațiile cu iconiță: [{ name, pkg }]. Numele se potrivesc în interfață, cu diacritice și greșeli de dictare. */
    static String apps(Context ctx) {
        JSONArray out = new JSONArray();
        Set<String> seen = new HashSet<>();
        PackageManager pm = ctx.getPackageManager();
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            String pkg = r.activityInfo.packageName;
            if (pkg.equals(ctx.getPackageName()) || !seen.add(pkg)) continue;
            try {
                out.put(new JSONObject().put("name", String.valueOf(r.loadLabel(pm))).put("pkg", pkg));
            } catch (Exception ignored) {}
        }
        return out.toString();
    }

    static String open(Context ctx, String pkg) {
        Intent i = pkg == null ? null : ctx.getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) return "Aplicația nu mai e pe telefon.";
        try {
            ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return "";
        } catch (Exception e) {
            return "Telefonul nu a deschis aplicația.";
        }
    }

    static String torch(Context ctx, boolean on) {
        try {
            CameraManager cm = ctx.getSystemService(CameraManager.class);
            for (String id : cm.getCameraIdList()) {
                CameraCharacteristics c = cm.getCameraCharacteristics(id);
                Integer facing = c.get(CameraCharacteristics.LENS_FACING);
                if (Boolean.TRUE.equals(c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE)) && facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                    cm.setTorchMode(id, on);
                    return "";
                }
            }
            return "Telefonul nu are lanternă.";
        } catch (Exception e) {
            return "Lanterna e ocupată de altă aplicație, de exemplu de cameră.";
        }
    }

    /** level 0–100, sau -1 mai încet, -2 mai tare. Întoarce volumul nou (0–100) ca text, sau motivul. */
    static String volume(Context ctx, int level) {
        try {
            AudioManager am = ctx.getSystemService(AudioManager.class);
            int stream = AudioManager.STREAM_MUSIC;
            int max = am.getStreamMaxVolume(stream);
            int now = am.getStreamVolume(stream);
            int step = Math.max(1, Math.round(max / 6f));
            int next = level == -1 ? now - step : level == -2 ? now + step : Math.round(max * Math.min(100, Math.max(0, level)) / 100f);
            am.setStreamVolume(stream, Math.max(0, Math.min(max, next)), AudioManager.FLAG_SHOW_UI);
            return String.valueOf(Math.round(am.getStreamVolume(stream) * 100f / max));
        } catch (Exception e) {
            return "Telefonul nu lasă volumul schimbat acum (poate e pe „Nu deranja”).";
        }
    }

    static String media(Context ctx, String op) {
        int key;
        switch (op == null ? "" : op) {
            case "play": key = KeyEvent.KEYCODE_MEDIA_PLAY; break;
            case "pause": key = KeyEvent.KEYCODE_MEDIA_PAUSE; break;
            case "next": key = KeyEvent.KEYCODE_MEDIA_NEXT; break;
            case "previous": key = KeyEvent.KEYCODE_MEDIA_PREVIOUS; break;
            default: return "Comandă de muzică necunoscută.";
        }
        AudioManager am = ctx.getSystemService(AudioManager.class);
        long t = SystemClock.uptimeMillis();
        am.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_DOWN, key, 0));
        am.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_UP, key, 0));
        return "";
    }

    /** Salvează în Descărcări. WebView-ul nu știe să descarce fișierele făcute în pagină. */
    static String save(Context ctx, String name, String mime, String base64) {
        ContentResolver cr = ctx.getContentResolver();
        Uri uri = null;
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim());
            v.put(MediaStore.Downloads.MIME_TYPE, mime);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/AP Agent");
            v.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) return "Telefonul nu a lăsat salvarea în Descărcări.";
            try (OutputStream o = cr.openOutputStream(uri)) {
                o.write(data);
            }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            cr.update(uri, v, null, null);
            return "";
        } catch (Exception | OutOfMemoryError e) {
            if (uri != null) try { cr.delete(uri, null, null); } catch (Exception ignored) {}
            return "Nu am putut salva fișierul pe telefon.";
        }
    }
}
