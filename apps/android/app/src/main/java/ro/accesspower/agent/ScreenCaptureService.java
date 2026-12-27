package ro.accesspower.agent;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.view.Display;

import java.nio.ByteBuffer;

/** Ia o singură imagine a ecranului și se oprește. Nu filmează și nu păstrează nimic pe telefon. */
public class ScreenCaptureService extends Service {
    private static final String CHANNEL = "ecran";
    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private boolean finished;

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "Întreabă Aura despre ecran", NotificationManager.IMPORTANCE_LOW));
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_agent).setContentTitle("Aura se uită o clipă la ecran").build();
        startForeground(77, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        Intent data = intent == null ? null : intent.getParcelableExtra("data");
        try {
            projection = getSystemService(MediaProjectionManager.class).getMediaProjection(intent.getIntExtra("code", 0), data);
            projection.registerCallback(new MediaProjection.Callback() {
                @Override public void onStop() { finish(false); }
            }, main);
        } catch (Exception e) {
            finish(false);
            return START_NOT_STICKY;
        }
        main.postDelayed(this::capture, 700); // fereastra de permisiune se închide întâi
        main.postDelayed(() -> finish(false), 7000);
        return START_NOT_STICKY;
    }

    private void capture() {
        if (finished) return;
        try {
            Point size = new Point();
            getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY).getRealSize(size);
            reader = ImageReader.newInstance(size.x, size.y, PixelFormat.RGBA_8888, 2);
            reader.setOnImageAvailableListener(r -> {
                if (finished) return;
                try (Image i = r.acquireLatestImage()) {
                    if (i == null) return;
                    Image.Plane p = i.getPlanes()[0];
                    ByteBuffer buf = p.getBuffer();
                    int full = p.getRowStride() / p.getPixelStride();
                    Bitmap wide = Bitmap.createBitmap(full, size.y, Bitmap.Config.ARGB_8888);
                    wide.copyPixelsFromBuffer(buf);
                    Bitmap b = full == size.x ? wide : Bitmap.createBitmap(wide, 0, 0, size.x, size.y);
                    SharedInbox.screen(b);
                    finish(true);
                } catch (Exception | OutOfMemoryError e) {
                    finish(false);
                }
            }, main);
            display = projection.createVirtualDisplay("ap-ecran", size.x, size.y, getResources().getDisplayMetrics().densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, main);
        } catch (Exception e) {
            finish(false);
        }
    }

    private void finish(boolean ok) {
        if (finished) return;
        finished = true;
        main.removeCallbacksAndMessages(null);
        if (display != null) display.release();
        if (reader != null) reader.close();
        if (projection != null) projection.stop();
        ScreenAskActivity.done(ok);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
}
