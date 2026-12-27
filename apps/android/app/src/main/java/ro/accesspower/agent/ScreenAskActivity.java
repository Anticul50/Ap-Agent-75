package ro.accesspower.agent;

import android.app.Activity;
import android.content.Intent;
import android.media.projection.MediaProjectionConfig;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

/** Fereastră transparentă: cere voie pentru o singură privire la ecran, o ia, apoi deschide Aura cu ea. */
public class ScreenAskActivity extends Activity {
    private static final int REQ = 21;
    private static ScreenAskActivity current;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        if (state != null) return;
        MediaProjectionManager m = getSystemService(MediaProjectionManager.class);
        // Tot ecranul, direct: altfel Android 14+ propune „o singură aplicație” și cere s-o alegi din listă.
        startActivityForResult(Build.VERSION.SDK_INT >= 34 ? m.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay()) : m.createScreenCaptureIntent(), REQ);
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req != REQ || result != RESULT_OK || data == null) {
            finish();
            return;
        }
        startForegroundService(new Intent(this, ScreenCaptureService.class).putExtra("code", result).putExtra("data", data));
    }

    /** Serviciul a terminat. Fereastra asta e încă pe ecran, deci are voie să deschidă aplicația. */
    static void done(boolean ok) {
        ScreenAskActivity a = current;
        if (a == null) return;
        a.runOnUiThread(() -> {
            if (ok) a.startActivity(new Intent(a, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            else Toast.makeText(a, "Nu am putut vedea ecranul. Unele aplicații, ca băncile, nu permit.", Toast.LENGTH_LONG).show();
            a.finish();
        });
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        super.onDestroy();
    }
}
