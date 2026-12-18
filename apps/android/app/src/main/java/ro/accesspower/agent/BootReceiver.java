package ro.accesspower.agent;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** După repornirea telefonului (sau o actualizare a aplicației), memento-urile se reprogramează. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            ReminderScheduler.scheduleAll(ctx);
            if (ctx.getSharedPreferences("ap_agent", Context.MODE_PRIVATE).getBoolean("team_bg", true)) TeamJobService.schedule(ctx);
        }
    }
}
