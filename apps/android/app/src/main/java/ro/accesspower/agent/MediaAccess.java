package ro.accesspower.agent;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.ArrayList;
import java.util.List;

/** Voia de a vedea pozele („photos”) sau pozele, videourile și sunetele („files”), după versiunea de Android. */
final class MediaAccess {
    private MediaAccess() {}

    static String[] needed(String kind) {
        List<String> l = new ArrayList<>();
        if (Build.VERSION.SDK_INT < 33) l.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        else {
            l.add(Manifest.permission.READ_MEDIA_IMAGES);
            if ("files".equals(kind)) { l.add(Manifest.permission.READ_MEDIA_VIDEO); l.add(Manifest.permission.READ_MEDIA_AUDIO); }
            if (Build.VERSION.SDK_INT >= 34) l.add(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED);
        }
        return l.toArray(new String[0]);
    }

    /** Destul ca să lucrăm: pozele toate, sau măcar cele alese de utilizator (Android 14+); la fișiere, videourile. */
    static boolean has(Context c, String kind) {
        if (Build.VERSION.SDK_INT < 33) return ok(c, Manifest.permission.READ_EXTERNAL_STORAGE);
        if ("files".equals(kind)) return ok(c, Manifest.permission.READ_MEDIA_VIDEO) || ok(c, Manifest.permission.READ_MEDIA_AUDIO);
        return ok(c, Manifest.permission.READ_MEDIA_IMAGES) || (Build.VERSION.SDK_INT >= 34 && ok(c, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED));
    }

    private static boolean ok(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
}
