package com.alphaboard.tablet;

import android.app.Activity;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;

public class MainActivity extends Activity {
    static final String TABLET_PAGE = "file:///android_asset/www/index.html";
    private static final String PREFS = "alpha-board-tablet";

    private WebView webView;
    private TabletUpdater updater;
    private boolean keepScreenOn = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        keepScreenOn = prefs().getBoolean("keepScreenOn", true);
        applyKeepScreenOn();
        webView = new WebView(this);
        webView.setWebViewClient(new TabletPageClient());
        webView.setWebChromeClient(new WebChromeClient());
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        updater = new TabletUpdater(this, webView);
        webView.addJavascriptInterface(new TabletJsBridge(this, updater), "AlphaBoardAndroid");
        webView.loadUrl(TABLET_PAGE);
        setContentView(webView);
        updater.checkOnStart();
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyKeepScreenOn();
        if (updater != null) updater.onResume();
    }

    void setKeepScreenOn(boolean keepOn) {
        keepScreenOn = keepOn;
        prefs().edit().putBoolean("keepScreenOn", keepOn).apply();
        runOnUiThread(new ApplyKeepScreenOnJob(this));
    }

    boolean keepScreenOn() {
        return keepScreenOn;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private void applyKeepScreenOn() {
        if (keepScreenOn) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    static final class ApplyKeepScreenOnJob implements Runnable {
        private final MainActivity activity;

        ApplyKeepScreenOnJob(MainActivity activity) {
            this.activity = activity;
        }

        @Override
        public void run() {
            activity.applyKeepScreenOn();
        }
    }
}
