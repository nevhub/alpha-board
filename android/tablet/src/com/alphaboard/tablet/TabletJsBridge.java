package com.alphaboard.tablet;

import android.webkit.JavascriptInterface;

public class TabletJsBridge {
    private final MainActivity activity;
    private final TabletUpdater updater;

    TabletJsBridge(MainActivity activity, TabletUpdater updater) {
        this.activity = activity;
        this.updater = updater;
    }

    @JavascriptInterface
    public String getVersion() {
        return updater.currentVersion();
    }

    @JavascriptInterface
    public String getUpdateState() {
        return updater.snapshotJson();
    }

    @JavascriptInterface
    public boolean getAutoCheck() {
        return updater.autoCheck();
    }

    @JavascriptInterface
    public boolean getAutoDownload() {
        return updater.autoDownload();
    }

    @JavascriptInterface
    public void setAutoCheck(boolean enabled) {
        updater.setAutoCheck(enabled);
    }

    @JavascriptInterface
    public void setAutoDownload(boolean enabled) {
        updater.setAutoDownload(enabled);
    }

    @JavascriptInterface
    public boolean canInstallPackages() {
        return updater.canInstallPackages();
    }

    @JavascriptInterface
    public void checkUpdate() {
        updater.check(updater.autoDownload());
    }

    @JavascriptInterface
    public void downloadUpdate() {
        updater.download();
    }

    @JavascriptInterface
    public void installUpdate() {
        activity.runOnUiThread(new InstallJob(updater));
    }

    @JavascriptInterface
    public void openInstallPermissionSettings() {
        activity.runOnUiThread(new SettingsJob(updater));
    }

    @JavascriptInterface
    public void setKeepScreenOn(boolean keepOn) {
        activity.setKeepScreenOn(keepOn);
    }

    @JavascriptInterface
    public boolean getKeepScreenOn() {
        return activity.keepScreenOn();
    }

    static final class InstallJob implements Runnable {
        private final TabletUpdater updater;

        InstallJob(TabletUpdater updater) {
            this.updater = updater;
        }

        @Override
        public void run() {
            updater.requestInstall();
        }
    }

    static final class SettingsJob implements Runnable {
        private final TabletUpdater updater;

        SettingsJob(TabletUpdater updater) {
            this.updater = updater;
        }

        @Override
        public void run() {
            updater.openInstallSettings();
        }
    }
}
