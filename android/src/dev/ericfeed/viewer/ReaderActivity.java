package dev.ericfeed.viewer;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.IOException;
import java.util.Collections;
import java.util.Map;

public final class ReaderActivity extends Activity {
    private static final String PRODUCTION_URL = "https://feeder.gingernet.net/";
    private static final String LOCAL_URL = "http://127.0.0.1:4174/";
    private static final String BACKEND_SETTING = "local_backend";
    private static final int PAPER = Color.rgb(248, 247, 243);
    private SharedPreferences settings;
    private String libraryUrl;
    private Uri libraryOrigin;
    private WebView reader;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        settings = getSharedPreferences("reader", MODE_PRIVATE);
        libraryUrl = settings.getBoolean(BACKEND_SETTING, false) ? LOCAL_URL : PRODUCTION_URL;
        libraryOrigin = Uri.parse(libraryUrl);
        getWindow().setStatusBarColor(PAPER);
        getWindow().setNavigationBarColor(PAPER);
        getWindow().getDecorView().setSystemUiVisibility(
            android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        reader = new WebView(this);
        reader.setBackgroundColor(PAPER);
        WebSettings webSettings = reader.getSettings();
        webSettings.setJavaScriptEnabled(true);
        webSettings.setDomStorageEnabled(true);
        webSettings.setAllowFileAccess(false);
        webSettings.setAllowContentAccess(false);
        reader.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (isLibrary(url)) {
                    if (request.isForMainFrame() && "/android/backend".equals(url.getPath())) {
                        chooseBackend();
                        return true;
                    }
                    return false;
                }
                if (request.isForMainFrame() && request.hasGesture()
                    && ("https".equals(url.getScheme()) || "http".equals(url.getScheme()))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException error) {
                        Toast.makeText(ReaderActivity.this, "Install a browser to open the original.", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!isLibrary(url) || !"GET".equals(request.getMethod())) return null;
                String path = url.getEncodedPath();
                if (path == null) return null;
                if (request.isForMainFrame() && isReaderPage(path)) {
                    return bundled("index.html", "text/html", Collections.singletonMap(
                        "Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                            + "img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'self'"));
                }
                if (path.equals("/icon.svg")) return bundled("icon.svg", "image/svg+xml", Collections.emptyMap());
                if (path.matches("/assets/[A-Za-z0-9_.-]+")) {
                    return bundled(path.substring(1), assetType(path), Collections.emptyMap());
                }
                return null;
            }
        });
        setContentView(reader);
        if (state == null || !libraryUrl.equals(state.getString("library_url")) || reader.restoreState(state) == null) {
            reader.loadUrl(libraryUrl);
        }
    }

    private boolean isLibrary(Uri url) {
        return libraryOrigin.getScheme().equals(url.getScheme()) && libraryOrigin.getHost().equals(url.getHost())
            && (url.getPort() == libraryOrigin.getPort() || (PRODUCTION_URL.equals(libraryUrl) && url.getPort() == 443))
            && url.getUserInfo() == null;
    }

    private static boolean isReaderPage(String path) {
        return path != null && (path.equals("/") || path.equals("/continue-reading") || path.equals("/favorites")
            || path.equals("/recently-added") || path.equals("/reading-history")
            || path.matches("/publications/[^/]+") || path.startsWith("/articles/"));
    }

    private void chooseBackend() {
        boolean local = LOCAL_URL.equals(libraryUrl);
        new AlertDialog.Builder(this)
            .setTitle("Library backend")
            .setSingleChoiceItems(new String[] { "Production", "Local dev (USB)" }, local ? 1 : 0,
                (dialog, choice) -> {
                    dialog.dismiss();
                    boolean useLocal = choice == 1;
                    if (useLocal == local) return;
                    settings.edit().putBoolean(BACKEND_SETTING, useLocal).apply();
                    recreate();
                })
            .setNegativeButton("Cancel", null)
            .show();
    }

    private WebResourceResponse bundled(String path, String type, Map<String, String> headers) {
        try {
            return new WebResourceResponse(type, "UTF-8", 200, "OK", headers, getAssets().open("web/" + path));
        } catch (IOException error) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), null);
        }
    }

    private static String assetType(String path) {
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("library_url", libraryUrl);
        reader.saveState(state);
    }

    @Override
    protected void onDestroy() {
        ViewGroup parent = (ViewGroup) reader.getParent();
        if (parent != null) parent.removeView(reader);
        reader.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (reader.canGoBack()) reader.goBack();
        else super.onBackPressed();
    }
}
