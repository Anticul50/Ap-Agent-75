package ro.accesspower.agent;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * „Mâinile” Aurei: citește ecranul altei aplicații, apasă, scrie și derulează, DOAR cât lucrează la o treabă cerută de tine.
 * Cât lucrează, sus e o bară cu „Oprește”. Ce trimite, cumpără sau șterge întreabă în aceeași bară (hotărârea e în src/lib/hands.ts).
 * Nu umblă deloc în aplicații de bani, parole și permisiuni și nu citește câmpurile de parolă.
 */
public class HandsService extends AccessibilityService {
    static volatile HandsService me;
    private static final int MAX_NODES = 140;
    /** Plăți, bănci, parole, coduri, instalări și permisiuni: aici lucrezi doar tu. */
    private static final Pattern OFF_LIMITS = Pattern.compile(
            "bank|banca|banking|bbva|unicredit|edenred|pluxee|\\bcec\\b|\\botp\\b|\\bing\\b|raiffeisen|brd|bcr|george|btpay|btrl|neobt|revolut|wise|paypal|wallet|samsung\\.android\\.(spay|samsungpass)|walletnfcrel|\\bpay\\b|crypto|binance|coinbase|metamask"
                    + "|password|1password|bitwarden|lastpass|keepass|dashlane|authenticator|roeid|ghiseul|permissioncontroller|packageinstaller|com\\.android\\.systemui|credentialmanager|vending\\.billing", Pattern.CASE_INSENSITIVE);

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService shotExec = Executors.newSingleThreadExecutor();
    private final Object shotLock = new Object();
    private Bitmap lastShot;
    private String lastShotPkg = "";
    private final List<AccessibilityNodeInfo> seen = new ArrayList<>();
    private final List<String> labels = new ArrayList<>();
    private volatile long lastChange;
    private volatile boolean working;
    private LinearLayout bar;
    private TextView barText;
    Button yes, no, stop;

    @Override protected void onServiceConnected() { me = this; }
    @Override public void onInterrupt() {}
    @Override public void onAccessibilityEvent(AccessibilityEvent e) { if (working) lastChange = SystemClock.uptimeMillis(); } // conținutul nu se citește și nu se păstrează
    @Override public boolean onUnbind(android.content.Intent i) { working = false; clearShot(); hideBar(); me = null; return super.onUnbind(i); }
    @Override public void onDestroy() { clearShot(); shotExec.shutdown(); super.onDestroy(); }

    private void clearShot() {
        synchronized (shotLock) {
            Bitmap old = lastShot;
            lastShot = null;
            lastShotPkg = "";
            if (old != null && !old.isRecycled()) old.recycle();
        }
    }

    private static boolean hasPassword(AccessibilityNodeInfo n, int depth) {
        if (n == null || depth > 8) return false;
        if (n.isPassword()) return true;
        for (int i = 0; i < n.getChildCount(); i++) {
            if (hasPassword(n.getChild(i), depth + 1)) return true;
        }
        return false;
    }

    static boolean offLimits(Context ctx, String pkg) {
        String name = pkg;
        try { name = pkg + " " + ctx.getPackageManager().getApplicationLabel(ctx.getPackageManager().getApplicationInfo(pkg, 0)); } catch (PackageManager.NameNotFoundException ignored) {}
        return OFF_LIMITS.matcher(name).find();
    }

    // ───────── Ce e pe ecran ─────────

    private AccessibilityNodeInfo appRoot() {
        AccessibilityNodeInfo best = null;
        for (AccessibilityWindowInfo w : getWindows()) {
            if (w.getType() == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY || w.getType() == AccessibilityWindowInfo.TYPE_INPUT_METHOD) continue;
            AccessibilityNodeInfo r = w.getRoot();
            if (r == null || (w.getType() == AccessibilityWindowInfo.TYPE_SYSTEM && !w.isActive())) continue;
            if (w.isActive() || w.isFocused()) return r;
            if (best == null) best = r;
        }
        return best != null ? best : getRootInActiveWindow();
    }

    private void settle() {
        long end = SystemClock.uptimeMillis() + 4000;
        SystemClock.sleep(350);
        while (SystemClock.uptimeMillis() < end && SystemClock.uptimeMillis() - lastChange < 450) SystemClock.sleep(80);
    }

    private static String clean(CharSequence s, int n) {
        if (s == null) return "";
        String t = s.toString().replaceAll("[\\s\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069]+", " ").trim();
        return t.length() > n ? t.substring(0, n) + "…" : t;
    }

    private static String own(AccessibilityNodeInfo n) {
        if (n.isPassword()) return "parolă";
        String t = clean(n.getText(), 200);
        String d = clean(n.getContentDescription(), 120);
        String s = t.isEmpty() ? d : d.isEmpty() || t.contains(d) ? t : t + " (" + d + ")";
        return s.isEmpty() ? clean(n.getHintText(), 80) : s;
    }

    /** Numele unui buton făcut din bucăți: textele dinăuntrul lui. */
    private static void inside(AccessibilityNodeInfo n, StringBuilder out, int depth) {
        for (int i = 0; i < n.getChildCount() && out.length() < 160 && depth < 8; i++) {
            AccessibilityNodeInfo c = n.getChild(i);
            if (c == null || !c.isVisibleToUser() || c.isClickable() || c.isEditable()) continue;
            String s = own(c);
            if (!s.isEmpty()) out.append(out.length() > 0 ? ", " : "").append(s);
            else inside(c, out, depth + 1);
        }
    }

    private void walk(AccessibilityNodeInfo n, boolean covered, JSONArray out, int depth) throws Exception {
        if (n == null || !n.isVisibleToUser() || out.length() >= MAX_NODES || depth > 60) return;
        boolean acts = n.isClickable() || n.isEditable() || n.isCheckable() || n.isScrollable();
        String label = own(n);
        if (label.isEmpty() && n.isClickable()) {
            StringBuilder sb = new StringBuilder();
            inside(n, sb, 0);
            label = clean(sb, 200);
        }
        if ((acts && !(n.isScrollable() && !n.isClickable() && !n.isEditable() && label.isEmpty() && out.length() > 0 && depth > 40)) || (!covered && !label.isEmpty())) {
            Rect r = new Rect();
            n.getBoundsInScreen(r);
            if (r.width() > 0 && r.height() > 0) {
                JSONObject o = new JSONObject().put("i", seen.size()).put("t", label);
                if (n.isEditable()) o.put("edit", true);
                else if (n.isClickable()) o.put("tap", true);
                if (n.isScrollable()) o.put("scroll", true);
                if (n.isCheckable()) o.put("on", n.isChecked());
                boolean secret = hasPassword(n, 0);
                if (secret) o.put("secret", true);
                if (!n.isEnabled()) o.put("off", true);
                String id = n.getViewIdResourceName();
                if (label.isEmpty() && id != null) o.put("id", id.substring(id.indexOf('/') + 1));
                if (label.isEmpty() && n.isClickable() && !secret) o.put("box", r.left + "," + r.top + "," + r.right + "," + r.bottom);
                out.put(o);
                seen.add(n);
                labels.add(label);
            }
        }
        for (int i = 0; i < n.getChildCount(); i++) walk(n.getChild(i), covered || (n.isClickable() && !label.isEmpty()), out, depth + 1);
    }

    synchronized String look() {
        try {
            clearShot();
            settle();
            seen.clear();
            labels.clear();
            AccessibilityNodeInfo root = appRoot();
            // Aplicația cerută se deschide uneori greu: o așteptăm, nu citim ecranul Aurei.
            for (int k = 0; k < 20 && working && root != null && getPackageName().contentEquals(String.valueOf(root.getPackageName())); k++) { SystemClock.sleep(300); root = appRoot(); }
            if (root == null) return new JSONObject().put("error", "Nu pot citi ecranul acesta.").toString();
            String pkg = String.valueOf(root.getPackageName());
            JSONObject o = new JSONObject().put("pkg", pkg);
            try { o.put("app", String.valueOf(getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(pkg, 0)))); } catch (Exception e) { o.put("app", pkg); }
            if (getPackageName().equals(pkg)) return o.put("error", "Am rămas în Aura, nu în aplicația cerută").toString(); // nu-și apasă singură butoanele
            if (offLimits(this, pkg)) return o.put("forbidden", true).put("nodes", new JSONArray()).toString();
            JSONArray nodes = new JSONArray();
            walk(root, false, nodes, 0);
            return o.put("nodes", nodes).toString();
        } catch (Exception e) {
            return "{\"error\":\"Nu pot citi ecranul acesta.\"}";
        }
    }

    /**
     * Decupează imaginea mică (JPEG base64) a unui element fără nume (Android 11+), DOAR cât Aura lucrează.
     * Niciodată în aplicațiile din OFF_LIMITS, niciodată în Aura și niciodată pentru câmpuri de parolă.
     */
    synchronized String crop(int i) {
        if (!working || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return "";
        if (i < 0 || i >= seen.size()) return "";
        try {
            AccessibilityNodeInfo root = appRoot();
            if (root == null) return "";
            String pkg = String.valueOf(root.getPackageName());
            if (getPackageName().equals(pkg) || offLimits(this, pkg)) return "";
            AccessibilityNodeInfo n = seen.get(i);
            if (n == null || !n.refresh() || !n.isVisibleToUser()) return "";
            if (hasPassword(n, 0)) return "";
            CharSequence np = n.getPackageName();
            if (np != null && (getPackageName().equals(np.toString()) || offLimits(this, np.toString()))) return "";
            Rect r = new Rect();
            n.getBoundsInScreen(r);
            if (r.width() <= 0 || r.height() <= 0) return "";

            synchronized (shotLock) {
                if (lastShot != null && !lastShot.isRecycled() && pkg.equals(lastShotPkg)) {
                    return encodeCrop(lastShot, r);
                }
            }

            final Bitmap[] captured = {null};
            final CountDownLatch latch = new CountDownLatch(1);
            takeScreenshot(Display.DEFAULT_DISPLAY, shotExec, new TakeScreenshotCallback() {
                @Override
                public void onSuccess(ScreenshotResult result) {
                    HardwareBuffer hb = result.getHardwareBuffer();
                    try {
                        Bitmap hw = Bitmap.wrapHardwareBuffer(hb, result.getColorSpace());
                        if (hw != null) {
                            try {
                                captured[0] = hw.copy(Bitmap.Config.ARGB_8888, false);
                            } finally {
                                hw.recycle();
                            }
                        }
                    } catch (Throwable ignored) {
                    } finally {
                        hb.close();
                        latch.countDown();
                    }
                }

                @Override
                public void onFailure(int errorCode) {
                    latch.countDown();
                }
            });

            if (!latch.await(3, TimeUnit.SECONDS) || captured[0] == null) {
                if (captured[0] != null && !captured[0].isRecycled()) captured[0].recycle();
                return "";
            }
            if (!working) {
                captured[0].recycle();
                return "";
            }
            AccessibilityNodeInfo afterRoot = appRoot();
            String afterPkg = afterRoot == null ? "" : String.valueOf(afterRoot.getPackageName());
            if (!pkg.equals(afterPkg) || offLimits(this, afterPkg)) {
                captured[0].recycle();
                return "";
            }

            synchronized (shotLock) {
                clearShot();
                lastShot = captured[0];
                lastShotPkg = pkg;
                return encodeCrop(lastShot, r);
            }
        } catch (Throwable e) {
            return "";
        }
    }

    private static String encodeCrop(Bitmap full, Rect r) {
        if (full == null || full.isRecycled()) return "";
        int left = Math.max(0, Math.min(r.left, full.getWidth() - 1));
        int top = Math.max(0, Math.min(r.top, full.getHeight() - 1));
        int right = Math.max(left + 1, Math.min(r.right, full.getWidth()));
        int bottom = Math.max(top + 1, Math.min(r.bottom, full.getHeight()));
        int w = right - left;
        int h = bottom - top;
        if (w <= 0 || h <= 0) return "";
        Bitmap cropped = null;
        Bitmap scaled = null;
        try {
            cropped = Bitmap.createBitmap(full, left, top, w, h);
            Bitmap target = cropped;
            int maxSide = Math.max(w, h);
            if (maxSide > 256) {
                float scale = 256f / maxSide;
                scaled = Bitmap.createScaledBitmap(cropped, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true);
                target = scaled;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            target.compress(Bitmap.CompressFormat.JPEG, 82, out);
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable e) {
            return "";
        } finally {
            if (scaled != null && !scaled.isRecycled()) scaled.recycle();
            if (cropped != null && !cropped.isRecycled()) cropped.recycle();
        }
    }

    // ───────── Ce face ─────────

    /** "" = făcut; altfel, motivul. */
    synchronized String act(String json) {
        try {
            clearShot();
            JSONObject a = new JSONObject(json);
            String op = a.optString("do");
            if (!working) return "Oprită de tine.";
            if ("open".equals(op)) {
                String pkg = a.optString("pkg");
                return offLimits(this, pkg) ? "În aplicația aceasta lucrezi doar tu." : PhoneControls.open(this, pkg);
            }
            if ("home".equals(op)) return performGlobalAction(GLOBAL_ACTION_HOME) ? "" : "Nu a mers.";
            AccessibilityNodeInfo root = appRoot();
            if (root != null && (offLimits(this, String.valueOf(root.getPackageName())) || getPackageName().equals(String.valueOf(root.getPackageName())))) return "În aplicația aceasta lucrezi doar tu.";
            if ("back".equals(op)) return performGlobalAction(GLOBAL_ACTION_BACK) ? "" : "Nu a mers.";
            if ("scroll".equals(op)) return scroll(a.optInt("i", -1), a.optString("dir", "down"));
            int i = a.optInt("i", -1);
            if (i < 0 || i >= seen.size()) return "Elementul nu mai e pe ecran.";
            AccessibilityNodeInfo n = seen.get(i);
            // Ecranul se poate schimba între citire și apăsare: apăsăm doar dacă elementul e tot același.
            if (!n.refresh() || !n.isVisibleToUser()) return "Elementul nu mai e pe ecran.";
            if (n.isPassword()) return "Parolele le scrii doar tu.";
            if ("type".equals(op)) {
                n.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
                Bundle b = new Bundle();
                b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, a.optString("text"));
                if (n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b)) return "";
                n.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                SystemClock.sleep(500);
                n.refresh();
                return n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b) ? "" : "Câmpul nu primește text.";
            }
            if (!labels.get(i).isEmpty() && !n.isEditable()) {
                String now = own(n);
                if (now.isEmpty()) { StringBuilder sb = new StringBuilder(); inside(n, sb, 0); now = clean(sb, 200); }
                if (!now.equals(labels.get(i))) return "Butonul s-a schimbat între timp. Mă uit din nou.";
            }
            if ("enter".equals(op)) return Build.VERSION.SDK_INT >= 30 && n.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId()) ? "" : "Câmpul nu are „Caută” sau „Trimite” pe tastatură.";
            if ("tap".equals(op)) {
                for (AccessibilityNodeInfo p = n; p != null; p = p.getParent()) if (p.isClickable() && p.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return "";
                Rect r = new Rect();
                n.getBoundsInScreen(r);
                Path p = new Path();
                p.moveTo(r.centerX(), r.centerY());
                return gesture(p, 60);
            }
            return "Mișcare necunoscută.";
        } catch (Exception e) {
            return "Nu a mers.";
        }
    }

    private String scroll(int i, String dir) {
        boolean up = "up".equals(dir);
        AccessibilityNodeInfo n = i >= 0 && i < seen.size() ? seen.get(i) : null;
        if (n == null || !n.isScrollable()) { n = null; for (AccessibilityNodeInfo s : seen) if (s.isScrollable()) { n = s; break; } }
        if (n != null && n.refresh() && n.performAction(up ? AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD : AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)) return "";
        int w = getResources().getDisplayMetrics().widthPixels, h = getResources().getDisplayMetrics().heightPixels;
        Path p = new Path();
        p.moveTo(w / 2f, h * (up ? 0.35f : 0.7f));
        p.lineTo(w / 2f, h * (up ? 0.7f : 0.35f));
        return gesture(p, 350);
    }

    private String gesture(Path p, long ms) {
        return dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(p, 0, ms)).build(), null, null) ? "" : "Telefonul nu a primit atingerea.";
    }

    // ───────── Bara cu „Oprește” și întrebările ─────────

    void begin(String text) {
        working = true;
        lastChange = SystemClock.uptimeMillis();
        main.post(() -> { showBar(text, false); });
    }

    void say(String text) { main.post(() -> { if (working) showBar(text, false); }); }

    /** Întreabă peste aplicația deschisă. Răspunsul vine ca eveniment „hands”. */
    void ask(String text) { main.post(() -> { if (working) showBar(text, true); }); }

    void end(String text) {
        working = false;
        clearShot();
        seen.clear();
        main.post(() -> {
            if (text == null || text.isEmpty()) { hideBar(); return; }
            showBar(text, false);
            stop.setText("Închide");
            main.postDelayed(() -> { if (!working) hideBar(); }, 12_000);
        });
    }

    private void emit(String op) {
        try { ApEvents.emit(new JSONObject().put("type", "hands").put("op", op)); } catch (Exception ignored) {}
    }

    private Button button(String text, int color) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(Color.WHITE);
        b.setMinHeight(px(48));
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(px(14));
        b.setBackground(g);
        b.setFilterTouchesWhenObscured(true); // o altă fereastră pusă peste buton nu poate fura „Da”-ul
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1);
        p.setMargins(px(4), px(8), px(4), 0);
        b.setLayoutParams(p);
        return b;
    }

    private int px(int dp) { return Math.round(dp * getResources().getDisplayMetrics().density); }

    private void showBar(String text, boolean question) {
        if (bar == null) {
            bar = new LinearLayout(this);
            bar.setOrientation(LinearLayout.VERTICAL);
            bar.setPadding(px(16), px(12), px(16), px(14));
            GradientDrawable g = new GradientDrawable();
            g.setColor(Color.parseColor("#F21B1238"));
            g.setStroke(px(2), Color.parseColor("#A855F7"));
            g.setCornerRadius(px(20));
            bar.setBackground(g);
            bar.setKeepScreenOn(true);
            barText = new TextView(this);
            barText.setTextColor(Color.WHITE);
            barText.setTextSize(16);
            barText.setMaxLines(9);
            barText.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE);
            bar.addView(barText);
            LinearLayout row = new LinearLayout(this);
            yes = button("Da", Color.parseColor("#7C3AED"));
            no = button("Nu", Color.parseColor("#4B5563"));
            stop = button("Oprește", Color.parseColor("#B91C1C"));
            yes.setOnClickListener(v -> { yes.setVisibility(View.GONE); no.setVisibility(View.GONE); emit("yes"); });
            no.setOnClickListener(v -> { yes.setVisibility(View.GONE); no.setVisibility(View.GONE); emit("no"); });
            stop.setOnClickListener(v -> { boolean was = working; working = false; clearShot(); hideBar(); if (was) emit("stop"); });
            row.addView(yes); row.addView(no); row.addView(stop);
            bar.addView(row);
            WindowManager.LayoutParams p = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
            p.gravity = Gravity.TOP;
            p.y = px(36);
            p.horizontalMargin = 0.02f;
            p.setTitle("Aura lucrează");
            try { getSystemService(WindowManager.class).addView(bar, p); } catch (Exception e) { bar = null; return; }
        }
        barText.setText(text);
        yes.setVisibility(question ? View.VISIBLE : View.GONE);
        no.setVisibility(question ? View.VISIBLE : View.GONE);
        stop.setText("Oprește");
    }

    private void hideBar() {
        if (bar == null) return;
        try { getSystemService(WindowManager.class).removeView(bar); } catch (Exception ignored) {}
        bar = null;
    }
}
