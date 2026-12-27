package ro.accesspower.agent;

import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;

/** Pe un Android adevărat: Aura apasă și scrie în Setări, găsește o poză după ce e în ea și citește starea telefonului. Nu intră în aplicație. */
final class ProbaMaini {
    private static final String TAG = "ProbaMaini";
    private static String failed = "";
    private static int dogs;
    private static volatile int asked;

    static Bundle run(Context c) {
        Bundle out = new Bundle();
        try {
            // Starea telefonului
            JSONObject s = new JSONObject(PhoneStatus.read(c));
            check(s.getLong("total") > s.getLong("free") && s.getLong("free") > 0 && s.has("battery") && s.has("temp"), "starea: " + s);

            // O poză cu text: se găsește după ce scrie în ea
            Bitmap b = Bitmap.createBitmap(1000, 700, Bitmap.Config.ARGB_8888);
            Canvas k = new Canvas(b);
            k.drawColor(Color.WHITE);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setTextSize(90);
            k.drawText("BON FISCAL", 120, 200, p);
            k.drawText("FARMACIA TEI", 120, 360, p);
            k.drawText("TOTAL 45 LEI", 120, 520, p);
            ContentValues v = new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME, "proba-bon.png");
            v.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
            Uri u = c.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
            try (OutputStream o = c.getContentResolver().openOutputStream(u)) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
            PhotoIndex ix = PhotoIndex.get(c);
            ix.forget();
            PhotoIndex.stop = false;
            Log.i(TAG, "poze citite: " + ix.work(c, 50) + " " + ix.status(c));
            JSONArray bon = new JSONArray(ix.search(c, "{\"groups\":[[\"farmacia\",\"farmac\"],[\"bon\",\"receipt\"]]}"));
            check(bon.length() == 1 && bon.getJSONObject(0).getBoolean("full") && bon.getJSONObject(0).getString("thumb").length() > 500, "bonul: " + bon.length());
            check(new JSONArray(ix.search(c, "{\"groups\":[[\"elefant\"]]}")).length() == 0, "nimic pentru ce nu există");
            JSONArray dog = new JSONArray(ix.search(c, "{\"groups\":[[\"caine\",\"dog\"]]}"));
            Log.i(TAG, "poze cu câine: " + dog.length());

            dogs = dog.length();
        } catch (Throwable e) {
            Log.e(TAG, "a picat", e);
            failed += " | " + e;
        }
        try {
            // Mâinile
            for (int i = 0; HandsService.me == null && i < 90; i++) SystemClock.sleep(1000);
            HandsService h = HandsService.me;
            check(h != null, "serviciul de accesibilitate a pornit");
            check("Oprită de tine.".equals(h.act("{\"do\":\"home\"}")), "fără o treabă pornită nu face nimic");
            h.begin("Aura: caută „battery” în Setări");
            check("".equals(h.act("{\"do\":\"open\",\"pkg\":\"com.android.settings\"}")), "deschide Setări");
            SystemClock.sleep(6000);
            JSONObject look = look(h);
            check(look.getString("pkg").contains("settings"), "vede aplicația Setări: " + look.optString("pkg") + " " + look.optString("error"));
            check(look.getJSONArray("nodes").length() > 4, "vede elementele");
            JSONObject search = find(look, "(?i).*search.*");
            check(search != null, "vede căutarea");
            check("".equals(h.act("{\"do\":\"tap\",\"i\":" + search.getInt("i") + "}")), "apasă căutarea");
            SystemClock.sleep(5000);
            look = look(h);
            JSONObject field = null;
            for (int i = 0; i < look.getJSONArray("nodes").length(); i++) if (look.getJSONArray("nodes").getJSONObject(i).optBoolean("edit")) field = look.getJSONArray("nodes").getJSONObject(i);
            check(field != null, "vede câmpul de scris");
            String typed = h.act("{\"do\":\"type\",\"i\":" + field.getInt("i") + ",\"text\":\"battery\"}");
            check("".equals(typed), "scrie: " + typed);
            SystemClock.sleep(5000);
            look = look(h);
            check(find(look, "(?i).*battery.*") != null, "textul scris se vede");
            check("Elementul nu mai e pe ecran.".equals(h.act("{\"do\":\"tap\",\"i\":999}")), "element inexistent");
            check("".equals(h.act("{\"do\":\"scroll\",\"dir\":\"down\"}")), "derulează");
            check("".equals(h.act("{\"do\":\"back\"}")), "înapoi");
            h.ask("Setări. Apăs „Șterge tot”. Da?");
            Log.i(TAG, "INTREB");
            SystemClock.sleep(9000);
            for (int i = 0; i < 3; i++) { h.act("{\"do\":\"back\"}"); SystemClock.sleep(1200); } // Setările de la început pentru drumul întreg
            h.end("");
            check("Oprită de tine.".equals(h.act("{\"do\":\"back\"}")), "după sfârșit nu mai face nimic");
            wholeWay(c);
            check(HandsService.offLimits(c, "ro.btrl.mobile") && HandsService.offLimits(c, "com.android.systemui") && !HandsService.offLimits(c, "com.whatsapp"), "unde nu umblă");
        } catch (Throwable e) {
            Log.e(TAG, "a picat", e);
            failed += " | " + e;
        }
        out.putString("rezultat", failed.isEmpty() ? "MAINI-OK caine=" + dogs : "PICAT: " + failed);
        return out;
    }

    /** Drumul întreg, cu interfața adevărată rămasă în fundal: comanda, bucla, apăsatul, scrisul și răspunsul în conversație. Doar modelul e înlocuit. */
    private static void wholeWay(Context c) throws Exception {
        c.startActivity(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        SystemClock.sleep(25000);
        js("(()=>{const o=window.fetch;window.fetch=(u,i)=>{if(!String(u).includes('/api/phone-step'))return o(u,i);const b=JSON.parse(i.body);window.__p=b.past.join(' ; ').slice(-500)+' ## '+b.app+' ## '+b.screen.slice(0,300);const at=r=>{const m=b.screen.match(r);return m?Number(m[1]):-1};"
                + "const f=at(/(\\d+) c\u00e2mp/),t=at(/(\\d+) buton[^\\n]*: Search settings/),d=/wifi/i.test(b.past.join(' '));"
                + "const s=d?{do:'done',say:'Gata din fundal'}:f>=0?{do:'type',i:f,text:'wifi'}:t>=0?{do:'tap',i:t}:{do:'wait'};return Promise.resolve(new Response(JSON.stringify(s),{status:200}))}})()");
        LockReplies.put(c, new JSONObject().put("op", "say").put("id", "proba").put("text", "Intră în Settings și caută battery").put("at", System.currentTimeMillis()));
        ApEvents.emit(new JSONObject().put("type", "lock_reply"));
        String all = "";
        for (int i = 0; i < 40 && !all.contains("Gata din fundal"); i++) {
            SystemClock.sleep(1500);
            // În Setări Aura întreabă la fiecare apăsare: răspundem din bara ei.
            new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {
                HandsService h = HandsService.me;
                if (h != null && h.yes != null && h.yes.isShown()) { asked++; h.yes.performClick(); }
            });
            all = js("localStorage.ap_agent_chat_messages");
        }
        check(asked > 0, "a cerut „da” înainte să apese în Setări: " + asked);
        Log.i(TAG, "pași: " + js("window.__p"));
        check(all.contains("Gata din fundal"), "drumul întreg din fundal: " + (all.length() > 500 ? all.substring(all.length() - 500) : all));
        check(!MainActivity.inForeground, "interfața a rămas în fundal");
    }

    private static String js(String code) throws Exception {
        final String[] out = {""};
        final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
        new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> ApEvents.web().evaluateJavascript(code, r -> { out[0] = String.valueOf(r); done.countDown(); }));
        done.await(10, java.util.concurrent.TimeUnit.SECONDS);
        return out[0];
    }

    private static JSONObject look(HandsService h) throws Exception {
        String s = h.look();
        Log.i(TAG, s.length() > 1500 ? s.substring(0, 1500) : s);
        return new JSONObject(s);
    }

    private static JSONObject find(JSONObject look, String re) throws Exception {
        JSONArray l = look.getJSONArray("nodes");
        for (int i = 0; i < l.length(); i++) if (l.getJSONObject(i).getString("t").matches(re)) return l.getJSONObject(i);
        return null;
    }

    private static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
        Log.i(TAG, "✓ " + (what.length() > 200 ? what.substring(0, 200) : what));
    }
}
