package com.familybarry.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Bouton « Refuser » de la notification d'appel. */
public class CallActionReceiver extends BroadcastReceiver {

    static final String ACTION_DECLINE = "com.familybarry.app.DECLINE";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_DECLINE.equals(intent.getAction())) return;
        PendingResult pending = goAsync();
        decline(context.getApplicationContext(), intent.getStringExtra(CallNotifier.EXTRA_CALL_ID), intent.getStringExtra(CallNotifier.EXTRA_TOKEN), pending);
    }

    static void decline(Context ctx, String callId, String token) {
        decline(ctx, callId, token, null);
    }

    /** Arrête la sonnerie et prévient le serveur : l'appelant voit « Appel refusé ». */
    private static void decline(Context ctx, String callId, String token, PendingResult pending) {
        CallNotifier.stopRinging(ctx, callId);
        new Thread(() -> {
            try {
                if (callId != null && token != null && !token.isEmpty()) {
                    HttpURLConnection c = (HttpURLConnection) new URL(CallNotifier.BASE_URL + "/api/native/decline").openConnection();
                    c.setRequestMethod("POST");
                    c.setConnectTimeout(10_000);
                    c.setReadTimeout(10_000);
                    c.setDoOutput(true);
                    c.setRequestProperty("Content-Type", "application/json");
                    JSONObject body = new JSONObject();
                    body.put("callId", callId);
                    body.put("token", token);
                    try (OutputStream out = c.getOutputStream()) {
                        out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                    }
                    c.getResponseCode();
                    c.disconnect();
                }
            } catch (Exception ignored) {
                // Sans réseau : l'appel deviendra « manqué » côté appelant.
            } finally {
                if (pending != null) pending.finish();
            }
        }).start();
    }
}
