package ro.accesspower.agent;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Citește notificările primite pe telefon (WhatsApp, SMS, e-mail etc.), după ce utilizatorul permite
 * „Acces la notificări” pentru AP Agent. Păstrează doar ultimele 150, maximum 48 de ore, doar pe telefon.
 * Agentul le folosește ca să-ți spună cine ți-a scris. Răspunde doar cu textul confirmat de tine; nu șterge nimic.
 */
public class ApNotificationListener extends NotificationListenerService {
    private static final String PREFS = "ap_notifications";
    private static final String KEY = "recent";
    private static final int MAX = 150;
    private static final long MAX_AGE_MS = 48L * 3600_000L;

    /** După o repornire, reținem din nou unde se poate răspunde. */
    @Override
    public void onListenerConnected() {
        try {
            for (StatusBarNotification s : getActiveNotifications()) if (!getPackageName().equals(s.getPackageName())) LockReplies.remember(s);
        } catch (Exception ignored) {}
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || getPackageName().equals(sbn.getPackageName())) return;
            Notification n = sbn.getNotification();
            if (n == null) return;
            if ((n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return; // muzică, apeluri în curs, descărcări
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle ex = n.extras;
            if (ex == null) return;
            CharSequence title = ex.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence text = ex.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if (text == null) text = ex.getCharSequence(Notification.EXTRA_TEXT);
            if (title == null && text == null) return;
            String cat = n.category == null ? "" : n.category;
            if (Notification.CATEGORY_PROGRESS.equals(cat) || Notification.CATEGORY_SERVICE.equals(cat) || Notification.CATEGORY_TRANSPORT.equals(cat)) return;

            JSONObject o = new JSONObject()
                .put("key", sbn.getKey())
                .put("pkg", sbn.getPackageName())
                .put("app", appLabel(this, sbn.getPackageName()))
                .put("title", clip(title, 120))
                .put("text", clip(text, 400))
                .put("category", cat)
                .put("reply", LockReplies.remember(sbn))
                .put("at", sbn.getPostTime());
            store(this, o);
            try {
                ApEvents.emit(new JSONObject().put("type", "notification").put("item", o));
            } catch (Exception ignored) {}
        } catch (Exception ignored) {}
    }

    private static String clip(CharSequence s, int max) {
        if (s == null) return "";
        String t = s.toString().replaceAll("\\s+", " ").trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static String appLabel(Context ctx, String pkg) {
        try {
            PackageManager pm = ctx.getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            return String.valueOf(pm.getApplicationLabel(ai));
        } catch (Exception e) {
            return pkg;
        }
    }

    private static synchronized void store(Context ctx, JSONObject item) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, MODE_PRIVATE);
        JSONArray old = new JSONArray(p.getString(KEY, "[]"));
        JSONArray next = new JSONArray();
        long cutoff = System.currentTimeMillis() - MAX_AGE_MS;
        String key = item.optString("key");
        // aceeași conversație actualizată (ex. WhatsApp): păstrăm varianta nouă
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.getJSONObject(i);
            if (o.optLong("at") < cutoff) continue;
            if (key.equals(o.optString("key")) && item.optString("text").equals(o.optString("text"))) continue;
            next.put(o);
        }
        next.put(item);
        JSONArray trimmed = new JSONArray();
        for (int i = Math.max(0, next.length() - MAX); i < next.length(); i++) trimmed.put(next.get(i));
        p.edit().putString(KEY, trimmed.toString()).apply();
    }

    /** Notificările din ultimele `sinceMs` milisecunde (cele mai noi la final). */
    static String recent(Context ctx, long sinceMs) {
        try {
            JSONArray all = new JSONArray(ctx.getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY, "[]"));
            JSONArray out = new JSONArray();
            long cutoff = System.currentTimeMillis() - Math.max(60_000L, sinceMs);
            for (int i = 0; i < all.length(); i++) {
                JSONObject o = all.getJSONObject(i);
                if (o.optLong("at") >= cutoff) out.put(o);
            }
            return out.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    static void clear(Context ctx) {
        ctx.getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY).apply();
    }

    static boolean granted(Context ctx) {
        String flat = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
        if (flat == null) return false;
        ComponentName me = new ComponentName(ctx, ApNotificationListener.class);
        return flat.contains(me.flattenToString()) || flat.contains(me.flattenToShortString());
    }
}
