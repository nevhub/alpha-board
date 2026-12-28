package com.alphaboard.tablet;

import android.webkit.WebView;
import android.webkit.WebViewClient;

final class TabletPageClient extends WebViewClient {
    @Override
    public void onPageFinished(WebView view, String url) {
        view.evaluateJavascript(
            "window.alphaBoard && window.alphaBoard.tablet && window.alphaBoard.tablet.onNativeUpdate && window.alphaBoard.tablet.onNativeUpdate()",
            null
        );
    }
}
