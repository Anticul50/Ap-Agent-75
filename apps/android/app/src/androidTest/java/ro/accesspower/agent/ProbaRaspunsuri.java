package ro.accesspower.agent;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Proba răspunsurilor din notificări, pe un Android adevărat (rulată de scripts/android-proba.sh). Nu intră în aplicație. */
public class ProbaRaspunsuri extends Instrumentation {
    @Override
    public void onCreate(Bundle args) {
        super.onCreate(args);
        maini = args != null && "maini".equals(args.getString("proba"));
        start();
    }

    private boolean maini;

    @Override
    public void onStart() {
        if (maini) { finish(Activity.RESULT_OK, ProbaMaini.run(getTargetContext())); return; }
        Bundle out = new Bundle();
        try {
            Context c = getTargetContext();
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.cancelAll();
            LockReplies.take(c);

            LockReplies.show(c, "confirm", "abc", "Aura așteaptă „da”", "trimit un e-mail");
            Notification n = find(nm);
            check(n.actions.length == 3 && "Da".contentEquals(n.actions[0].title), "cele trei butoane");
            check(android.os.Build.VERSION.SDK_INT < 31 || n.actions[0].isAuthenticationRequired(), "„Da” cere deblocarea");
            check(!n.publicVersion.extras.toString().contains("e-mail"), "conținutul e ascuns pe ecranul blocat");
            n.actions[0].actionIntent.send();
            check(wait(c).contains("\"op\":\"yes\"") && last.contains("\"id\":\"abc\""), "„Da” ajunge la Aura: " + last);

            SystemClock.sleep(1500); // „Bine, fac acum” ia locul întrebării
            nm.cancelAll();
            SystemClock.sleep(1500);
            LockReplies.show(c, "answer", "def", "Aura", "Ai două întâlniri.");
            Notification.Action a = find(nm).actions[0];
            Intent fill = new Intent();
            Bundle typed = new Bundle();
            typed.putCharSequence(a.getRemoteInputs()[0].getResultKey(), "mută prima");
            RemoteInput.addResultsToIntent(a.getRemoteInputs(), fill, typed);
            a.actionIntent.send(c, 0, fill);
            check(wait(c).contains("mută prima"), "textul scris ajunge la Aura: " + last);
            SystemClock.sleep(1500);
            nm.cancelAll();
            SystemClock.sleep(1500);

            // Un memento care sună, cu „Amână” și „Gata”.
            MainActivity.inForeground = false;
            Intent rem = new Intent(c, ReminderReceiver.class).putExtra("id", "m1").putExtra("title", "Sună clientul").putExtra("repeat", "once");
            new ReminderReceiver().onReceive(c, rem);
            Notification r = find(nm);
            check(r.actions.length == 2 && r.actions[1].title.toString().startsWith("Amână"), "butoanele de la memento");
            r.actions[1].actionIntent.send();
            SystemClock.sleep(1500);
            check(nm.getActiveNotifications().length == 0, "„Amână” închide notificarea");
            check("[]".equals(LockReplies.take(c)), "„Amână” rămâne pe telefon");
            new ReminderReceiver().onReceive(c, rem);
            find(nm).actions[0].actionIntent.send();
            check(wait(c).contains("\"op\":\"done\""), "„Gata” ajunge la Aura: " + last);

            SystemClock.sleep(1500);
            nm.cancelAll();
            SystemClock.sleep(1500);
            // Răspuns la mesajul altei aplicații, prin căsuța ei.
            CountDownLatch got = new CountDownLatch(1);
            String[] text = {""};
            BroadcastReceiver other = new BroadcastReceiver() {
                @Override public void onReceive(Context x, Intent i) {
                    Bundle b = RemoteInput.getResultsFromIntent(i);
                    text[0] = b == null ? "" : String.valueOf(b.getCharSequence("raspuns"));
                    got.countDown();
                }
            };
            c.registerReceiver(other, new IntentFilter("proba.RASPUNS"), Context.RECEIVER_NOT_EXPORTED);
            PendingIntent p = PendingIntent.getBroadcast(c, 9, new Intent("proba.RASPUNS").setPackage(c.getPackageName()), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            nm.createNotificationChannel(new NotificationChannel("proba", "proba", NotificationManager.IMPORTANCE_LOW));
            nm.notify(5, new Notification.Builder(c, "proba").setSmallIcon(R.drawable.ic_agent).setContentTitle("Ion").setContentText("Unde ești?")
                    .addAction(new Notification.Action.Builder(null, "Răspunde", p).addRemoteInput(new RemoteInput.Builder("raspuns").build()).build()).build());
            find(nm);
            StatusBarNotification sbn = nm.getActiveNotifications()[0];
            check(LockReplies.remember(sbn), "recunoaște căsuța „Răspunde”");
            check("".equals(LockReplies.answer(c, sbn.getKey(), "Ajung acum")), "răspunsul pleacă");
            check(got.await(10, TimeUnit.SECONDS) && "Ajung acum".equals(text[0]), "textul ajunge la aplicația ei: " + text[0]);
            check(!LockReplies.answer(c, "alta", "x").isEmpty(), "spune când nu poate");
            nm.cancelAll();
            out.putString("rezultat", "RASPUNSURI-OK");
            finish(Activity.RESULT_OK, out);
        } catch (Throwable e) {
            out.putString("rezultat", "RASPUNSURI-EROARE: " + e + " la rândul " + line(e));
            finish(Activity.RESULT_CANCELED, out);
        }
    }

    private static String line(Throwable e) {
        for (StackTraceElement x : e.getStackTrace()) if (x.getClassName().endsWith("ProbaRaspunsuri") && "onStart".equals(x.getMethodName())) return String.valueOf(x.getLineNumber());
        return "?";
    }

    private String last = "";

    private String wait(Context c) {
        for (int i = 0; i < 40; i++) {
            last = LockReplies.take(c);
            if (!"[]".equals(last)) return last;
            SystemClock.sleep(250);
        }
        return last;
    }

    private static Notification find(NotificationManager nm) {
        for (int i = 0; i < 40; i++) {
            StatusBarNotification[] s = nm.getActiveNotifications();
            for (StatusBarNotification x : s) if (x.getNotification().actions != null) return x.getNotification(); // confirmarea de dinainte nu are butoane
            SystemClock.sleep(250);
        }
        throw new IllegalStateException("notificarea nu a apărut");
    }

    private static void check(boolean ok, String what) {
        if (!ok) throw new IllegalStateException("nu merge: " + what);
    }
}
