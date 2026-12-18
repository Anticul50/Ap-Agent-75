package ro.accesspower.agent;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executor;

/**
 * Verifică ce poate face telefonul în română FĂRĂ internet (nivelul „Reflex” al vocii):
 *  - recunoașterea vorbirii pe dispozitiv (Android 12+: isOnDeviceRecognitionAvailable; Android 13+: checkRecognitionSupport);
 *  - vocile românești ale motorului de citire (TTS) care nu cer rețea.
 * Rezultatul vine prin evenimentul ap-native { type: "voicecheck", report }.
 */
final class VoiceCheck {
    private static final String LANG = "ro-RO";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private VoiceCheck() {}

    static void run(Context ctx, boolean download) {
        MAIN.post(() -> {
            JSONObject r = new JSONObject();
            try {
                r.put("android", Build.VERSION.SDK_INT);
                r.put("device", Build.MANUFACTURER + " " + Build.MODEL);
                r.put("recognizerAvailable", SpeechRecognizer.isRecognitionAvailable(ctx));
                boolean onDevice = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx);
                r.put("onDeviceAvailable", onDevice);
            } catch (Exception e) {
                put(r, "error", String.valueOf(e.getMessage()));
            }
            checkStt(ctx, r, download, () -> checkTts(ctx, r));
        });
    }

    private static void checkStt(Context ctx, JSONObject r, boolean download, Runnable next) {
        if (Build.VERSION.SDK_INT < 33 || !r.optBoolean("onDeviceAvailable")) {
            put(r, "stt", "unknown");
            next.run();
            return;
        }
        final SpeechRecognizer sr;
        try {
            sr = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx);
        } catch (Exception e) {
            put(r, "stt", "error: " + e.getMessage());
            next.run();
            return;
        }
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, LANG);
        Executor ex = MAIN::post;
        final boolean[] done = {false};
        Runnable finish = () -> {
            if (done[0]) return;
            done[0] = true;
            try { sr.destroy(); } catch (Exception ignored) {}
            next.run();
        };
        MAIN.postDelayed(() -> { if (!done[0]) { put(r, "stt", "timeout"); finish.run(); } }, 8000);
        try {
            sr.checkRecognitionSupport(intent, ex, new RecognitionSupportCallback() {
                @Override
                public void onSupportResult(RecognitionSupport s) {
                    List<String> installed = s.getInstalledOnDeviceLanguages();
                    List<String> pending = s.getPendingOnDeviceLanguages();
                    List<String> supported = s.getSupportedOnDeviceLanguages();
                    String st = has(installed) ? "installed" : has(pending) ? "downloading" : has(supported) ? "downloadable" : "missing";
                    put(r, "stt", st);
                    put(r, "sttInstalled", new JSONArray(installed));
                    put(r, "sttSupported", new JSONArray(supported));
                    if (download && "downloadable".equals(st)) {
                        try {
                            sr.triggerModelDownload(intent);
                            put(r, "stt", "downloading");
                        } catch (Exception e) {
                            put(r, "downloadError", String.valueOf(e.getMessage()));
                        }
                    }
                    finish.run();
                }

                @Override
                public void onError(int error) {
                    put(r, "stt", "error " + error);
                    finish.run();
                }
            });
        } catch (Exception e) {
            put(r, "stt", "error: " + e.getMessage());
            finish.run();
        }
    }

    private static boolean has(List<String> langs) {
        if (langs == null) return false;
        for (String l : langs) if (l != null && l.toLowerCase(Locale.ROOT).startsWith("ro")) return true;
        return false;
    }

    private static void checkTts(Context ctx, JSONObject r) {
        final TextToSpeech[] holder = new TextToSpeech[1];
        final boolean[] done = {false};
        Runnable finish = () -> {
            if (done[0]) return;
            done[0] = true;
            try { if (holder[0] != null) holder[0].shutdown(); } catch (Exception ignored) {}
            send(r);
        };
        MAIN.postDelayed(() -> { if (!done[0]) { put(r, "tts", "timeout"); finish.run(); } }, 8000);
        try {
            holder[0] = new TextToSpeech(ctx, status -> {
                try {
                    if (status != TextToSpeech.SUCCESS) {
                        put(r, "tts", "error");
                    } else {
                        TextToSpeech t = holder[0];
                        put(r, "ttsEngine", t.getDefaultEngine());
                        int a = t.isLanguageAvailable(new Locale("ro", "RO"));
                        put(r, "tts", a >= TextToSpeech.LANG_AVAILABLE ? "available" : a == TextToSpeech.LANG_MISSING_DATA ? "missing-data" : "missing");
                        JSONArray offline = new JSONArray();
                        int online = 0;
                        if (t.getVoices() != null) {
                            for (Voice v : t.getVoices()) {
                                if (v.getLocale() == null || !"ro".equals(v.getLocale().getLanguage())) continue;
                                if (v.isNetworkConnectionRequired()) online++;
                                else offline.put(v.getName());
                            }
                        }
                        put(r, "ttsOfflineVoices", offline);
                        put(r, "ttsOnlineVoices", online);
                    }
                } catch (Exception e) {
                    put(r, "tts", "error: " + e.getMessage());
                }
                MAIN.post(finish);
            });
        } catch (Exception e) {
            put(r, "tts", "error: " + e.getMessage());
            finish.run();
        }
    }

    private static void send(JSONObject r) {
        try {
            ApEvents.emit(new JSONObject().put("type", "voicecheck").put("report", r));
        } catch (Exception ignored) {}
    }

    private static void put(JSONObject o, String k, Object v) {
        try { o.put(k, v); } catch (Exception ignored) {}
    }
}
