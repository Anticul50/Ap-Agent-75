package ro.accesspower.agent;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

/**
 * Vocea FĂRĂ internet: ascultă și vorbește în română doar cu ce are telefonul (recunoașterea pe dispozitiv și motorul de citire).
 * Rezultatele vin prin ap-native: { type: "offline_voice", phase: listening|partial|result|error|spoken|speak_error, text }.
 */
final class OfflineVoice {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static SpeechRecognizer sr;
    private static TextToSpeech tts;
    private static boolean ttsReady;
    private static String waiting;

    private OfflineVoice() {}

    static boolean canListen(Context ctx) {
        return Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx);
    }

    static void listen(Context ctx) {
        MAIN.post(() -> {
            stopListening();
            stopSpeaking();
            if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                emit("error", "Dă aplicației acces la microfon din setările telefonului.");
                return;
            }
            if (!canListen(ctx)) {
                emit("error", "Telefonul acesta nu poate înțelege vorbirea fără internet. Scrie comanda în chat.");
                return;
            }
            try {
                sr = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx);
                sr.setRecognitionListener(new Listener());
                sr.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ro-RO")
                        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true));
            } catch (Exception e) {
                stopListening();
                emit("error", "Ascultarea fără internet nu a pornit. Scrie comanda în chat.");
            }
        });
    }

    static void speak(Context ctx, String text) {
        MAIN.post(() -> {
            waiting = text;
            if (tts == null) {
                tts = new TextToSpeech(ctx, status -> MAIN.post(() -> {
                    ttsReady = status == TextToSpeech.SUCCESS && pickRomanian();
                    if (ttsReady) say();
                    else {
                        // Încercăm din nou data viitoare (utilizatorul poate instala vocea între timp).
                        shutdownTts();
                        emit("speak_error", "Telefonul nu are o voce românească instalată. Răspunsul e scris pe ecran.");
                    }
                }));
            } else if (ttsReady) say();
        });
    }

    static void stop() {
        MAIN.post(() -> {
            stopListening();
            stopSpeaking();
        });
    }

    static void release() {
        MAIN.post(() -> {
            stopListening();
            shutdownTts();
        });
    }

    private static boolean pickRomanian() {
        if (tts.setLanguage(new Locale("ro", "RO")) < TextToSpeech.LANG_AVAILABLE) return false;
        if (tts.getVoices() != null) {
            for (Voice v : tts.getVoices()) {
                if (v.getLocale() != null && "ro".equals(v.getLocale().getLanguage()) && !v.isNetworkConnectionRequired()
                        && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) {
                    tts.setVoice(v);
                    break;
                }
            }
        }
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { if ("ultima".equals(id)) emit("spoken", ""); }
            @Override public void onError(String id) { emit("speak_error", "Vocea telefonului nu a putut citi. Răspunsul e scris pe ecran."); }
        });
        return true;
    }

    private static void say() {
        String text = waiting;
        waiting = null;
        if (text == null || text.isEmpty()) return;
        int max = Math.min(TextToSpeech.getMaxSpeechInputLength() - 1, 3000);
        for (int i = 0, mode = TextToSpeech.QUEUE_FLUSH; i < text.length(); mode = TextToSpeech.QUEUE_ADD) {
            int end = Math.min(text.length(), i + max);
            int space = end < text.length() ? text.lastIndexOf(' ', end) : end;
            if (space > i) end = space;
            tts.speak(text.substring(i, end), mode, null, end >= text.length() ? "ultima" : "parte");
            i = end;
        }
    }

    private static void stopSpeaking() {
        waiting = null;
        if (tts != null) tts.stop();
    }

    private static void shutdownTts() {
        if (tts != null) tts.shutdown();
        tts = null;
        ttsReady = false;
        waiting = null;
    }

    private static void stopListening() {
        if (sr == null) return;
        SpeechRecognizer old = sr;
        sr = null;
        old.destroy();
    }

    private static void emit(String phase, String text) {
        try {
            ApEvents.emit(new JSONObject().put("type", "offline_voice").put("phase", phase).put("text", text));
        } catch (Exception ignored) {}
    }

    private static final class Listener implements RecognitionListener {
        private static String first(Bundle b) {
            ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0).trim();
        }

        @Override public void onReadyForSpeech(Bundle params) { emit("listening", ""); }
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, Bundle params) {}

        @Override public void onPartialResults(Bundle partial) {
            String t = first(partial);
            if (!t.isEmpty()) emit("partial", t);
        }

        @Override public void onResults(Bundle results) {
            stopListening();
            String t = first(results);
            if (t.isEmpty()) emit("error", "Nu am auzit nimic. Apasă din nou și vorbește.");
            else emit("result", t);
        }

        @Override public void onError(int error) {
            stopListening();
            if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) emit("error", "Nu am auzit nimic. Apasă din nou și vorbește.");
            else if (error == 12 || error == 13) // limba nu e pe telefon (ERROR_LANGUAGE_NOT_SUPPORTED / UNAVAILABLE)
                emit("error", "Pachetul românesc de vorbire nu e pe telefon. Când ai internet: Setări → Asistent → „Vocea în română fără internet” → descarcă-l.");
            else emit("error", "Ascultarea fără internet s-a oprit (cod " + error + "). Scrie comanda în chat sau încearcă din nou.");
        }
    }
}
