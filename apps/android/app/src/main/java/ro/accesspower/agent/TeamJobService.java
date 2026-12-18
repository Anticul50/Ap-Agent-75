package ro.accesspower.agent;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Echipa AP Agent cu aplicația închisă: o dată pe oră (când Android permite), deschide aplicația AP Agent
 * ascuns (fără ecran), lasă agenții cărora le-a venit rândul să lucreze ~90 de secunde și trimite
 * rapoartele ca notificări. Rapoartele rămân și în chat, pentru când deschizi aplicația.
 */
public class TeamJobService extends JobService {
    private static final int JOB_ID = 4242;
    static final String CHANNEL = "ap_team";
    private static final long RUN_MS = 90_000L;

    private WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());

    /** Programează lucrul periodic (idempotent). */
    static void schedule(Context ctx) {
        try {
            JobScheduler js = ctx.getSystemService(JobScheduler.class);
            if (js == null) return;
            for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return;
            JobInfo info = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, TeamJobService.class))
                .setPeriodic(60 * 60 * 1000L, 15 * 60 * 1000L)
                .setPersisted(true) // rămâne după repornire (RECEIVE_BOOT_COMPLETED)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setRequiresBatteryNotLow(true)
                .build();
            js.schedule(info);
        } catch (Exception ignored) {}
    }

    static void cancel(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js != null) js.cancel(JOB_ID);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        final boolean bundled = BundledUi.present(this);
        String url;
        if (bundled) {
            url = BundledUi.INDEX;
        } else {
            url = getSharedPreferences("ap_agent", MODE_PRIVATE).getString("server_url", "");
            if (url == null || url.isEmpty()) url = BuildConfig.AP_AGENT_URL == null ? "" : BuildConfig.AP_AGENT_URL.trim();
            if (url.isEmpty() || !url.startsWith("https://")) return false;
        }
        final androidx.webkit.WebViewAssetLoader assets = bundled ? BundledUi.loader(this) : null;
        final String target = url + (url.contains("?") ? "&" : "?") + "apHeadless=team";
        final String origin = MainActivity.originOf(url);
        main.post(() -> {
            try {
                web = new WebView(getApplicationContext());
                WebSettings s = web.getSettings();
                s.setJavaScriptEnabled(true);
                s.setDomStorageEnabled(true);
                s.setAllowFileAccess(false); // implicit „true” pe Android 10: fără acces la fișierele telefonului
                s.setAllowContentAccess(false);
                s.setUserAgentString(s.getUserAgentString() + " APAgentAndroid/0.3 APHeadless");
                final ApBridge bridge = new ApBridge(this, origin);
                web.addJavascriptInterface(bridge, "APNative");
                web.addJavascriptInterface(new HeadlessApi(this, origin, bridge), "APHeadless");
                web.setWebViewClient(new WebViewClient() {
                    @Override
                    public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, android.webkit.WebResourceRequest request) {
                        if (assets != null) {
                            android.webkit.WebResourceResponse r = BundledUi.intercept(assets, request.getUrl());
                            if (r != null) return r;
                        }
                        return super.shouldInterceptRequest(view, request);
                    }

                    @Override
                    public void onPageStarted(WebView view, String pageUrl, android.graphics.Bitmap favicon) {
                        bridge.setCurrentOrigin(MainActivity.originOf(pageUrl));
                    }

                    @Override
                    public void onPageFinished(WebView view, String pageUrl) {
                        bridge.setCurrentOrigin(MainActivity.originOf(pageUrl));
                    }
                });
                web.loadUrl(target);
            } catch (Exception e) {
                finish(params);
            }
        });
        main.postDelayed(() -> finish(params), RUN_MS);
        return true; // lucrăm asincron
    }

    private void finish(JobParameters params) {
        main.post(() -> {
            if (web != null) {
                try {
                    web.stopLoading();
                    web.destroy();
                } catch (Exception ignored) {}
                web = null;
            }
            try { jobFinished(params, false); } catch (Exception ignored) {}
        });
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        main.post(() -> {
            if (web != null) {
                try { web.destroy(); } catch (Exception ignored) {}
                web = null;
            }
        });
        return true; // reîncearcă mai târziu
    }

    /** Notificare pentru un raport al echipei; la atingere deschide aplicația. */
    static void notifyReport(Context ctx, String title, String body) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Echipa AP Agent", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_agent)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build();
        nm.notify((title + body).hashCode(), n);
    }

    /** window.APHeadless: doar în rularea ascunsă. */
    static final class HeadlessApi {
        private final Context ctx;
        private final String origin;
        private final ApBridge bridge;

        HeadlessApi(Context ctx, String origin, ApBridge bridge) {
            this.ctx = ctx.getApplicationContext();
            this.origin = origin;
            this.bridge = bridge;
        }

        @JavascriptInterface
        public boolean isHeadless() {
            return true;
        }

        @JavascriptInterface
        public void report(String title, String body) {
            if (!bridge.isTrusted()) return;
            String t = title == null ? "AP Agent" : title;
            String b = body == null ? "" : body;
            if (b.length() > 900) b = b.substring(0, 900) + "…";
            notifyReport(ctx, t, b);
        }
    }
}
