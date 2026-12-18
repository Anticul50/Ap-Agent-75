package ro.accesspower.agent;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import androidx.webkit.WebViewAssetLoader;

/**
 * Interfața AP Agent inclusă în APK (copiată din build-ul web în assets/ la construire).
 * Se servește de la https://appassets.androidplatform.net/, ca o pagină web obișnuită (localStorage, fetch).
 */
final class BundledUi {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String INDEX = ORIGIN + "/index.html";

    private BundledUi() {}

    static boolean present(Context ctx) {
        try {
            ctx.getAssets().open("index.html").close();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static WebViewAssetLoader loader(Context ctx) {
        return new WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(ctx))
            .build();
    }

    static WebResourceResponse intercept(WebViewAssetLoader loader, Uri url) {
        WebResourceResponse r = loader.shouldInterceptRequest(url);
        if (r == null && ORIGIN.equals(MainActivity.originOf(url.toString())) && !url.getPath().contains(".")) {
            // rută a aplicației (fără extensie): servim index.html
            r = loader.shouldInterceptRequest(Uri.parse(INDEX));
        }
        return r;
    }
}
