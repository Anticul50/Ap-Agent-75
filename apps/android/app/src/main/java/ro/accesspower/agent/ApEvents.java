package ro.accesspower.agent;

import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import org.json.JSONObject;

import java.lang.ref.WeakReference;

/** Trimite evenimente către interfață: window.dispatchEvent(new CustomEvent("ap-native", { detail })). */
final class ApEvents {
    private static volatile WeakReference<WebView> webRef = new WeakReference<>(null);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private ApEvents() {}

    static void attach(WebView web) {
        webRef = new WeakReference<>(web);
    }

    static WebView web() {
        return webRef.get();
    }

    static boolean alive() {
        return webRef.get() != null;
    }

    static void emit(JSONObject detail) {
        // JSONObject.toString() produce JSON valid, deci și literal JavaScript sigur.
        final String js = "window.dispatchEvent(new CustomEvent('ap-native',{detail:" + detail + "}));";
        MAIN.post(() -> {
            WebView web = webRef.get();
            if (web != null) web.evaluateJavascript(js, null);
        });
    }

    static void state(String state, String detail) {
        try {
            JSONObject o = new JSONObject().put("type", "state").put("state", state);
            if (detail != null) o.put("detail", detail);
            emit(o);
        } catch (Exception ignored) {}
    }

    static void command(String text) {
        try { emit(new JSONObject().put("type", "command").put("text", text)); } catch (Exception ignored) {}
    }

    static void talk() {
        try { emit(new JSONObject().put("type", "talk")); } catch (Exception ignored) {}
    }

    static void error(String message) {
        try { emit(new JSONObject().put("type", "error").put("message", message)); } catch (Exception ignored) {}
    }
}
