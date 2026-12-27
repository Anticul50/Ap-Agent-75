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

    boolean isTrusted() {
        return trusted();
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

    // ───────── Modelul AI de pe telefon (LiteRT-LM) ─────────

    @JavascriptInterface
    public String localModelStatus() {
        if (!trusted()) return "{}";
        try {
            return LocalLlm.statusJson();
        } catch (Exception e) {
            return "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
        }
    }

    @JavascriptInterface
    public String localModelDownload(String modelId, boolean allowMobileData) {
        if (!trusted()) return "";
        try {
            return LocalLlm.download(modelId, allowMobileData);
        } catch (Exception e) {
            return "Descărcarea nu a pornit: " + e.getMessage();
        }
    }

    @JavascriptInterface
    public void localModelCancel(String modelId) {
        if (!trusted()) return;
        LocalLlm.cancelDownload(modelId);
    }

    @JavascriptInterface
    public void localModelDelete(String modelId) {
        if (!trusted()) return;
        LocalLlm.deleteModel(modelId);
    }

    @JavascriptInterface
    public void localModelSetActive(String modelId) {
        if (!trusted()) return;
        LocalLlm.setActive(modelId);
    }

    @JavascriptInterface
    public void localModelWarmUp() {
        if (!trusted()) return;
        LocalLlm.warmUp();
    }

    /** Răspunsul vine prin evenimentul ap-native { type: "llm", id, ok, text | error }. */
    @JavascriptInterface
    public void localModelGenerate(String requestId, String system, String prompt, double temperature) {
        if (!trusted()) return;
        LocalLlm.generate(requestId, system == null ? "" : system, prompt == null ? "" : prompt, temperature);
    }

    // ───────── Vocea fără internet (verificare) ─────────

    /** Rezultatul vine prin ap-native { type: "voicecheck", report }. download=true pornește descărcarea pachetului românesc, dacă e disponibil. */
    @JavascriptInterface
    public void voiceOfflineCheck(boolean download) {
        if (!trusted()) return;
        VoiceCheck.run(ctx, download);
    }

    /** Vocea fără internet; rezultatele vin prin ap-native { type: "offline_voice" }. */
    @JavascriptInterface
    public boolean offlineCanListen() {
        return trusted() && OfflineVoice.canListen(ctx);
    }

    @JavascriptInterface
    public void offlineListen() {
        if (trusted()) OfflineVoice.listen(ctx);
    }

    @JavascriptInterface
    public void offlineSpeak(String text) {
        if (trusted() && text != null) OfflineVoice.speak(ctx, text);
    }

    @JavascriptInterface
    public void offlineVoiceStop() {
        if (trusted()) OfflineVoice.stop();
    }

    // ───────── Ecranul, „Distribuie” și tastatura de dictare ─────────

    /** Ce a ajuns din afară, ca JSON { kind, source, mime, data, text }; "" când nu e nimic. Se ia o singură dată. */
    @JavascriptInterface
    public String takeShared() {
        return trusted() ? SharedInbox.take() : "";
    }

    @JavascriptInterface
    public String addScreenTile() {
        if (!trusted()) return "Nepermis.";
        if (android.os.Build.VERSION.SDK_INT < 33) return "Trage de sus meniul telefonului, apasă pe creion și adu butonul „Întreabă Aura”.";
        try {
            android.app.StatusBarManager m = ctx.getSystemService(android.app.StatusBarManager.class);
            m.requestAddTileService(new android.content.ComponentName(ctx, ScreenTileService.class), ctx.getString(R.string.ecran),
                    android.graphics.drawable.Icon.createWithResource(ctx, R.drawable.ic_agent), ctx.getMainExecutor(), r -> {});
            return "";
        } catch (Exception e) {
            return "Trage de sus meniul telefonului, apasă pe creion și adu butonul „Întreabă Aura”.";
        }
    }

    @JavascriptInterface
    public String openKeyboardSettings() {
        if (!trusted()) return "Nepermis.";
        try {
            ctx.startActivity(new android.content.Intent(android.provider.Settings.ACTION_INPUT_METHOD_SETTINGS).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
            return "";
        } catch (Exception e) {
            return "Deschide Setările telefonului → Tastaturi și pornește „Dictare AP Agent”.";
        }
    }

    @JavascriptInterface
    public String chooseKeyboard() {
        if (!trusted()) return "Nepermis.";
        android.view.inputmethod.InputMethodManager m = ctx.getSystemService(android.view.inputmethod.InputMethodManager.class);
        new android.os.Handler(android.os.Looper.getMainLooper()).post(m::showInputMethodPicker);
        return "";
    }

    // ───────── Comenzile telefonului ─────────

    @JavascriptInterface
    public String listApps() {
        return trusted() ? PhoneControls.apps(ctx) : "[]";
    }

    @JavascriptInterface
    public String openApp(String pkg) {
        return trusted() ? PhoneControls.open(ctx, pkg) : "Nepermis.";
    }

    @JavascriptInterface
    public String phoneTorch(boolean on) {
        return trusted() ? PhoneControls.torch(ctx, on) : "Nepermis.";
    }

    @JavascriptInterface
    public String phoneVolume(int level) {
        return trusted() ? PhoneControls.volume(ctx, level) : "Nepermis.";
    }

    @JavascriptInterface
    public String phoneMedia(String op) {
        return trusted() ? PhoneControls.media(ctx, op) : "Nepermis.";
    }

    @JavascriptInterface
    public String saveFile(String name, String mime, String base64) {
        return trusted() && name != null && mime != null && base64 != null ? PhoneControls.save(ctx, name, mime, base64) : "Nepermis.";
    }

    // ───────── Starea telefonului, fișierele mari și pozele ─────────

    @JavascriptInterface
    public String phoneStatus() { return trusted() ? PhoneStatus.read(ctx) : ""; }

    @JavascriptInterface
    public String phoneBigFiles() { return trusted() ? PhoneStatus.big(ctx) : "[]"; }

    @JavascriptInterface
    public String deleteFiles(String uris) {
        MainActivity a = MainActivity.current();
        return trusted() && a != null ? PhoneStatus.delete(a, uris, MainActivity.REQ_DELETE) : "Nepermis.";
    }

    @JavascriptInterface
    public String openStorageManager() {
        return open(new Intent(android.os.storage.StorageManager.ACTION_MANAGE_STORAGE), "Deschide Setările telefonului → Stocare.");
    }

    @JavascriptInterface
    public boolean mediaAccess(String kind) { return trusted() && MediaAccess.has(ctx, kind); }

    @JavascriptInterface
    public String askMediaAccess(String kind) {
        MainActivity a = MainActivity.current();
        if (!trusted() || a == null) return "Nepermis.";
        a.requestPermissions(MediaAccess.needed(kind), MainActivity.REQ_MEDIA);
        return "";
    }

    @JavascriptInterface
    public String photoIndexStatus() { return trusted() && MediaAccess.has(ctx, "photos") ? PhotoIndex.get(ctx).status(ctx) : ""; }

    @JavascriptInterface
    public String photoIndexStart() {
        if (!trusted()) return "Nepermis.";
        if (!MediaAccess.has(ctx, "photos")) return "Dă-mi întâi voie să văd pozele.";
        PhotoIndex.get(ctx).start(ctx);
        return "";
    }

    @JavascriptInterface
    public void photoIndexPause() { if (trusted()) PhotoIndex.pause(); }

    @JavascriptInterface
    public void photoIndexForget() { if (trusted()) PhotoIndex.get(ctx).forget(); }

    @JavascriptInterface
    public String photoSearch(String query) { return trusted() && MediaAccess.has(ctx, "photos") ? PhotoIndex.get(ctx).search(ctx, query) : "[]"; }

    @JavascriptInterface
    public String photoImage(String id) { return trusted() ? PhotoIndex.image(ctx, number(id), 1600, 88) : ""; }

    @JavascriptInterface
    public String openPhoto(String id) {
        return open(new Intent(Intent.ACTION_VIEW).setDataAndType(PhotoIndex.uri(number(id)), "image/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Nu am putut deschide poza.");
    }

    private static long number(String s) {
        try { return Long.parseLong(s); } catch (Exception e) { return -1; }
    }

    private String open(Intent i, String otherwise) {
        if (!trusted()) return "Nepermis.";
        try {
            ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return "";
        } catch (Exception e) {
            return otherwise;
        }
    }

    // ───────── Lucrul în alte aplicații ─────────

    @JavascriptInterface
    public boolean handsReady() { return trusted() && HandsService.me != null; }

    @JavascriptInterface
    public String openHandsSettings() {
        return open(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS), "Deschide Setările telefonului → Accesibilitate și pornește „Aura lucrează în aplicații”.");
    }

    @JavascriptInterface
    public String openAppInfo() {
        return open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", ctx.getPackageName(), null)), "Deschide Setările telefonului → Aplicații → AP Agent.");
    }

    @JavascriptInterface
    public String handsBegin(String text) {
        HandsService h = HandsService.me;
        if (!trusted() || h == null) return "Pornește întâi „Aura lucrează în aplicații” din setările de accesibilitate.";
        if (ctx.getSystemService(android.app.KeyguardManager.class).isKeyguardLocked()) return "Deblochează întâi telefonul.";
        h.begin(String.valueOf(text));
        return "";
    }

    @JavascriptInterface
    public String handsLook() {
        HandsService h = HandsService.me;
        return trusted() && h != null ? h.look() : "{\"error\":\"Serviciul s-a oprit.\"}";
    }

    @JavascriptInterface
    public String handsCrop(int index) {
        HandsService h = HandsService.me;
        return trusted() && h != null ? h.crop(index) : "";
    }

    @JavascriptInterface
    public String handsAct(String step) {
        HandsService h = HandsService.me;
        return trusted() && h != null ? h.act(step) : "Serviciul s-a oprit.";
    }

    @JavascriptInterface
    public void handsSay(String text) { HandsService h = HandsService.me; if (trusted() && h != null) h.say(String.valueOf(text)); }

    @JavascriptInterface
    public void handsAsk(String text) { HandsService h = HandsService.me; if (trusted() && h != null) h.ask(String.valueOf(text)); }

    @JavascriptInterface
    public void handsEnd(String text) { HandsService h = HandsService.me; if (trusted() && h != null) h.end(text); }

    // ───────── Notificările de pe telefon ─────────

    @JavascriptInterface
    public boolean notificationAccessGranted() {
        return ApNotificationListener.granted(ctx);
    }

    @JavascriptInterface
    public void openNotificationAccessSettings() {
        if (!trusted()) return;
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    @JavascriptInterface
    public String recentNotifications(double sinceMs) {
        if (!trusted() || !ApNotificationListener.granted(ctx)) return "[]";
        return ApNotificationListener.recent(ctx, (long) sinceMs);
    }

    @JavascriptInterface
    public void clearNotifications() {
        if (!trusted()) return;
        ApNotificationListener.clear(ctx);
    }

    // ───────── Echipa AP Agent cu aplicația închisă ─────────

    @JavascriptInterface
    public void setTeamBackground(boolean on) {
        if (!trusted()) return;
        ctx.getSharedPreferences("ap_agent", Context.MODE_PRIVATE).edit().putBoolean("team_bg", on).apply();
        if (on) TeamJobService.schedule(ctx);
        else TeamJobService.cancel(ctx);
    }

    @JavascriptInterface
    public void teamNotify(String title, String body) {
        if (!trusted()) return;
        TeamJobService.notifyReport(ctx, title == null ? "AP Agent" : title, body == null ? "" : body);
    }

    // ───────── Răspunsuri din notificări, și de pe ecranul blocat ─────────

    @JavascriptInterface
    public void lockNotify(String kind, String id, String title, String text) {
        if (trusted() && !MainActivity.inForeground) LockReplies.show(ctx, String.valueOf(kind), String.valueOf(id), title == null ? "Aura" : title, text == null ? "" : text);
    }

    @JavascriptInterface
    public void lockClear() {
        if (trusted()) LockReplies.clear(ctx);
    }

    @JavascriptInterface
    public String takeLockReplies() {
        return trusted() ? LockReplies.take(ctx) : "[]";
    }

    /** Răspunde la un mesaj primit, prin notificarea lui. "" = a plecat. */
    @JavascriptInterface
    public String replyToNotification(String key, String text) {
        if (!trusted()) return "Nepermis.";
        if (text == null || text.trim().isEmpty()) return "Mesajul e gol.";
        return LockReplies.answer(ctx, String.valueOf(key), text.trim());
    }

    // ───────── Serverul opțional (interfața inclusă în APK) ─────────

    @JavascriptInterface
    public String getServerBase() {
        if (!trusted()) return "";
        String saved = ctx.getSharedPreferences("ap_agent", Context.MODE_PRIVATE).getString("server_url", "");
        if (saved == null || saved.isEmpty()) saved = BuildConfig.AP_AGENT_URL == null ? "" : BuildConfig.AP_AGENT_URL.trim();
        return saved;
    }

    @JavascriptInterface
    public void setServerBase(String url) {
        if (!trusted()) return;
        String u = url == null ? "" : url.trim();
        if (!u.isEmpty() && !u.startsWith("https://")) return;
        ctx.getSharedPreferences("ap_agent", Context.MODE_PRIVATE).edit().putString("server_url", u).apply();
    }

    // ───────── Vibrații (fără sunet și fără ecran) ─────────

    /** Pornește o vibrație după modelul JSON { timings, amplitudes } sau [ms, ...]. "" = a reușit. */
    @JavascriptInterface
    public String vibrate(String patternJson) {
        if (!trusted()) return "Nepermis.";
        try {
            android.os.Vibrator v = null;
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                android.os.VibratorManager vm = ctx.getSystemService(android.os.VibratorManager.class);
                if (vm != null) v = vm.getDefaultVibrator();
            } else {
                v = ctx.getSystemService(android.os.Vibrator.class);
            }
            if (v == null || !v.hasVibrator()) {
                return "Dispozitivul acesta nu are motor de vibrații.";
            }
            String raw = patternJson == null ? "" : patternJson.trim();
            org.json.JSONArray tArr;
            org.json.JSONArray aArr = null;
            if (raw.startsWith("[")) {
                tArr = new org.json.JSONArray(raw);
            } else {
                JSONObject o = new JSONObject(raw.isEmpty() ? "{}" : raw);
                tArr = o.optJSONArray("timings");
                aArr = o.optJSONArray("amplitudes");
            }
            if (tArr == null || tArr.length() == 0) {
                return "Modelul de vibrație este gol.";
            }
            int n = Math.min(tArr.length(), 24);
            long[] timings = new long[n];
            int[] amplitudes = (aArr != null && aArr.length() >= n) ? new int[n] : null;
            long totalMs = 0;
            boolean anyPositive = false;
            for (int i = 0; i < n; i++) {
                long ms = Math.max(0L, Math.min(2000L, tArr.optLong(i, 0L)));
                if (totalMs + ms > 6000L) ms = Math.max(0L, 6000L - totalMs);
                timings[i] = ms;
                totalMs += ms;
                if (ms > 0) anyPositive = true;
                if (amplitudes != null) {
                    int amp = Math.max(0, Math.min(255, aArr.optInt(i, 0)));
                    amplitudes[i] = ms == 0 ? 0 : amp;
                }
            }
            if (!anyPositive) return "Modelul de vibrație este gol.";
            android.os.VibrationEffect effect = (amplitudes != null && v.hasAmplitudeControl())
                    ? android.os.VibrationEffect.createWaveform(timings, amplitudes, -1)
                    : android.os.VibrationEffect.createWaveform(timings, -1);
            v.vibrate(effect);
            return "";
        } catch (Exception e) {
            return "Nu am putut porni vibrațiile pe acest telefon.";
        }
    }
}
