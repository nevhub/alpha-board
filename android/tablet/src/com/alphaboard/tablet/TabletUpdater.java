package com.alphaboard.tablet;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import org.json.JSONObject;

final class TabletUpdater {
    private static final String PREFS = "alpha-board-tablet-updates";
    private static final String INSTALL_HELP =
        "A sideloaded app cannot install an update silently. Allow installs from Alpha Board, then confirm the Android install screen.";

    private final Activity activity;
    private final WebView webView;
    private final SharedPreferences prefs;
    private final String currentVersion;
    private final Object lock = new Object();

    private boolean busy;
    private boolean waitingForInstallPermission;
    private String state = "idle";
    private String latestVersion = "";
    private String notes = "";
    private String message = "";
    private String assetName = "";
    private String downloadedPath = "";
    private String htmlUrl = "";
    private String expectedSha256 = "";
    private String downloadUrl = "";
    private int progress;

    TabletUpdater(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.prefs = activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
        this.currentVersion = readInstalledVersion(activity);
    }

    String currentVersion() {
        return currentVersion;
    }

    boolean autoCheck() {
        return prefs.getBoolean("autoCheck", true);
    }

    boolean autoDownload() {
        return prefs.getBoolean("autoDownload", true);
    }

    void setAutoCheck(boolean enabled) {
        prefs.edit().putBoolean("autoCheck", enabled).apply();
    }

    void setAutoDownload(boolean enabled) {
        prefs.edit().putBoolean("autoDownload", enabled).apply();
    }

    boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT < 26) return true;
        return activity.getPackageManager().canRequestPackageInstalls();
    }

    String snapshotJson() {
        synchronized (lock) {
            try {
                JSONObject json = new JSONObject();
                json.put("currentVersion", currentVersion);
                json.put("state", state);
                json.put("latestVersion", latestVersion);
                json.put("notes", notes);
                json.put("message", message);
                json.put("assetName", assetName);
                json.put("downloadedPath", downloadedPath);
                json.put("progress", progress);
                json.put("htmlUrl", htmlUrl);
                json.put("repo", TabletUpdateFeed.REPO);
                json.put("canInstallPackages", canInstallPackages());
                json.put("needsInstallPermission", !canInstallPackages());
                return json.toString();
            } catch (Exception err) {
                return "{}";
            }
        }
    }

    void checkOnStart() {
        if (autoCheck()) check(autoDownload());
    }

    void check(final boolean downloadAfter) {
        synchronized (lock) {
            if (busy) return;
            busy = true;
        }
        setState("checking", "Checking nevhub/alpha-board for a newer tablet APK.", 0, "");
        new Thread(new CheckJob(this, downloadAfter), "alpha-board-tablet-check").start();
    }

    void download() {
        synchronized (lock) {
            if (busy) return;
            if (assetName.isEmpty() || downloadUrl.isEmpty()) {
                busy = false;
                check(true);
                return;
            }
            busy = true;
        }
        final String name;
        final String url;
        final String sha;
        synchronized (lock) {
            name = assetName;
            url = downloadUrl;
            sha = expectedSha256;
        }
        setState("downloading", "Downloading " + name + " from the GitHub repo.", 0, "");
        new Thread(new DownloadJob(this, name, url, sha), "alpha-board-tablet-download").start();
    }

    void requestInstall() {
        File apk;
        synchronized (lock) {
            apk = downloadedPath.isEmpty() ? null : new File(downloadedPath);
        }
        if (apk == null || !apk.isFile()) {
            setState("error", "Download the newer tablet APK before installing.", 0, "");
            return;
        }
        if (!canInstallPackages()) {
            waitingForInstallPermission = true;
            setState(
                "ready",
                "Allow installs from this app. Open Android Settings, turn on Allow from this source for Alpha Board, then tap Install update again. "
                    + INSTALL_HELP,
                100,
                apk.getAbsolutePath()
            );
            openInstallSettings();
            return;
        }
        launchInstaller(apk);
    }

    void onResume() {
        if (!waitingForInstallPermission) return;
        if (!canInstallPackages()) {
            setState(
                "ready",
                "Alpha Board still cannot install packages. Allow installs from this app, then tap Install update. " + INSTALL_HELP,
                100,
                downloadedPath
            );
            return;
        }
        waitingForInstallPermission = false;
        File apk = downloadedPath.isEmpty() ? null : new File(downloadedPath);
        if (apk != null && apk.isFile()) launchInstaller(apk);
    }

    void openInstallSettings() {
        if (Build.VERSION.SDK_INT < 26) return;
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
        intent.setData(Uri.parse("package:" + activity.getPackageName()));
        activity.startActivity(intent);
    }

    private void launchInstaller(File apk) {
        Uri uri = Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + apk.getName());
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        setState(
            "installing",
            "Confirm the Android install screen to replace this tablet APK. Alpha Board cannot install the update silently.",
            100,
            apk.getAbsolutePath()
        );
        activity.startActivity(intent);
    }

    private JSONObject fetchJson(String url) throws Exception {
        HttpURLConnection connection = open(url, "application/vnd.github+json");
        int status = connection.getResponseCode();
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        String body = readFully(stream);
        connection.disconnect();
        if (status < 200 || status >= 300) throw new Exception(TabletUpdateFeed.accessError(status));
        return new JSONObject(body);
    }

    private void downloadToFile(String url, File dest) throws Exception {
        HttpURLConnection connection = open(url, "application/octet-stream");
        int status = connection.getResponseCode();
        if (status < 200 || status >= 300) {
            connection.disconnect();
            throw new Exception(TabletUpdateFeed.accessError(status));
        }
        int total = connection.getContentLength();
        InputStream input = connection.getInputStream();
        FileOutputStream output = new FileOutputStream(dest);
        try {
            byte[] buffer = new byte[8192];
            int read;
            int received = 0;
            int lastProgress = -1;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                received += read;
                int next = total > 0 ? Math.min(99, Math.round((received * 100f) / total)) : 0;
                if (next != lastProgress) {
                    lastProgress = next;
                    setState("downloading", "Downloading " + assetName + " (" + next + "%).", next, "");
                }
            }
        } finally {
            output.close();
            input.close();
            connection.disconnect();
        }
    }

    private HttpURLConnection open(String startUrl, String accept) throws Exception {
        String current = startUrl;
        for (int hop = 0; hop < 6; hop += 1) {
            if (!TabletUpdateFeed.isAllowedUpdateUrl(current)) {
                throw new Exception("Refusing to contact an update address that is not the Alpha Board GitHub repo.");
            }
            HttpURLConnection connection = (HttpURLConnection) new URL(current).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(30000);
            connection.setRequestProperty("Accept", accept);
            connection.setRequestProperty("User-Agent", "Alpha-Board-Tablet");
            connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) {
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new Exception("GitHub redirected the update request without a destination.");
                }
                current = new URL(new URL(current), location).toString();
                continue;
            }
            return connection;
        }
        throw new Exception("GitHub redirected the update request too many times.");
    }

    private void setState(String nextState, String nextMessage, int nextProgress, String path) {
        synchronized (lock) {
            state = nextState;
            message = nextMessage;
            progress = nextProgress;
            if (path != null) downloadedPath = path;
        }
        notifyPage();
    }

    private void notifyPage() {
        activity.runOnUiThread(new NotifyJob(webView));
    }

    private static String readInstalledVersion(Activity activity) {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            if (info.versionName != null && !info.versionName.isEmpty()) return info.versionName;
        } catch (PackageManager.NameNotFoundException ignored) {
        }
        return "";
    }

    private static String readFully(InputStream stream) throws Exception {
        if (stream == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int read;
        while ((read = stream.read(buffer)) != -1) out.write(buffer, 0, read);
        stream.close();
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private static String sha256File(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        FileInputStream input = new FileInputStream(file);
        try {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read);
        } finally {
            input.close();
        }
        byte[] hash = digest.digest();
        StringBuilder hex = new StringBuilder();
        for (byte value : hash) hex.append(String.format(Locale.US, "%02x", value));
        return hex.toString();
    }

    static final class CheckJob implements Runnable {
        private final TabletUpdater updater;
        private final boolean downloadAfter;

        CheckJob(TabletUpdater updater, boolean downloadAfter) {
            this.updater = updater;
            this.downloadAfter = downloadAfter;
        }

        @Override
        public void run() {
            boolean startDownload = false;
            try {
                JSONObject release = updater.fetchJson(TabletUpdateFeed.LATEST_RELEASE_URL);
                String version = TabletUpdateFeed.normalizeVersion(release.optString("tag_name", release.optString("name", "")));
                if (version.isEmpty()) throw new Exception("The latest GitHub release has no version number.");
                JSONObject asset = TabletUpdateFeed.selectTabletAsset(release.optJSONArray("assets"));
                synchronized (updater.lock) {
                    updater.latestVersion = version;
                    updater.notes = release.optString("body", "");
                    updater.htmlUrl = release.optString("html_url", "");
                }
                if (!TabletUpdateFeed.isNewerVersion(version, updater.currentVersion)) {
                    updater.setState("current", "Alpha Board tablet " + updater.currentVersion + " is the latest release.", 0, "");
                    return;
                }
                if (asset == null) {
                    throw new Exception("Release " + version + " has no Alpha-Board-Tablet APK.");
                }
                synchronized (updater.lock) {
                    updater.assetName = asset.optString("name", "");
                    updater.expectedSha256 = TabletUpdateFeed.expectedSha256(asset, updater.notes);
                    updater.downloadUrl = asset.optString("browser_download_url", asset.optString("url", ""));
                }
                String available = "Alpha Board tablet " + version + " is available from the GitHub repo.";
                if (updater.expectedSha256.isEmpty()) {
                    available += " This release did not publish a SHA-256 checksum.";
                }
                updater.setState("available", available, 0, "");
                startDownload = downloadAfter;
            } catch (Exception err) {
                updater.setState("error", err.getMessage() == null ? "Update check failed." : err.getMessage(), 0, "");
            } finally {
                synchronized (updater.lock) { updater.busy = false; }
                updater.notifyPage();
                if (startDownload) updater.download();
            }
        }
    }

    static final class DownloadJob implements Runnable {
        private final TabletUpdater updater;
        private final String name;
        private final String url;
        private final String sha;

        DownloadJob(TabletUpdater updater, String name, String url, String sha) {
            this.updater = updater;
            this.name = name;
            this.url = url;
            this.sha = sha;
        }

        @Override
        public void run() {
            File dir = new File(updater.activity.getCacheDir(), "updates");
            File dest = new File(dir, name);
            File partial = new File(dir, name + ".part");
            try {
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Could not create the update folder.");
                updater.downloadToFile(url, partial);
                String actual = sha256File(partial);
                if (!sha.isEmpty() && !sha.equalsIgnoreCase(actual)) {
                    partial.delete();
                    throw new Exception("The downloaded update did not match the GitHub SHA-256 checksum.");
                }
                if (dest.exists() && !dest.delete()) throw new Exception("Could not replace the previous update file.");
                if (!partial.renameTo(dest)) throw new Exception("Could not save the downloaded APK.");
                String ready = "Alpha Board tablet " + updater.latestVersion + " is downloaded. Tap Install update, then confirm the Android install screen. "
                    + INSTALL_HELP;
                if (sha.isEmpty()) {
                    ready += " This release did not publish a SHA-256 checksum.";
                } else {
                    ready = "SHA-256 matched. " + ready;
                }
                updater.setState("ready", ready, 100, dest.getAbsolutePath());
            } catch (Exception err) {
                partial.delete();
                updater.setState("error", err.getMessage() == null ? "Update download failed." : err.getMessage(), 0, "");
            } finally {
                synchronized (updater.lock) { updater.busy = false; }
                updater.notifyPage();
            }
        }
    }

    static final class NotifyJob implements Runnable {
        private final WebView webView;

        NotifyJob(WebView webView) {
            this.webView = webView;
        }

        @Override
        public void run() {
            webView.evaluateJavascript(
                "window.alphaBoard && window.alphaBoard.tablet && window.alphaBoard.tablet.onNativeUpdate && window.alphaBoard.tablet.onNativeUpdate()",
                null
            );
        }
    }
}
