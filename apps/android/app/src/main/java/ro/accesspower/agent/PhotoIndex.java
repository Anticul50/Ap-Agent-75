package ro.accesspower.agent;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.label.ImageLabel;
import com.google.mlkit.vision.label.ImageLabeler;
import com.google.mlkit.vision.label.ImageLabeling;
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Ce e în pozele de pe telefon: obiecte și text, recunoscute PE TELEFON (ML Kit). Pozele și notițele despre ele nu pleacă nicăieri.
 * Se lucrează câte puțin, de la cele noi spre cele vechi, și se continuă de unde a rămas.
 */
final class PhotoIndex extends SQLiteOpenHelper {
    private static final int MAX = 4000;
    private static PhotoIndex one;
    private static volatile boolean running;
    static volatile boolean stop;

    private PhotoIndex(Context c) { super(c.getApplicationContext(), "poze.db", null, 1); }
    static synchronized PhotoIndex get(Context c) { return one == null ? one = new PhotoIndex(c) : one; }

    @Override public void onCreate(SQLiteDatabase db) { db.execSQL("CREATE TABLE photos(id INTEGER PRIMARY KEY, at INTEGER, folder TEXT, words TEXT, text TEXT)"); }
    @Override public void onUpgrade(SQLiteDatabase db, int a, int b) {}

    static String fold(String s) {
        return Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
    }
    static Uri uri(long id) { return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id); }

    private static List<long[]> all(ContentResolver cr) {
        List<long[]> out = new ArrayList<>();
        String[] cols = {MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_TAKEN, MediaStore.Images.Media.DATE_ADDED};
        try (Cursor c = cr.query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cols, null, null, MediaStore.Images.Media.DATE_ADDED + " DESC")) {
            while (c != null && c.moveToNext() && out.size() < MAX) out.add(new long[]{c.getLong(0), c.getLong(1) > 0 ? c.getLong(1) : c.getLong(2) * 1000});
        }
        return out;
    }

    private Set<Long> known() {
        Set<Long> s = new HashSet<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT id FROM photos", null)) { while (c.moveToNext()) s.add(c.getLong(0)); }
        return s;
    }

    String status(Context ctx) {
        try { return new JSONObject().put("done", known().size()).put("total", all(ctx.getContentResolver()).size()).put("running", running).toString(); } catch (Exception e) { return "{}"; }
    }
    static void pause() { stop = true; }
    void forget() { stop = true; getWritableDatabase().delete("photos", null, null); }

    void start(Context ctx) {
        synchronized (PhotoIndex.class) { stop = false; if (running) return; running = true; }
        final Context app = ctx.getApplicationContext();
        Thread t = new Thread(() -> { try { work(app, Integer.MAX_VALUE); } finally { running = false; progress(app); } }, "poze");
        t.setPriority(Thread.MIN_PRIORITY);
        t.start();
    }

    private void progress(Context c) { try { ApEvents.emit(new JSONObject().put("type", "photos").put("status", new JSONObject(status(c)))); } catch (Exception ignored) {} }

    /** Întoarce câte poze noi a citit. */
    int work(Context ctx, int limit) {
        ContentResolver cr = ctx.getContentResolver();
        Set<Long> have = known();
        List<long[]> list = all(cr);
        Set<Long> live = new HashSet<>();
        for (long[] p : list) live.add(p[0]);
        for (Long id : have) if (!live.contains(id)) getWritableDatabase().delete("photos", "id=" + id, null); // pozele șterse dispar și de aici
        int n = 0;
        try (ImageLabeler labeler = ImageLabeling.getClient(new ImageLabelerOptions.Builder().setConfidenceThreshold(0.6f).build());
             TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)) {
            for (long[] p : list) {
                if (stop || n >= limit) break;
                if (have.contains(p[0])) continue;
                StringBuilder words = new StringBuilder(" ");
                String text = "";
                try {
                    Bitmap b = cr.loadThumbnail(uri(p[0]), new Size(1280, 1280), null).copy(Bitmap.Config.ARGB_8888, false);
                    InputImage img = InputImage.fromBitmap(b, 0);
                    for (ImageLabel l : Tasks.await(labeler.process(img))) words.append(fold(l.getText())).append(' ');
                    text = fold(Tasks.await(reader.process(img)).getText());
                    b.recycle();
                } catch (Exception | OutOfMemoryError ignored) {} // poză stricată: o trecem ca văzută, fără cuvinte
                ContentValues v = new ContentValues();
                v.put("id", p[0]);
                v.put("at", p[1]);
                v.put("folder", " " + fold(folder(cr, p[0])) + " ");
                v.put("words", words.toString());
                v.put("text", " " + (text.length() > 3000 ? text.substring(0, 3000) : text) + " ");
                getWritableDatabase().insertWithOnConflict("photos", null, v, SQLiteDatabase.CONFLICT_REPLACE);
                if (++n % 10 == 0) progress(ctx);
            }
        }
        return n;
    }

    private static String folder(ContentResolver cr, long id) {
        try (Cursor c = cr.query(uri(id), new String[]{MediaStore.Images.Media.BUCKET_DISPLAY_NAME}, null, null, null)) { return c != null && c.moveToFirst() ? c.getString(0) : ""; } catch (Exception e) { return ""; }
    }

    /** q = { groups: [[cuvânt sau variante]], from, to }. Contează întâi câte cuvinte cerute se găsesc, apoi data. */
    String search(Context ctx, String q) {
        JSONArray out = new JSONArray();
        try {
            JSONObject o = new JSONObject(q);
            JSONArray groups = o.optJSONArray("groups");
            int need = groups == null ? 0 : groups.length();
            long from = o.optLong("from", 0), to = o.optLong("to", Long.MAX_VALUE);
            List<long[]> hits = new ArrayList<>();
            try (Cursor c = getReadableDatabase().rawQuery("SELECT id, at, folder, words, text FROM photos WHERE at >= ? AND at < ? ORDER BY at DESC", new String[]{String.valueOf(from), String.valueOf(to)})) {
                while (c.moveToNext()) {
                    String hay = c.getString(2) + c.getString(3) + c.getString(4);
                    int score = 0;
                    for (int g = 0; g < need; g++) {
                        JSONArray any = groups.getJSONArray(g);
                        for (int k = 0; k < any.length(); k++) if (hay.contains(" " + any.getString(k))) { score++; break; }
                    }
                    if (need == 0 || score * 2 > need || (need == 2 && score == 2) || (need == 1 && score == 1)) hits.add(new long[]{c.getLong(0), c.getLong(1), score});
                }
            }
            hits.sort((a, b) -> a[2] != b[2] ? Long.compare(b[2], a[2]) : Long.compare(b[1], a[1]));
            for (long[] h : hits) {
                if (out.length() >= 24) break;
                String thumb = image(ctx, h[0], 240, 70);
                if (!thumb.isEmpty()) out.put(new JSONObject().put("id", String.valueOf(h[0])).put("at", h[1]).put("full", h[2] == need).put("thumb", thumb));
            }
        } catch (Exception ignored) {}
        return out.toString();
    }

    static String image(Context ctx, long id, int side, int quality) {
        try {
            Bitmap b = ctx.getContentResolver().loadThumbnail(uri(id), new Size(side, side), null);
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.JPEG, quality, o);
            return Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
        } catch (Exception | OutOfMemoryError e) {
            return "";
        }
    }
}
