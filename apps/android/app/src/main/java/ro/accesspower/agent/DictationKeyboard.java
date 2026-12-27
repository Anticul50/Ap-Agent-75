package ro.accesspower.agent;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.inputmethodservice.InputMethodService;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;

/**
 * Tastatura „Dictare AP Agent”: vorbești, iar textul apare în orice aplicație.
 * Folosește recunoașterea vorbirii din telefon; textul nu trece prin serverul AP Agent. În câmpurile de parolă nu ascultă.
 */
public class DictationKeyboard extends InputMethodService {
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer sr;
    private boolean on;
    private int silent;
    private TextView status;
    private Button mic;
    private Button send;

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private Button button(String text, String speech, int color, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(Color.WHITE);
        b.setContentDescription(speech);
        b.setMinHeight(dp(56));
        b.setPadding(dp(6), 0, dp(6), 0);
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(14));
        g.setStroke(dp(1), Color.parseColor("#A78BFA"));
        b.setBackground(g);
        b.setOnClickListener(l);
        return b;
    }

    @Override
    public View onCreateInputView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.parseColor("#0B0914"));
        box.setPadding(dp(10), dp(10), dp(10), dp(10));
        // Android 15 desenează tastatura până sub bara de jos a telefonului.
        box.setOnApplyWindowInsetsListener((v, in) -> {
            v.setPadding(dp(10), dp(10), dp(10), dp(10) + in.getSystemWindowInsetBottom());
            return in;
        });

        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(16);
        status.setMinHeight(dp(44));
        status.setMaxLines(3);
        status.setGravity(Gravity.CENTER_VERTICAL);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        box.addView(status);

        mic = button("Vorbește", "Vorbește", Color.parseColor("#7C3AED"), v -> { if (on) stop("Gata. Apasă ca să continui."); else start(); });
        mic.setTextSize(20);
        LinearLayout.LayoutParams wide = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(76));
        wide.bottomMargin = dp(8);
        box.addView(mic, wide);

        int dark = Color.parseColor("#1E1B3A");
        LinearLayout row1 = row(box);
        cell(row1, button("Spațiu", "Spațiu", dark, v -> type(" ")));
        cell(row1, button(",", "Virgulă", dark, v -> type(",")));
        cell(row1, button(".", "Punct", dark, v -> type(".")));
        cell(row1, button("?", "Semnul întrebării", dark, v -> type("?")));
        cell(row1, button("Șterge", "Șterge ultimul cuvânt", dark, v -> eraseWord()));
        LinearLayout row2 = row(box);
        send = button("Rând nou", "Rând nou", dark, v -> enter());
        cell(row2, send);
        cell(row2, button("Altă tastatură", "Altă tastatură", dark, v -> {
            stop("");
            if (!switchToPreviousInputMethod()) {
                InputMethodManager m = getSystemService(InputMethodManager.class);
                if (m != null) m.showInputMethodPicker();
            }
        }));
        return box;
    }

    private LinearLayout row(LinearLayout box) {
        LinearLayout r = new LinearLayout(this);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.bottomMargin = dp(8);
        box.addView(r, p);
        return r;
    }

    private void cell(LinearLayout r, Button b) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(56), 1);
        p.setMargins(dp(3), 0, dp(3), 0);
        r.addView(b, p);
    }

    @Override
    public boolean onEvaluateFullscreenMode() {
        return false; // și cu telefonul culcat se vede unde scrii
    }

    @Override
    public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        if (restarting && on) return;
        int action = info.imeOptions & EditorInfo.IME_MASK_ACTION;
        boolean acts = (info.imeOptions & EditorInfo.IME_FLAG_NO_ENTER_ACTION) == 0 && (action == EditorInfo.IME_ACTION_SEND || action == EditorInfo.IME_ACTION_SEARCH || action == EditorInfo.IME_ACTION_GO || action == EditorInfo.IME_ACTION_NEXT || action == EditorInfo.IME_ACTION_DONE);
        String name = !acts ? "Rând nou" : action == EditorInfo.IME_ACTION_SEND ? "Trimite" : action == EditorInfo.IME_ACTION_SEARCH ? "Caută" : action == EditorInfo.IME_ACTION_NEXT ? "Următorul" : "Gata";
        send.setText(name);
        send.setContentDescription(name);
        send.setTag(acts ? action : null);
        boolean secret = isSecret(info);
        mic.setEnabled(!secret);
        mic.setAlpha(secret ? 0.5f : 1f);
        status.setText(secret ? "E un câmp de parolă, deci nu ascult. Folosește altă tastatură." : "Apasă „Vorbește”. Poți spune și „virgulă”, „punct”, „rând nou”.");
    }

    @Override
    public void onFinishInputView(boolean finishing) {
        stop("");
        super.onFinishInputView(finishing);
    }

    @Override
    public void onDestroy() {
        stop("");
        super.onDestroy();
    }

    private static boolean isSecret(EditorInfo i) {
        int c = i.inputType & InputType.TYPE_MASK_CLASS;
        int v = i.inputType & InputType.TYPE_MASK_VARIATION;
        return (c == InputType.TYPE_CLASS_TEXT && (v == InputType.TYPE_TEXT_VARIATION_PASSWORD || v == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD || v == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD))
                || (c == InputType.TYPE_CLASS_NUMBER && v == InputType.TYPE_NUMBER_VARIATION_PASSWORD);
    }

    private void type(String s) {
        InputConnection ic = getCurrentInputConnection();
        if (ic != null) ic.commitText(s, 1);
    }

    private void eraseWord() {
        InputConnection ic = getCurrentInputConnection();
        if (ic == null) return;
        CharSequence sel = ic.getSelectedText(0);
        if (sel != null && sel.length() > 0) ic.commitText("", 1);
        else ic.deleteSurroundingText(DictationText.lastWordLength(ic.getTextBeforeCursor(80, 0)), 0);
    }

    private void enter() {
        InputConnection ic = getCurrentInputConnection();
        if (ic == null) return;
        if (send.getTag() != null) ic.performEditorAction((Integer) send.getTag());
        else ic.commitText("\n", 1);
    }

    private void start() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            status.setText("Dă întâi acces la microfon: deschide aplicația AP Agent și permite microfonul.");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            status.setText("Telefonul nu are recunoașterea vorbirii. Instalează aplicația Google.");
            return;
        }
        on = true;
        silent = 0;
        mic.setText("Oprește");
        mic.setContentDescription("Oprește dictarea");
        status.setText("Te ascult…");
        WakeListenerService.setAgentBusy(true); // microfonul e al dictării, nu al lui „Agent…”
        listen();
    }

    private void listen() {
        release();
        if (!on) return;
        sr = SpeechRecognizer.createSpeechRecognizer(this);
        sr.setRecognitionListener(new Listener());
        sr.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ro-RO")
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true));
    }

    private void stop(String why) {
        main.removeCallbacksAndMessages(null);
        if (on) WakeListenerService.setAgentBusy(false);
        on = false;
        release();
        InputConnection ic = getCurrentInputConnection();
        if (ic != null) ic.finishComposingText();
        if (mic == null) return;
        mic.setText("Vorbește");
        mic.setContentDescription("Vorbește");
        if (!why.isEmpty()) status.setText(why);
    }

    private void release() {
        if (sr == null) return;
        SpeechRecognizer old = sr;
        sr = null;
        old.destroy();
    }

    private final class Listener implements RecognitionListener {
        private String first(Bundle b) {
            ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0).trim();
        }

        @Override public void onPartialResults(Bundle partial) {
            String t = first(partial);
            if (on && !t.isEmpty()) status.setText(t);
        }

        @Override public void onResults(Bundle results) {
            if (!on) return;
            String t = first(results);
            InputConnection ic = getCurrentInputConnection();
            if (!t.isEmpty() && ic != null) {
                ic.commitText(DictationText.format(ic.getTextBeforeCursor(80, 0), t), 1);
                silent = 0;
            }
            status.setText("Te ascult…");
            main.postDelayed(DictationKeyboard.this::listen, 120);
        }

        @Override public void onError(int error) {
            if (!on) return;
            if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                if (++silent < 3) main.postDelayed(DictationKeyboard.this::listen, 200);
                else stop("Nu te mai aud, am oprit. Apasă ca să continui.");
            } else if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY && ++silent < 3) main.postDelayed(DictationKeyboard.this::listen, 600);
            else if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) stop("Nu am internet pentru dictare.");
            else if (error == 12 || error == 13) stop("Telefonul nu are româna pentru vorbire. Adaug-o din setările Google, la Voce.");
            else stop("Dictarea s-a oprit (cod " + error + "). Încearcă din nou.");
        }

        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, Bundle params) {}
    }
}
