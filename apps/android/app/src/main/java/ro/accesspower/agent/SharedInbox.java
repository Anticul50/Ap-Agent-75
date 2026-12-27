package ro.accesspower.agent;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** Ce ajunge la Aura din afară: ecranul prins cu „Întreabă Aura” sau ce i-ai trimis cu „Distribuie”. Interfața îl ia o singură dată. */
final class SharedInbox {
    private static final int MAX = 15 * 1024 * 1024;
    private static String waiting = "";

    private SharedInbox() {}

    static synchronized String take() {
        String out = waiting;
        waiting = "";
        return out;
    }

    private static void put(JSONObject o) {
        synchronized (SharedInbox.class) {
            waiting = o.toString();
        }
        try { ApEvents.emit(new JSONObject().put("type", "shared")); } catch (Exception ignored) {}
    }

    static void screen(Bitmap b) {
        try {
            put(new JSONObject().put("kind", "image").put("source", "screen").put("mime", "image/jpeg").put("data", jpeg(b)));
        } catch (Exception ignored) {}
    }

    private static String jpeg(Bitmap b) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 88, o);
        return Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
    }

    static boolean isShare(Intent i) {
        return i != null && Intent.ACTION_SEND.equals(i.getAction());
    }

    /** Citește ce s-a distribuit, în afara firului ecranului. */
    static void receive(Context ctx, Intent i) {
        final String type = i.getType() == null ? "" : i.getType();
        final CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        final Uri uri = i.getParcelableExtra(Intent.EXTRA_STREAM);
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                JSONObject o = new JSONObject().put("source", "share").put("text", text == null ? "" : text.toString());
                if (uri == null) o.put("kind", "text");
                else if (type.startsWith("image/")) {
                    // Doar fișiere date de alte aplicații, nu căi din telefonul nostru.
                    if (!"content".equals(uri.getScheme())) return;
                    Bitmap b = ImageDecoder.decodeBitmap(ImageDecoder.createSource(app.getContentResolver(), uri), (d, info, s) -> {
                        d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                        int big = Math.max(info.getSize().getWidth(), info.getSize().getHeight());
                        if (big > 2400) d.setTargetSize(Math.max(1, info.getSize().getWidth() * 2400 / big), Math.max(1, info.getSize().getHeight() * 2400 / big));
                    });
                    o.put("kind", "image").put("mime", "image/jpeg").put("data", jpeg(b));
                } else {
                    if (!"content".equals(uri.getScheme())) return;
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    try (InputStream in = app.getContentResolver().openInputStream(uri)) {
                        byte[] buf = new byte[65536];
                        for (int n; (n = in.read(buf)) > 0; ) {
                            out.write(buf, 0, n);
                            if (out.size() > MAX) throw new Exception("prea mare");
                        }
                    }
                    o.put("kind", "file").put("mime", type).put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                }
                put(o);
            } catch (Exception | OutOfMemoryError e) {
                ApEvents.error("Nu am putut citi ce mi-ai trimis" + ("prea mare".equals(e.getMessage()) ? ": fișierul are peste 15 MB." : "."));
            }
        }).start();
    }
}
