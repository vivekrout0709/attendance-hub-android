package com.vivek.attendancehub;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final String TAG = "AttendanceHub";
    private static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    private static final String START_URL = APP_ORIGIN + "/assets/attendance-system-main/index.html";
    private static final String UPDATE_MANIFEST_URL =
            "https://github.com/vivekrout0709/attendance-hub-android/releases/latest/download/update.json";
    private static final int REQUEST_INSTALL_PERMISSION = 4102;

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private boolean updatePromptShown = false;
    private File pendingInstallFile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(17, 26, 41));
        getWindow().setNavigationBarColor(Color.rgb(17, 26, 41));
        getWindow().getDecorView().setSystemUiVisibility(0);

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(17, 26, 41));
        setContentView(webView);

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
                view.evaluateJavascript(
                        "(function(){window.open=function(url){window.location.href=url;return null;};})();",
                        null
                );
            }
        });

        webView.loadUrl(START_URL);
        checkForAppUpdate();
    }

    private void checkForAppUpdate() {
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(UPDATE_MANIFEST_URL).openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(15000);
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("User-Agent", "AttendanceHub-Android-Updater");
                connection.connect();

                if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("Update server returned HTTP " + connection.getResponseCode());
                }

                StringBuilder body = new StringBuilder();
                try (InputStream input = connection.getInputStream()) {
                    byte[] buffer = new byte[4096];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        body.append(new String(buffer, 0, count, java.nio.charset.StandardCharsets.UTF_8));
                    }
                }

                JSONObject manifest = new JSONObject(body.toString());
                int latestVersionCode = manifest.optInt("versionCode", 0);
                String latestVersionName = manifest.optString("versionName", "");
                String apkUrl = manifest.optString("apkUrl", "");
                String notes = manifest.optString("releaseNotes", "Bug fixes and improvements.");
                String expectedSha256 = manifest.optString("sha256", "");

                PackageInfo currentPackage = getPackageManager().getPackageInfo(getPackageName(), 0);
                long currentVersionCode = Build.VERSION.SDK_INT >= 28
                        ? currentPackage.getLongVersionCode()
                        : currentPackage.versionCode;

                if (latestVersionCode > currentVersionCode
                        && !latestVersionName.isEmpty()
                        && apkUrl.startsWith("https://github.com/")
                        && expectedSha256.matches("(?i)[0-9a-f]{64}")) {
                    runOnUiThread(() -> showUpdateDialog(latestVersionName, apkUrl, notes, expectedSha256));
                }
            } catch (Exception error) {
                Log.d(TAG, "Update check skipped: " + error.getMessage());
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "attendance-update-check").start();
    }

    private void showUpdateDialog(String versionName, String apkUrl, String notes, String expectedSha256) {
        if (isFinishing() || updatePromptShown) return;
        updatePromptShown = true;

        new AlertDialog.Builder(this)
                .setTitle("Attendance Hub update available")
                .setMessage("Version " + versionName + " is ready.\n\n" + notes
                        + "\n\nDownload and install it now?")
                .setCancelable(true)
                .setPositiveButton("Update", (dialog, which) -> downloadUpdate(apkUrl, versionName, expectedSha256))
                .setNegativeButton("Later", (dialog, which) -> updatePromptShown = false)
                .setOnCancelListener(dialog -> updatePromptShown = false)
                .show();
    }

    private void downloadUpdate(String apkUrl, String versionName, String expectedSha256) {
        ProgressDialog progress = new ProgressDialog(this);
        progress.setTitle("Downloading update");
        progress.setMessage("Downloading Attendance Hub " + versionName + "…");
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        progress.setIndeterminate(true);
        progress.setCancelable(false);
        progress.show();

        new Thread(() -> {
            HttpURLConnection connection = null;
            File apkFile = null;
            try {
                connection = (HttpURLConnection) new URL(apkUrl).openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("User-Agent", "AttendanceHub-Android-Updater");
                connection.connect();

                if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("APK download failed with HTTP " + connection.getResponseCode());
                }

                int totalBytes = connection.getContentLength();
                File updateDirectory = new File(getFilesDir(), "updates");
                if (!updateDirectory.exists() && !updateDirectory.mkdirs()) {
                    throw new IllegalStateException("Could not create update folder");
                }
                apkFile = new File(updateDirectory, "attendance-hub-update.apk");

                try (InputStream input = connection.getInputStream();
                     FileOutputStream output = new FileOutputStream(apkFile)) {
                    byte[] buffer = new byte[8192];
                    int count;
                    long downloaded = 0;
                    while ((count = input.read(buffer)) != -1) {
                        output.write(buffer, 0, count);
                        downloaded += count;
                        if (totalBytes > 0) {
                            int percent = (int) (downloaded * 100 / totalBytes);
                            runOnUiThread(() -> {
                                progress.setIndeterminate(false);
                                progress.setProgress(percent);
                            });
                        }
                    }
                    output.flush();
                }

                if (apkFile.length() < 100000) {
                    throw new IllegalStateException("Downloaded APK is unexpectedly small");
                }
                String actualSha256 = calculateSha256(apkFile);
                if (!expectedSha256.equalsIgnoreCase(actualSha256)) {
                    throw new IllegalStateException("Downloaded APK checksum does not match the release manifest.");
                }

                File finalApkFile = apkFile;
                runOnUiThread(() -> {
                    if (progress.isShowing()) progress.dismiss();
                    pendingInstallFile = finalApkFile;
                    requestInstallPermissionAndInstall();
                });
            } catch (Exception error) {
                if (apkFile != null && apkFile.exists()) apkFile.delete();
                Log.e(TAG, "Update download failed", error);
                runOnUiThread(() -> {
                    if (progress.isShowing()) progress.dismiss();
                    updatePromptShown = false;
                    new AlertDialog.Builder(this)
                            .setTitle("Update download failed")
                            .setMessage("Please check your internet connection and try again.\n\n" + error.getMessage())
                            .setPositiveButton("OK", null)
                            .show();
                });
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "attendance-update-download").start();
    }


    private String calculateSha256(File file) throws Exception {
        java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
        try (InputStream input = new java.io.FileInputStream(file)) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                digest.update(buffer, 0, count);
            }
        }
        StringBuilder hex = new StringBuilder();
        for (byte value : digest.digest()) {
            hex.append(String.format("%02x", value & 0xff));
        }
        return hex.toString();
    }

    private void requestInstallPermissionAndInstall() {
        if (pendingInstallFile == null || !pendingInstallFile.exists()) return;

        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(this)
                    .setTitle("Allow app updates")
                    .setMessage("Android needs your permission to allow Attendance Hub to open the installer. On the next screen, enable 'Allow from this source', then return here.")
                    .setNegativeButton("Cancel", (dialog, which) -> updatePromptShown = false)
                    .setPositiveButton("Open settings", (dialog, which) -> {
                        try {
                            Intent settingsIntent = new Intent(
                                    android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + getPackageName())
                            );
                            startActivityForResult(settingsIntent, REQUEST_INSTALL_PERMISSION);
                        } catch (ActivityNotFoundException error) {
                            Toast.makeText(this, "Please allow installs from this app in Android Settings.", Toast.LENGTH_LONG).show();
                        }
                    })
                    .show();
            return;
        }

        installDownloadedApk();
    }

    private void installDownloadedApk() {
        try {
            Uri apkUri = FileProvider.getUriForFile(
                    this,
                    getPackageName() + ".fileprovider",
                    pendingInstallFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(installIntent);
        } catch (Exception error) {
            Log.e(TAG, "Could not launch APK installer", error);
            updatePromptShown = false;
            Toast.makeText(this, "Could not open the Android installer: " + error.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_INSTALL_PERMISSION) {
            if (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls()) {
                installDownloadedApk();
            } else {
                updatePromptShown = false;
                Toast.makeText(this, "Update permission was not enabled.", Toast.LENGTH_LONG).show();
            }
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
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "No app available to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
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
