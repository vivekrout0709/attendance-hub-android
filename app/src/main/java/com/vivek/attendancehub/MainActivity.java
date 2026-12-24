package com.vivek.attendancehub;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.Toast;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import com.airbnb.lottie.LottieAnimationView;
import com.airbnb.lottie.LottieDrawable;

public class MainActivity extends Activity {
    private static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    private static final String START_URL = APP_ORIGIN + "/assets/attendance-system-main/index.html";
    private static final String OFFLINE_ANIMATION = "attendance-system-main/assets/lottie/offline.json";
    private static final int BACKGROUND_COLOR = Color.rgb(8, 8, 23);

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private FrameLayout rootLayout;
    private FrameLayout offlineOverlay;
    private LottieAnimationView offlineAnimation;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean networkWasAvailable;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(BACKGROUND_COLOR);
        getWindow().setNavigationBarColor(BACKGROUND_COLOR);
        getWindow().getDecorView().setSystemUiVisibility(0);

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(BACKGROUND_COLOR);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(17, 26, 41));
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        createOfflineOverlay();
        setContentView(rootLayout);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                // Keep support links that use window.open() working in the Android WebView.
                view.evaluateJavascript(
                        "(function(){window.open=function(url){window.location.href=url;return null;};})();",
                        null
                );
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame() && !hasInternetConnection()) {
                    runOnUiThread(() -> {
                        networkWasAvailable = false;
                        showOfflineAnimationOnly();
                    });
                }
            }
        });

        networkWasAvailable = hasInternetConnection();
        if (!networkWasAvailable) showOfflineAnimationOnly();
        registerNetworkMonitor();
        webView.loadUrl(START_URL);
    }

    private void createOfflineOverlay() {
        offlineOverlay = new FrameLayout(this);
        offlineOverlay.setBackgroundColor(BACKGROUND_COLOR);
        offlineOverlay.setVisibility(View.GONE);
        offlineOverlay.setElevation(dp(24));

        offlineAnimation = new LottieAnimationView(this);
        offlineAnimation.setAnimation(OFFLINE_ANIMATION);
        offlineAnimation.setRepeatCount(LottieDrawable.INFINITE);
        offlineAnimation.setScaleType(ImageView.ScaleType.FIT_CENTER);

        offlineOverlay.addView(offlineAnimation, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // The offline view intentionally contains only offline.json: no text, buttons or extra UI.
        rootLayout.addView(offlineOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
    }

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private boolean hasInternetConnection() {
        if (connectivityManager == null) {
            connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        }
        if (connectivityManager == null) return false;

        Network activeNetwork = connectivityManager.getActiveNetwork();
        if (activeNetwork == null) return false;

        NetworkCapabilities capabilities = connectivityManager.getNetworkCapabilities(activeNetwork);
        return capabilities != null
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private void registerNetworkMonitor() {
        connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (connectivityManager == null) return;

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                refreshNetworkState();
            }

            @Override
            public void onLost(Network network) {
                refreshNetworkState();
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities networkCapabilities) {
                refreshNetworkState();
            }
        };

        try {
            connectivityManager.registerDefaultNetworkCallback(networkCallback);
        } catch (RuntimeException exception) {
            // The offline.json overlay remains available if callback registration is blocked.
        }
    }

    private void refreshNetworkState() {
        runOnUiThread(() -> {
            boolean online = hasInternetConnection();
            if (!online) {
                networkWasAvailable = false;
                showOfflineAnimationOnly();
                return;
            }

            boolean connectionRestored = !networkWasAvailable;
            networkWasAvailable = true;
            hideOfflineAnimation();

            // Reload only after connectivity returns so failed Firebase/module requests can retry.
            // WebView DOM storage and Firebase browserLocalPersistence are deliberately preserved.
            if (connectionRestored && webView != null) {
                webView.post(() -> {
                    if (webView.getUrl() == null) webView.loadUrl(START_URL);
                    else webView.reload();
                });
            }
        });
    }

    private void showOfflineAnimationOnly() {
        if (offlineOverlay == null) return;
        offlineOverlay.setVisibility(View.VISIBLE);
        if (offlineAnimation != null && !offlineAnimation.isAnimating()) {
            offlineAnimation.playAnimation();
        }
    }

    private void hideOfflineAnimation() {
        if (offlineOverlay != null) offlineOverlay.setVisibility(View.GONE);
        if (offlineAnimation != null) offlineAnimation.cancelAnimation();
    }

    private boolean handleNavigation(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();

        if ("https".equals(scheme) && "appassets.androidplatform.net".equals(host)) {
            return false;
        }

        if ("https".equals(scheme) || "http".equals(scheme)) {
            if (host.equals("wa.me") || host.endsWith(".whatsapp.com") || host.equals("whatsapp.com")) {
                openExternal(uri);
                return true;
            }
            // Firebase and other HTTPS resources stay inside the WebView.
            return false;
        }

        if (scheme.equals("mailto") || scheme.equals("tel") || scheme.equals("sms")
                || scheme.equals("intent") || scheme.equals("whatsapp")) {
            openExternal(uri);
            return true;
        }

        return true;
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "No app available to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (offlineOverlay != null && offlineOverlay.getVisibility() == View.VISIBLE) {
            super.onBackPressed();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!hasInternetConnection()) {
            networkWasAvailable = false;
            showOfflineAnimationOnly();
        } else if (offlineOverlay != null && offlineOverlay.getVisibility() == View.VISIBLE) {
            refreshNetworkState();
        }
    }

    @Override
    protected void onPause() {
        if (offlineAnimation != null && offlineAnimation.isAnimating()) {
            offlineAnimation.pauseAnimation();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (RuntimeException ignored) {
                // Callback may already have been unregistered by the platform.
            }
        }
        if (offlineAnimation != null) offlineAnimation.cancelAnimation();
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
