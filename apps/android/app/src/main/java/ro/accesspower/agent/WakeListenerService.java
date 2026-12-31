package ro.accesspower.agent;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Calendar;

/**
 * Ascultarea în fundal „Agent, …” (abordarea hibridă aleasă):
 *  1. pe telefon: detectarea vorbirii după energie (nimic nu pleacă cât e liniște);
 *  2. doar frazele scurte (0,4–4,5 s) merg la /api/voice/wake (Groq Whisper) -> „Agent…”?
 *  3. dacă după „Agent” nu urmează nimic, ascultă următoarea frază (max. 8 s) și o transcrie
 *     prin /api/voice/stt (lanțul hibrid), apoi o trimite interfeței ca o comandă.
 * Serviciu în prim-plan, cu notificare permanentă și butoane „Oprește” / „Vorbește”.
 * Pornește doar când utilizatorul îl activează din aplicație (Android 14 cere asta pentru microfon).
 */
public class WakeListenerService extends Service {
    static final String EXTRA_TALK = "ap_talk";
    private static final String ACTION_START = "ro.accesspower.agent.START";
    private static final String ACTION_STOP = "ro.accesspower.agent.STOP";
    private static final String CHANNEL = "ap_listen";
    private static final int NOTIF_ID = 7;

    private static final int RATE = 16000;
    private static final int FRAME = 480; // 30 ms
    private static final int MIN_SEG_MS = 400;
    private static final int MAX_SEG_MS = 4500;
    private static final int END_SILENCE_MS = 600;
    private static final int FOLLOW_MAX_MS = 8000;
    private static final int FOLLOW_END_SILENCE_MS = 1000;
    private static final int FOLLOW_WAIT_MS = 5000;
    private static final int MAX_REQUESTS_PER_MIN = 20;

    private static volatile String state = "off";
    private static volatile boolean agentBusy = false;

    private volatile boolean running = false;
    private Thread loop;
    private final ArrayDeque<Long> recentRequests = new ArrayDeque<>();
    private String serverUrl = "";
    private String quietFrom = "", quietTo = "";
    private String accessKey = "";

    static void start(Context ctx, String server, String quietFrom, String quietTo, String accessKey) {
        Intent i = new Intent(ctx, WakeListenerService.class).setAction(ACTION_START)
                .putExtra("server", server).putExtra("quietFrom", quietFrom).putExtra("quietTo", quietTo)
                .putExtra("accessKey", accessKey);
        ctx.startForegroundService(i);
    }

    static void stop(Context ctx) {
        ctx.startService(new Intent(ctx, WakeListenerService.class).setAction(ACTION_STOP));
    }

    static String status() {
        return state;
    }

    static void setAgentBusy(boolean busy) {
        agentBusy = busy;
    }

    private static void setState(String s, String detail) {
        state = s;
        ApEvents.state(s, detail);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            shutdown();
            return START_NOT_STICKY;
        }
        if (intent != null) {
            serverUrl = String.valueOf(intent.getStringExtra("server"));
            quietFrom = intent.getStringExtra("quietFrom");
            quietTo = intent.getStringExtra("quietTo");
            String k = intent.getStringExtra("accessKey");
            accessKey = k == null ? "" : k;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED || !serverUrl.startsWith("https://")) {
            ApEvents.error(serverUrl.startsWith("https://") ? "Lipsește permisiunea pentru microfon." : "Adresa serverului nu e sigură (https).");
            setState("error", "permisiune");
            stopSelf();
            return START_NOT_STICKY;
        }
        startInForeground();
        if (!running) {
            running = true;
            setState("starting", null);
            loop = new Thread(this::listenLoop, "ap-wake");
            loop.start();
        }
        return START_NOT_STICKY;
    }

    private void startInForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Ascultare „Agent”", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Arată că AP Agent ascultă fraza „Agent”.");
            nm.createNotificationChannel(ch);
        }
        int pf = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class), pf);
        PendingIntent talk = PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class).putExtra(EXTRA_TALK, true), pf);
        PendingIntent stop = PendingIntent.getService(this, 3, new Intent(this, WakeListenerService.class).setAction(ACTION_STOP), pf);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_agent)
                .setContentTitle("AP Agent ascultă „Agent…”")
                .setContentText("Spune „Agent” și ce vrei. Trimit doar frazele scurte, nu înregistrez.")
                .setOngoing(true)
                .setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, "Vorbește", talk).build())
                .addAction(new Notification.Action.Builder(null, "Oprește", stop).build())
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void shutdown() {
        running = false;
        if (loop != null) loop.interrupt();
        setState("off", null);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = false;
        if (!"off".equals(state) && !"error".equals(state)) setState("off", null);
        super.onDestroy();
    }

    // ── Detectarea vorbirii (energie) ──

    private static double rms(short[] buf, int n) {
        double sum = 0;
        for (int i = 0; i < n; i++) sum += (double) buf[i] * buf[i];
        return Math.sqrt(sum / Math.max(1, n));
    }

    private void listenLoop() {
        int minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec;
        try {
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(minBuf, RATE * 2 * 3)); // ~3 s: nu pierdem comanda cât așteptăm serverul
            rec.startRecording();
        } catch (SecurityException | IllegalStateException e) {
            ApEvents.error("Microfonul nu poate fi folosit acum.");
            setState("error", "microfon");
            running = false;
            stopSelf();
            return;
        }
        short[] frame = new short[FRAME];
        double noise = 300; // nivelul de fond, adaptat continuu
        ByteArrayOutputStream seg = new ByteArrayOutputStream();
        boolean inSpeech = false, tooLong = false;
        int speechFrames = 0, silenceMs = 0, segMs = 0, loudRun = 0;
        String lastState = "";

        try {
            while (running) {
                int n = rec.read(frame, 0, FRAME);
                if (n <= 0) continue;
                boolean quiet = inQuietHours(quietFrom, quietTo);
                String want = quiet ? "quiet" : agentBusy ? "paused" : "listening";
                if (!want.equals(lastState)) {
                    setState(want, null);
                    lastState = want;
                }
                if (quiet || agentBusy) {
                    inSpeech = false;
                    seg.reset();
                    continue;
                }
                double level = rms(frame, n);
                boolean loud = level > Math.max(noise * 3.0, 500);
                if (!inSpeech) {
                    noise = noise * 0.98 + level * 0.02;
                    loudRun = loud ? loudRun + 1 : 0;
                    if (loudRun >= 3) {
                        inSpeech = true;
                        tooLong = false;
                        seg.reset();
                        segMs = 0;
                        silenceMs = 0;
                        speechFrames = 0;
                    } else {
                        continue;
                    }
                }
                if (!tooLong) seg.write(toBytes(frame, n), 0, n * 2);
                segMs += 30;
                if (loud) {
                    speechFrames++;
                    silenceMs = 0;
                } else {
                    silenceMs += 30;
                }
                if (segMs > MAX_SEG_MS) tooLong = true; // conversație lungă: nu e o frază de trezire
                if (silenceMs >= END_SILENCE_MS) {
                    inSpeech = false;
                    loudRun = 0;
                    int voicedMs = speechFrames * 30;
                    if (!tooLong && voicedMs >= MIN_SEG_MS) {
                        byte[] wav = wav(seg.toByteArray());
                        if (allowRequest()) {
                            String rest = askWake(wav);
                            if (rest != null) onWake(rest, rec, frame);
                        }
                    }
                    seg.reset();
                }
            }
        } finally {
            try { rec.stop(); } catch (Exception ignored) {}
            rec.release();
        }
    }

    /** După „Agent”: fie comanda e deja în frază, fie ascultăm următoarea frază. */
    private void onWake(String rest, AudioRecord rec, short[] frame) {
        if (!rest.trim().isEmpty()) {
            ApEvents.command(rest.trim());
            return;
        }
        setState("listening", "follow-up");
        ByteArrayOutputStream follow = new ByteArrayOutputStream();
        int ms = 0, silence = 0, voiced = 0;
        boolean started = false;
        while (running && ms < FOLLOW_MAX_MS) {
            int n = rec.read(frame, 0, FRAME);
            if (n <= 0) continue;
            ms += 30;
            boolean loud = rms(frame, n) > 600;
            if (loud) { started = true; voiced += 30; silence = 0; } else silence += 30;
            if (started) follow.write(toBytes(frame, n), 0, n * 2);
            if (!started && ms > FOLLOW_WAIT_MS) break;
            if (started && silence >= FOLLOW_END_SILENCE_MS) break;
        }
        if (voiced < MIN_SEG_MS) return;
        String text = transcribe(wav(follow.toByteArray()));
        if (text != null && !text.trim().isEmpty()) ApEvents.command(text.trim());
    }

    private boolean allowRequest() {
        long now = System.currentTimeMillis();
        while (!recentRequests.isEmpty() && now - recentRequests.peekFirst() > 60_000) recentRequests.pollFirst();
        if (recentRequests.size() >= MAX_REQUESTS_PER_MIN) return false;
        recentRequests.addLast(now);
        return true;
    }

    // ── Rețea ──

    private long ownerWarnedAt;

    /** Întoarce restul frazei dacă s-a auzit „Agent”, altfel null. */
    private String askWake(byte[] wav) {
        try {
            JSONObject res = post("/api/voice/wake", wav, 6000);
            if (res == null) return null;
            if (res.optInt("_status") == 401) {
                ApEvents.error("Cheia de acces lipsește sau e greșită (Setări → Confidențialitate).");
                running = false;
                setState("error", "cheie");
                stopSelf();
                return null;
            }
            if (res.optInt("_status") == 503) {
                ApEvents.error("Ascultarea în fundal are nevoie de cheia GROQ_API_KEY pe server.");
                running = false;
                setState("error", "groq");
                stopSelf();
                return null;
            }
            if ("indisponibil".equals(res.optString("owner")) && System.currentTimeMillis() - ownerWarnedAt > 5 * 60_000) {
                ownerWarnedAt = System.currentTimeMillis();
                ApEvents.error("Nu pot verifica acum dacă e vocea ta. Încearcă peste câteva minute sau scoate „Răspunde doar mie” din Setări → Voce.");
            }
            return res.optBoolean("wake", false) ? res.optString("rest", "") : null;
        } catch (Exception e) {
            return null; // fără internet: nu blocăm, încercăm la următoarea frază
        }
    }

    private String transcribe(byte[] wav) {
        try {
            JSONObject res = post("/api/voice/stt", wav, 15000);
            return res == null ? null : res.optString("text", "");
        } catch (Exception e) {
            ApEvents.error("Nu am putut transcrie comanda (internet?).");
            return null;
        }
    }

    private JSONObject post(String path, byte[] wav, int timeoutMs) throws Exception {
        JSONObject body = new JSONObject()
                .put("audio", Base64.encodeToString(wav, Base64.NO_WRAP))
                .put("mimeType", "audio/wav");
        HttpURLConnection c = (HttpURLConnection) new URL(serverUrl + path).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(timeoutMs);
        c.setReadTimeout(timeoutMs);
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        if (!accessKey.isEmpty()) c.setRequestProperty("x-ap-key", accessKey);
        try (OutputStream os = c.getOutputStream()) {
            os.write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
        int code = c.getResponseCode();
        InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
        String text = "";
        if (is != null) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[4096];
            int r;
            while ((r = is.read(b)) > 0) out.write(b, 0, r);
            is.close();
            text = out.toString(StandardCharsets.UTF_8.name());
        }
        c.disconnect();
        JSONObject o;
        try { o = new JSONObject(text); } catch (Exception e) { o = new JSONObject(); }
        o.put("_status", code);
        return o;
    }

    // ── Utilitare ──

    private static byte[] toBytes(short[] s, int n) {
        byte[] b = new byte[n * 2];
        for (int i = 0; i < n; i++) {
            b[i * 2] = (byte) (s[i] & 0xff);
            b[i * 2 + 1] = (byte) ((s[i] >> 8) & 0xff);
        }
        return b;
    }

    private static byte[] wav(byte[] pcm) {
        int byteRate = RATE * 2;
        ByteArrayOutputStream out = new ByteArrayOutputStream(44 + pcm.length);
        writeStr(out, "RIFF");
        writeInt(out, 36 + pcm.length);
        writeStr(out, "WAVE");
        writeStr(out, "fmt ");
        writeInt(out, 16);
        writeShort(out, 1);      // PCM
        writeShort(out, 1);      // mono
        writeInt(out, RATE);
        writeInt(out, byteRate);
        writeShort(out, 2);      // block align
        writeShort(out, 16);     // bits
        writeStr(out, "data");
        writeInt(out, pcm.length);
        out.write(pcm, 0, pcm.length);
        return out.toByteArray();
    }

    private static void writeStr(ByteArrayOutputStream o, String s) {
        byte[] b = s.getBytes(StandardCharsets.US_ASCII);
        o.write(b, 0, b.length);
    }

    private static void writeInt(ByteArrayOutputStream o, int v) {
        o.write(v & 0xff); o.write((v >> 8) & 0xff); o.write((v >> 16) & 0xff); o.write((v >> 24) & 0xff);
    }

    private static void writeShort(ByteArrayOutputStream o, int v) {
        o.write(v & 0xff); o.write((v >> 8) & 0xff);
    }

    /** Același calcul ca inQuietHours din native-bridge.ts (acceptă intervale peste miezul nopții). */
    static boolean inQuietHours(String from, String to) {
        int a = parse(from), b = parse(to);
        if (a < 0 || b < 0 || a == b) return false;
        Calendar c = Calendar.getInstance();
        int t = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        return a < b ? (t >= a && t < b) : (t >= a || t < b);
    }

    private static int parse(String s) {
        if (s == null) return -1;
        String[] p = s.trim().split(":");
        if (p.length != 2) return -1;
        try {
            int h = Integer.parseInt(p[0]), m = Integer.parseInt(p[1]);
            return (h >= 0 && h < 24 && m >= 0 && m < 60) ? h * 60 + m : -1;
        } catch (NumberFormatException e) {
            return -1;
        }
    }
}
