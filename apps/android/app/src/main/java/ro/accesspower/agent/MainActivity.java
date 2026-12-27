package ro.accesspower.agent;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * Învelișul Android: aceeași interfață AP Agent (pagina publicată), plus window.APNative
 * pentru ascultarea în fundal. Nu duplică logica aplicației.
 */
public class MainActivity extends Activity {
    private static final String PREFS = "ap_agent";
    private static final String KEY_URL = "server_url";
    private static final int REQ_PERMS = 10;
    private static final int REQ_FILES = 11;
    static final int REQ_MEDIA = 12;
    static final int REQ_DELETE = 13;
    private static java.lang.ref.WeakReference<MainActivity> current = new java.lang.ref.WeakReference<>(null);
    static MainActivity current() { return current.get(); }

    /** Aplicația e pe ecran: memento-urile apar în interfață, nu ca notificare. */
    static volatile boolean inForeground = false;

    private WebView web;
    private ApBridge bridge;
    private String origin = "";
    private PermissionRequest pendingWebPermission;
    private ValueCallback<Uri[]> fileCallback;
    private boolean talkPending;
    private View fullVideo;
    private WebChromeClient.CustomViewCallback fullVideoDone;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = new java.lang.ref.WeakReference<>(this);
        LocalLlm.init(this);
        if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("team_bg", true)) TeamJobService.schedule(this);
        talkPending = isTalkIntent(getIntent());
        askRuntimePermissions();
        if (savedInstanceState == null && SharedInbox.isShare(getIntent())) SharedInbox.receive(this, getIntent());
        // Interfața e în APK: pornește direct, fără adresă. Serverul (opțional) se alege din Setări.
        if (BundledUi.present(this)) {
            openApp(BundledUi.INDEX);
            return;
        }
        String url = serverUrl();
        if (url.isEmpty()) showSetup(null);
        else openApp(url);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (SharedInbox.isShare(intent)) SharedInbox.receive(this, intent);
        if (isTalkIntent(intent)) {
            if (web != null) ApEvents.talk();
            else talkPending = true;
        }
    }

    private static boolean isTalkIntent(Intent i) {
        return i != null && i.getBooleanExtra(WakeListenerService.EXTRA_TALK, false);
    }

    private String serverUrl() {
        String saved = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_URL, "");
        if (saved != null && !saved.isEmpty()) return saved;
        return BuildConfig.AP_AGENT_URL == null ? "" : BuildConfig.AP_AGENT_URL.trim();
    }

    static String originOf(String url) {
        try {
            Uri u = Uri.parse(url);
            if (u.getScheme() == null || u.getHost() == null) return "";
            int port = u.getPort();
            return u.getScheme() + "://" + u.getHost() + (port > 0 ? ":" + port : "");
        } catch (Exception e) {
            return "";
        }
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    /** Ecran simplu la prima pornire: adresa aplicației AP Agent publicate. */
    private void showSetup(String error) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(24), dp(48), dp(24), dp(24));
        box.setBackgroundColor(Color.parseColor("#0B0818"));

        TextView title = new TextView(this);
        title.setText("AP Agent");
        title.setTextColor(Color.WHITE);
        title.setTextSize(24);
        box.addView(title);

        TextView hint = new TextView(this);
        hint.setText(error != null ? error : "Scrie adresa aplicației AP Agent publicate (începe cu https://).");
        hint.setTextColor(Color.parseColor(error != null ? "#FCA5A5" : "#C4B5FD"));
        hint.setTextSize(16);
        hint.setPadding(0, dp(12), 0, dp(12));
        box.addView(hint);

        EditText input = new EditText(this);
        input.setHint("https://...");
        input.setContentDescription("Adresa aplicației AP Agent");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setTextColor(Color.WHITE);
        input.setHintTextColor(Color.GRAY);
        input.setMinHeight(dp(48));
        input.setText(serverUrl());
        box.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button go = new Button(this);
        go.setText("Deschide");
        go.setMinHeight(dp(48));
        go.setOnClickListener(v -> {
            String url = input.getText().toString().trim();
            if (!url.startsWith("https://") || originOf(url).isEmpty()) {
                hint.setText("Adresa trebuie să înceapă cu https://");
                hint.setTextColor(Color.parseColor("#FCA5A5"));
                return;
            }
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_URL, url).apply();
            openApp(url);
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(16);
        box.addView(go, lp);
        box.setGravity(Gravity.TOP);
        setContentView(clearOfBars(box));
        web = null;
        ApEvents.attach(null);
    }

    /** Android 15 desenează aplicația sub ceas, sub bara de jos și sub tastatură: ținem conținutul între ele. */
    private View clearOfBars(View content) {
        if (content.getParent() != null) ((ViewGroup) content.getParent()).removeView(content);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.parseColor("#0B0818"));
        frame.addView(content);
        if (Build.VERSION.SDK_INT >= 35) frame.setOnApplyWindowInsetsListener((v, in) -> {
            Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        return frame;
    }

    private void openApp(String url) {
        origin = originOf(url);
        final boolean bundled = BundledUi.ORIGIN.equals(origin);
        final androidx.webkit.WebViewAssetLoader assets = bundled ? BundledUi.loader(this) : null;
        bridge = new ApBridge(this, origin);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0B0818"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " APAgentAndroid/0.1");
        web.addJavascriptInterface(bridge, "APNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (assets != null) {
                    android.webkit.WebResourceResponse r = BundledUi.intercept(assets, request.getUrl());
                    if (r != null) return r;
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String target = request.getUrl().toString();
                if (origin.equals(originOf(target))) return false;
                // Linkurile externe (surse, documente) se deschid în browser, nu în învelișul cu APNative.
                try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String pageUrl, android.graphics.Bitmap favicon) {
                bridge.setCurrentOrigin(originOf(pageUrl));
            }

            @Override
            public void onPageFinished(WebView view, String pageUrl) {
                bridge.setCurrentOrigin(originOf(pageUrl));
                if (talkPending) {
                    talkPending = false;
                    ApEvents.talk();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && !bundled) {
                    showSetup("Nu pot deschide aplicația (" + error.getDescription() + "). Verifică internetul sau adresa.");
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handleWebPermission(request));
            }

            /** Videoul pe tot ecranul. */
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullVideo != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullVideo = view;
                fullVideoDone = callback;
                view.setBackgroundColor(Color.BLACK);
                addContentView(view, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.INVISIBLE);
            }

            @Override
            public void onHideCustomView() {
                if (fullVideo == null) return;
                ((ViewGroup) fullVideo.getParent()).removeView(fullVideo);
                fullVideo = null;
                web.setVisibility(View.VISIBLE);
                fullVideoDone.onCustomViewHidden();
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                String[] types = params.getAcceptTypes();
                pick.setType(types != null && types.length == 1 && types[0].matches("[a-z]+/[a-z0-9.+*-]+") ? types[0] : "*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(Intent.createChooser(pick, "Alege fișiere"), REQ_FILES);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
            }
        });
        setContentView(clearOfBars(web));
        ApEvents.attach(web);
        web.loadUrl(url);
    }

    /** Microfonul se dă doar paginii AP Agent, doar pentru audio, și doar dacă utilizatorul a permis. */
    private void handleWebPermission(PermissionRequest request) {
        if (!origin.equals(originOf(request.getOrigin().toString()))) {
            request.deny();
            return;
        }
        List<String> grant = new ArrayList<>();
        for (String r : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) grant.add(r);
        }
        if (grant.isEmpty()) {
            request.deny();
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(grant.toArray(new String[0]));
        } else {
            pendingWebPermission = request;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_PERMS);
        }
    }

    private void askRuntimePermissions() {
        List<String> need = new ArrayList<>();
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.POST_NOTIFICATIONS);
        if (!need.isEmpty()) requestPermissions(need.toArray(new String[0]), REQ_PERMS);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REQ_MEDIA) {
            boolean ok = false;
            for (int r : results) ok |= r == PackageManager.PERMISSION_GRANTED;
            try { ApEvents.emit(new org.json.JSONObject().put("type", "media_access").put("ok", ok)); } catch (Exception ignored) {}
            return;
        }
        if (pendingWebPermission == null) return;
        PermissionRequest req = pendingWebPermission;
        pendingWebPermission = null;
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            req.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            req.deny();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_DELETE) {
            try { ApEvents.emit(new org.json.JSONObject().put("type", "deleted").put("ok", resultCode == RESULT_OK)); } catch (Exception ignored) {}
            return;
        }
        if (requestCode != REQ_FILES || fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                result = new Uri[n];
                for (int i = 0; i < n; i++) result[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                result = new Uri[]{data.getData()};
            }
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override
    protected void onResume() {
        super.onResume();
        inForeground = true;
    }

    @Override
    protected void onPause() {
        inForeground = false;
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (fullVideo != null) web.getWebChromeClient().onHideCustomView();
        else if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        ApEvents.attach(null);
        OfflineVoice.release();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
