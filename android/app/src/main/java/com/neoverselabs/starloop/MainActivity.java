package com.neoverselabs.starloop;

import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static long lastRecovery = -60_000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(StarMediaPlugin.class);
        super.onCreate(savedInstanceState);
        // On phones short of memory Android may stop the web engine. Without this the whole app would vanish;
        // instead the screen is rebuilt (but not over and over if it keeps failing).
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                long now = SystemClock.elapsedRealtime();
                if (now - lastRecovery < 3_000) return false;
                lastRecovery = now;
                webView.post(MainActivity.this::recreate);
                return true;
            }
        });
        EdgeToEdge.enable(this);
        View decor = getWindow().getDecorView();
        int systemBars = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
        int keyboard = WindowInsetsCompat.Type.ime();
        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
            Insets bars = insets.getInsetsIgnoringVisibility(systemBars);
            Insets ime = insets.getInsets(keyboard);
            view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(systemBars, Insets.NONE)
                .setInsetsIgnoringVisibility(systemBars, Insets.NONE)
                .setInsets(keyboard, Insets.NONE)
                .setVisible(keyboard, false)
                .build();
        });
        ViewCompat.requestApplyInsets(decor);
    }
}
