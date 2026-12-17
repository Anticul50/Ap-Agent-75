package ro.accesspower.agent;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

/**
 * window.APNative: contractul din src/platform/native-bridge.ts.
 * Expus doar paginii AP Agent (MainActivity verifică originea înainte de încărcare).
 */
final class ApBridge {
    private final Context ctx;
    private final String allowedOrigin;
    private volatile String currentOrigin = "";

    ApBridge(Context ctx, String allowedOrigin) {
        this.ctx = ctx.getApplicationContext();
        this.allowedOrigin = allowedOrigin;
    }

    void setCurrentOrigin(String origin) {
        currentOrigin = origin == null ? "" : origin;
    }

    private boolean trusted() {
        return allowedOrigin.equals(currentOrigin);
    }

    @JavascriptInterface
    public String platform() {
        return "android";
    }

    @JavascriptInterface
    public void startBackgroundListening(String optionsJson) {
        if (!trusted()) return;
        String quietFrom = "", quietTo = "", accessKey = "";
        try {
            JSONObject o = new JSONObject(optionsJson == null ? "{}" : optionsJson);
            quietFrom = o.optString("quietFrom", "");
            quietTo = o.optString("quietTo", "");
            accessKey = o.optString("accessKey", "");
        } catch (Exception ignored) {}
        // Serverul e mereu originea aplicației, nu ce trimite pagina (nu trimitem audio altundeva).
        WakeListenerService.start(ctx, allowedOrigin, quietFrom, quietTo, accessKey);
    }

    @JavascriptInterface
    public void stopBackgroundListening() {
        if (!trusted()) return;
        WakeListenerService.stop(ctx);
    }

    @JavascriptInterface
    public String getStatus() {
        return WakeListenerService.status();
    }

    @JavascriptInterface
    public void setSpeaking(boolean speaking) {
        WakeListenerService.setAgentBusy(speaking);
    }

    /** Lista de memento-uri (JSON) pentru programare în telefon, ca să sune și cu aplicația închisă. */
    @JavascriptInterface
    public void scheduleReminders(String remindersJson) {
        if (!trusted()) return;
        ReminderScheduler.saveAndSchedule(ctx, remindersJson);
    }

    /** Setarea Android „Alarme și memento-uri” (pentru memento-uri la minut). */
    @JavascriptInterface
    public void openExactAlarmSettings() {
        if (!trusted() || android.os.Build.VERSION.SDK_INT < 31) return;
        Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + ctx.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { ctx.startActivity(i); } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public boolean canScheduleExactAlarms() {
        if (android.os.Build.VERSION.SDK_INT < 31) return true;
        return ctx.getSystemService(android.app.AlarmManager.class).canScheduleExactAlarms();
    }

    @JavascriptInterface
    public void openBatterySettings() {
        if (!trusted()) return;
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception e) {
            Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        }
    }
}
