package com.familybarry.app;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Family Barry est affichée à l'écran : elle gère elle-même la sonnerie des appels. */
    static volatile boolean visible = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FamilyCallPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        CallNotifier.ensureChannels(this);
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        visible = true;
    }

    @Override
    public void onPause() {
        visible = false;
        super.onPause();
    }

    /** Ouverture depuis une notification : décrocher un appel ou afficher la page concernée. */
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String path = intent.getStringExtra(CallNotifier.EXTRA_OPEN_PATH);
        if (path == null || !path.startsWith("/")) return;
        intent.removeExtra(CallNotifier.EXTRA_OPEN_PATH);
        String answerCall = intent.getStringExtra(CallNotifier.EXTRA_ANSWER_CALL);
        if (answerCall != null) {
            CallNotifier.stopRinging(this, answerCall);
            KeyguardManager km = getSystemService(KeyguardManager.class);
            if (km != null && km.isKeyguardLocked()) km.requestDismissKeyguard(this, null);
        }
        if (getBridge() == null) return;
        WebView web = getBridge().getWebView();
        String url = CallNotifier.BASE_URL + path;
        web.post(() -> web.loadUrl(url));
    }
}
