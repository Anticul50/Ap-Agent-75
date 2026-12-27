package ro.accesspower.agent;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Sună un memento: notificare (dacă aplicația nu e deschisă) și programează următoarea apariție. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String title = intent.getStringExtra("title");
        if (!MainActivity.inForeground) {
            // Cu aplicația deschisă, memento-ul apare în interfață; altfel, notificare.
            ReminderScheduler.ensureChannel(ctx);
            PendingIntent open = PendingIntent.getActivity(ctx, 4, new Intent(ctx, MainActivity.class),
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            int note = String.valueOf(intent.getStringExtra("id")).hashCode();
            Notification.Builder b = new Notification.Builder(ctx, ReminderScheduler.CHANNEL)
                    .setSmallIcon(R.drawable.ic_agent)
                    .setContentTitle("Memento")
                    .setContentText(title == null ? "Memento AP Agent" : title)
                    .setStyle(new Notification.BigTextStyle().bigText(title))
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setAutoCancel(true)
                    .setContentIntent(open);
            LockReplies.addReminderActions(ctx, b, intent, note);
            ctx.getSystemService(NotificationManager.class).notify(note, b.build());
        }
        ReminderScheduler.scheduleNext(ctx, intent);
    }
}
