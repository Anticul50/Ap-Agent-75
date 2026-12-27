package ro.accesspower.agent;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Răspunsuri direct din notificări, și de pe ecranul blocat: „Da”, „Nu”, „Gata”, „Amână” sau un text scris ori dictat.
 * Ce alegi se pune întâi la păstrare, apoi se trimite interfeței; dacă aplicația e închisă, se face când o deschizi.
 */
public class LockReplies extends BroadcastReceiver {
    private static final String CHANNEL = "ap_answers";
    private static final String PREFS = "ap_lock_replies";
    private static final String KEY = "queue";
    private static final String TYPED = "text";
    private static final int NOTE_ID = 78;

    // ───────── Notificările Aurei ─────────

    /** kind: confirm (o acțiune așteaptă „da”) sau answer (Aura a răspuns cât ecranul era stins). */
    static void show(Context ctx, String kind, String id, String title, String text) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Răspunsurile Aurei", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Când Aura îți răspunde sau așteaptă „da” și aplicația nu e pe ecran.");
        nm.createNotificationChannel(ch);
        Notification hidden = base(ctx, "Aura", "confirm".equals(kind) ? "Așteaptă un „da” de la tine" : "Ți-a răspuns").build();
        Notification.Builder b = base(ctx, title, text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setVisibility(Notification.VISIBILITY_PRIVATE) // conținutul se vede blocat doar dacă așa e setat telefonul
                .setPublicVersion(hidden);
        if ("confirm".equals(kind)) {
            // Trimite, cumpără sau șterge ceva: „Da” cere amprenta ori codul telefonului, ca să nu apese altcineva.
            b.addAction(lockSafe(new Notification.Action.Builder(icon(ctx), "Da", tap(ctx, "yes", id, NOTE_ID, null)), true).build());
            b.addAction(new Notification.Action.Builder(icon(ctx), "Nu", tap(ctx, "no", id, NOTE_ID, null)).build());
        }
        b.addAction(typed(ctx, "confirm".equals(kind) ? "Altceva" : "Răspunde", "say", id, NOTE_ID, "Spune-i Aurei…"));
        nm.notify(NOTE_ID, b.build());
    }

    static void clear(Context ctx) {
        ctx.getSystemService(NotificationManager.class).cancel(NOTE_ID);
    }

    private static Notification.Builder base(Context ctx, String title, String text) {
        PendingIntent open = PendingIntent.getActivity(ctx, 6, new Intent(ctx, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(ctx, CHANNEL).setSmallIcon(R.drawable.ic_agent).setContentTitle(title).setContentText(text).setContentIntent(open).setAutoCancel(true);
    }

    /** Butoanele de pe memento: „Gata” și „Amână 10 minute”. */
    static void addReminderActions(Context ctx, Notification.Builder b, Intent reminder, int noteId) {
        String id = String.valueOf(reminder.getStringExtra("id"));
        b.addAction(new Notification.Action.Builder(icon(ctx), "Gata", tap(ctx, "done", id, noteId, reminder)).build());
        b.addAction(new Notification.Action.Builder(icon(ctx), "Amână 10 minute", tap(ctx, "snooze", id, noteId, reminder)).build());
    }

    private static Icon icon(Context ctx) { return Icon.createWithResource(ctx, R.drawable.ic_agent); }

    private static Notification.Action.Builder lockSafe(Notification.Action.Builder a, boolean secure) {
        return Build.VERSION.SDK_INT >= 31 ? a.setAuthenticationRequired(secure) : a;
    }

    private static Notification.Action typed(Context ctx, String label, String op, String id, int noteId, String hint) {
        Intent i = intent(ctx, op, id, noteId, null);
        // Android completează textul scris în intenție, de aceea trebuie să fie modificabilă; e adresată doar nouă.
        PendingIntent p = PendingIntent.getBroadcast(ctx, (op + id).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
        return lockSafe(new Notification.Action.Builder(icon(ctx), label, p), false).addRemoteInput(new RemoteInput.Builder(TYPED).setLabel(hint).build()).build();
    }

    private static PendingIntent tap(Context ctx, String op, String id, int noteId, Intent extra) {
        return PendingIntent.getBroadcast(ctx, (op + id).hashCode(), intent(ctx, op, id, noteId, extra), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Intent intent(Context ctx, String op, String id, int noteId, Intent extra) {
        Intent i = new Intent(ctx, LockReplies.class);
        if (extra != null && extra.getExtras() != null) i.putExtras(extra.getExtras());
        return i.putExtra("op", op).putExtra("id", id).putExtra("note", noteId);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String op = String.valueOf(intent.getStringExtra("op"));
        String id = String.valueOf(intent.getStringExtra("id"));
        int note = intent.getIntExtra("note", NOTE_ID);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        Bundle typed = RemoteInput.getResultsFromIntent(intent);
        String text = typed == null || typed.getCharSequence(TYPED) == null ? "" : typed.getCharSequence(TYPED).toString().trim();
        if ("snooze".equals(op)) {
            ReminderScheduler.snooze(ctx, intent, 10);
            nm.cancel(note);
            return;
        }
        if ("say".equals(op) && text.isEmpty()) return;
        try {
            put(ctx, new JSONObject().put("op", op).put("id", id).put("text", text).put("at", System.currentTimeMillis()));
        } catch (Exception ignored) {}
        boolean open = ApEvents.alive();
        if ("done".equals(op) || "no".equals(op)) nm.cancel(note);
        else nm.notify(note, base(ctx, "Aura", open ? ("yes".equals(op) ? "Bine, fac acum." : "Mă gândesc…") : "Am notat. Mă ocup când deschizi aplicația.").setOnlyAlertOnce(true).build());
        if (open) try { ApEvents.emit(new JSONObject().put("type", "lock_reply")); } catch (Exception ignored) {}
    }

    private static synchronized void put(Context ctx, JSONObject o) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray q = new JSONArray(p.getString(KEY, "[]"));
        q.put(o);
        while (q.length() > 30) q.remove(0);
        p.edit().putString(KEY, q.toString()).commit();
    }

    /** Ce ai ales în notificări și interfața nu a preluat încă. Se ia o singură dată. */
    static synchronized String take(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String q = p.getString(KEY, "[]");
        if (!"[]".equals(q)) p.edit().remove(KEY).commit();
        return q;
    }

    // ───────── Răspuns la mesajele altora (WhatsApp, SMS…), prin căsuța „Răspunde” a notificării lor ─────────

    private static final Map<String, Notification.Action> OPEN = new LinkedHashMap<>();

    /** Ține minte cum se răspunde la notificarea asta. Întoarce false dacă aplicația ei nu permite răspunsul direct. */
    static boolean remember(StatusBarNotification sbn) {
        Notification.Action[] all = sbn.getNotification().actions;
        if (all == null) return false;
        for (Notification.Action a : all) {
            if (a == null || a.actionIntent == null || a.getRemoteInputs() == null) continue;
            for (RemoteInput r : a.getRemoteInputs()) {
                if (!r.getAllowFreeFormInput()) continue;
                synchronized (OPEN) {
                    OPEN.remove(sbn.getKey());
                    OPEN.put(sbn.getKey(), a);
                    while (OPEN.size() > 80) OPEN.remove(OPEN.keySet().iterator().next());
                }
                return true;
            }
        }
        return false;
    }

    /** "" = a plecat; altfel, motivul. */
    static String answer(Context ctx, String key, String text) {
        Notification.Action a;
        synchronized (OPEN) { a = OPEN.get(key); }
        if (a == null) return "Mesajul e prea vechi ca să răspund din notificare. Deschide conversația.";
        try {
            Intent fill = new Intent();
            Bundle b = new Bundle();
            for (RemoteInput r : a.getRemoteInputs()) if (r.getAllowFreeFormInput()) b.putCharSequence(r.getResultKey(), text);
            RemoteInput.addResultsToIntent(a.getRemoteInputs(), fill, b);
            a.actionIntent.send(ctx, 0, fill);
            return "";
        } catch (PendingIntent.CanceledException e) {
            synchronized (OPEN) { OPEN.remove(key); }
            return "Conversația nu mai primește răspuns din notificare. Deschide-o în aplicația ei.";
        }
    }
}
