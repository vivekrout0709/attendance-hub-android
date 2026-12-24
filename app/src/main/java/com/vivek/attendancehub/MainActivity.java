package com.vivek.attendancehub;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import com.airbnb.lottie.LottieAnimationView;

public class MainActivity extends Activity {
    private static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    private static final String START_URL = APP_ORIGIN + "/assets/attendance-system-main/index.html";
    private static final String OFFLINE_ANIMATION = "attendance-system-main/assets/lottie/attendance-hub-offline.json";

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private FrameLayout rootLayout;
    private LinearLayout offlinePanel;
    private LottieAnimationView offlineAnimation;
    private TextView offlineStatus;
    private TextView retryButton;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean networkWasAvailable;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(10, 8, 28));
        getWindow().setNavigationBarColor(Color.rgb(10, 8, 28));
        getWindow().getDecorView().setSystemUiVisibility(0);

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.rgb(10, 8, 28));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(17, 26, 41));
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        createOfflineExperience();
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
                    runOnUiThread(() -> showOfflineExperience());
                }
            }
        });

        networkWasAvailable = hasInternetConnection();
        if (!networkWasAvailable) showOfflineExperience();
        registerNetworkMonitor();
        webView.loadUrl(START_URL);
    }

    private void createOfflineExperience() {
        offlinePanel = new LinearLayout(this);
        offlinePanel.setOrientation(LinearLayout.VERTICAL);
        offlinePanel.setGravity(Gravity.CENTER_HORIZONTAL);
        offlinePanel.setPadding(dp(28), dp(28), dp(28), dp(30));
        offlinePanel.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xFF090817, 0xFF1C1040, 0xFF0B0A20}
        ));
        offlinePanel.setVisibility(View.GONE);
        offlinePanel.setElevation(dp(24));

        TextView brand = makeText("ATTENDANCE HUB  •  OFFLINE MODE", 10, 0xFFC9A6FF, true);
        brand.setLetterSpacing(0.14f);
        brand.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams brandParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(34));
        brandParams.bottomMargin = dp(2);
        offlinePanel.addView(brand, brandParams);

        offlineAnimation = new LottieAnimationView(this);
        offlineAnimation.setAnimation(OFFLINE_ANIMATION);
        offlineAnimation.setRepeatCount(-1);
        offlineAnimation.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams animationParams = new LinearLayout.LayoutParams(dp(270), dp(245));
        animationParams.topMargin = dp(3);
        animationParams.bottomMargin = dp(4);
        offlinePanel.addView(offlineAnimation, animationParams);

        TextView title = makeText("You're offline", 28, Color.WHITE, true);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(1);
        offlinePanel.addView(title, titleParams);

        TextView message = makeText(
                "Looks like your internet took a little break.\nReconnect to load your classes and sync attendance.",
                14, 0xFFC5B9DD, false);
        message.setGravity(Gravity.CENTER);
        message.setLineSpacing(dp(4), 1.0f);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        messageParams.topMargin = dp(10);
        messageParams.bottomMargin = dp(18);
        offlinePanel.addView(message, messageParams);

        offlineStatus = makeText("●  NO INTERNET CONNECTION", 10, 0xFFFFA1C0, true);
        offlineStatus.setGravity(Gravity.CENTER);
        offlineStatus.setPadding(dp(14), dp(9), dp(14), dp(9));
        offlineStatus.setBackground(roundedBackground(0x332D193F, 0x77B85AF5, dp(30)));
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        statusParams.bottomMargin = dp(18);
        offlinePanel.addView(offlineStatus, statusParams);

        retryButton = makeText("Try again", 15, Color.WHITE, true);
        retryButton.setGravity(Gravity.CENTER);
        retryButton.setPadding(dp(18), 0, dp(18), 0);
        retryButton.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xFF9C3DF2, 0xFF7130D8}
        ));
        ((GradientDrawable) retryButton.getBackground()).setCornerRadius(dp(17));
        retryButton.setElevation(dp(5));
        retryButton.setClickable(true);
        retryButton.setFocusable(true);
        retryButton.setOnClickListener(v -> retryConnection());
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(54));
        retryParams.bottomMargin = dp(14);
        offlinePanel.addView(retryButton, retryParams);

        TextView footnote = makeText(
                "We'll reconnect automatically when your internet is back.",
                11, 0xFF9486B6, false);
        footnote.setGravity(Gravity.CENTER);
        offlinePanel.addView(footnote, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        rootLayout.addView(offlinePanel, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
    }

    private TextView makeText(String value, int sizeSp, int color, boolean bold) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextSize(sizeSp);
        text.setTextColor(color);
        text.setIncludeFontPadding(false);
        if (bold) text.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return text;
    }

    private GradientDrawable roundedBackground(int fill, int stroke, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(radius);
        drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private boolean hasInternetConnection() {
        if (connectivityManager == null) {
            connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        }
        if (connectivityManager == null) return false;
        android.net.Network activeNetwork = connectivityManager.getActiveNetwork();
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
            // The manual Retry action remains available if the system blocks callback registration.
        }
    }

    private void refreshNetworkState() {
        runOnUiThread(() -> {
            boolean online = hasInternetConnection();
            if (!online) {
                networkWasAvailable = false;
                showOfflineExperience();
                return;
            }

            boolean connectionRestored = !networkWasAvailable;
            networkWasAvailable = true;
            hideOfflineExperience();
            if (connectionRestored && webView != null) {
                webView.reload();
            }
        });
    }

    private void showOfflineExperience() {
        if (offlinePanel == null) return;
        offlinePanel.setVisibility(View.VISIBLE);
        if (offlineAnimation != null && !offlineAnimation.isAnimating()) {
            offlineAnimation.playAnimation();
        }
        if (offlineStatus != null) offlineStatus.setText("●  NO INTERNET CONNECTION");
    }

    private void hideOfflineExperience() {
        if (offlinePanel != null) offlinePanel.setVisibility(View.GONE);
        if (offlineAnimation != null) offlineAnimation.cancelAnimation();
    }

    private void retryConnection() {
        if (hasInternetConnection()) {
            networkWasAvailable = true;
            hideOfflineExperience();
            if (webView != null) webView.reload();
        } else {
            if (offlineStatus != null) offlineStatus.setText("●  STILL OFFLINE  •  CHECK WI-FI OR MOBILE DATA");
            if (retryButton != null) retryButton.setText("Try again");
        }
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
            // Firebase, Lottie, and other HTTPS resources stay inside the WebView.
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
        if (offlinePanel != null && offlinePanel.getVisibility() == View.VISIBLE) {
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
