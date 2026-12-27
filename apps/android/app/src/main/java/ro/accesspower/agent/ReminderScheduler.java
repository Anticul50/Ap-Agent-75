package ro.accesspower.agent;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashSet;
import java.util.Set;

/**
 * Memento-urile AP Agent sună și cu aplicația închisă: interfața trimite lista aici (APNative.scheduleReminders),
 * iar telefonul le programează în AlarmManager. Lista se păstrează și după repornirea telefonului (BootReceiver).
 */
final class ReminderScheduler {
    static final String CHANNEL = "ap_reminders";
    private static final String PREFS = "ap_reminders";
    private static final String KEY_LIST = "list";
    private static final String KEY_CODES = "codes";

    private ReminderScheduler() {}

    /** Salvează lista primită de la interfață și reprogramează totul. */
    static void saveAndSchedule(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_LIST, json == null ? "[]" : json).apply();
        scheduleAll(ctx);
    }

    static void scheduleAll(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        // Anulăm alarmele vechi.
        for (String code : sp.getStringSet(KEY_CODES, new HashSet<>())) {
            try { am.cancel(pending(ctx, Integer.parseInt(code), null)); } catch (Exception ignored) {}
        }
        Set<String> codes = new HashSet<>();
        try {
            JSONArray arr = new JSONArray(sp.getString(KEY_LIST, "[]"));
            for (int i = 0; i < arr.length() && i < 200; i++) {
                JSONObject r = arr.getJSONObject(i);
                if (!r.optBoolean("active", true) || r.optBoolean("fired", false) && "once".equals(r.optString("repeat", "once"))) continue;
                long at = nextTrigger(r.optString("remindAt", ""), r.optString("repeat", "once"), System.currentTimeMillis());
                if (at <= 0) continue;
                int code = r.optString("id", String.valueOf(i)).hashCode();
                Intent intent = new Intent(ctx, ReminderReceiver.class)
                        .putExtra("id", r.optString("id"))
                        .putExtra("title", r.optString("title", "Memento"))
                        .putExtra("remindAt", r.optString("remindAt"))
                        .putExtra("repeat", r.optString("repeat", "once"));
                setAlarm(am, at, pending(ctx, code, intent));
                codes.add(String.valueOf(code));
            }
        } catch (Exception ignored) {}
        sp.edit().putStringSet(KEY_CODES, codes).apply();
    }

    /** Programează următoarea apariție a unui memento care se repetă (după ce a sunat). */
    static void scheduleNext(Context ctx, Intent fired) {
        String repeat = fired.getStringExtra("repeat");
        if (repeat == null || "once".equals(repeat)) return;
        long at = nextTrigger(fired.getStringExtra("remindAt"), repeat, System.currentTimeMillis() + 60_000);
        if (at <= 0) return;
        int code = String.valueOf(fired.getStringExtra("id")).hashCode();
        setAlarm(ctx.getSystemService(AlarmManager.class), at, pending(ctx, code, new Intent(fired).setClass(ctx, ReminderReceiver.class)));
    }

    /** „Amână”: mai sună o dată peste câteva minute, chiar cu aplicația închisă. Repetarea obișnuită rămâne. */
    static void snooze(Context ctx, Intent reminder, int minutes) {
        Intent i = new Intent(ctx, ReminderReceiver.class).putExtra("id", reminder.getStringExtra("id")).putExtra("title", reminder.getStringExtra("title")).putExtra("repeat", "once");
        setAlarm(ctx.getSystemService(AlarmManager.class), System.currentTimeMillis() + minutes * 60_000L, pending(ctx, ("amanat:" + reminder.getStringExtra("id")).hashCode(), i));
    }

    private static PendingIntent pending(Context ctx, int code, Intent intent) {
        Intent i = intent != null ? intent : new Intent(ctx, ReminderReceiver.class);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void setAlarm(AlarmManager am, long at, PendingIntent pi) {
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); // fără permisiunea de alarme exacte: poate întârzia câteva minute
    }

    /** remindAt = „YYYY-MM-DDTHH:mm” (ora locală). Întoarce momentul următor, sau 0 dacă a trecut (o singură dată). */
    static long nextTrigger(String remindAt, String repeat, long nowMs) {
        try {
            LocalDateTime base = LocalDateTime.parse(remindAt.length() == 16 ? remindAt + ":00" : remindAt);
            ZoneId zone = ZoneId.systemDefault();
            ZonedDateTime now = ZonedDateTime.ofInstant(java.time.Instant.ofEpochMilli(nowMs), zone);
            ZonedDateTime t = base.atZone(zone);
            if ("once".equals(repeat)) return t.toInstant().toEpochMilli() > nowMs ? t.toInstant().toEpochMilli() : 0;
            ZonedDateTime cand = now.withHour(t.getHour()).withMinute(t.getMinute()).withSecond(0).withNano(0);
            if (cand.isBefore(t)) cand = t; // nu înainte de prima dată aleasă
            for (int i = 0; i < 8; i++) {
                boolean weekday = cand.getDayOfWeek() != DayOfWeek.SATURDAY && cand.getDayOfWeek() != DayOfWeek.SUNDAY;
                if (cand.toInstant().toEpochMilli() > nowMs && ("daily".equals(repeat) || weekday)) {
                    return cand.toInstant().toEpochMilli();
                }
                cand = cand.plusDays(1);
            }
        } catch (Exception ignored) {}
        return 0;
    }

    static void ensureChannel(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Memento-uri", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Memento-urile tale din AP Agent.");
            nm.createNotificationChannel(ch);
        }
    }
}
