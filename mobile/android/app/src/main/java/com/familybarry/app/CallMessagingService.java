package com.familybarry.app;

import androidx.annotation.NonNull;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** Messages Firebase envoyés par le serveur Family Barry (appels, fins d'appel, messages). */
public class CallMessagingService extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> data = message.getData();
        String type = data.get("type");
        if ("call".equals(type)) {
            CallNotifier.showIncoming(this, data);
        } else if ("call_end".equals(type)) {
            CallNotifier.showMissed(this, data.get("callId"), data.get("title"), data.get("body"));
        } else if (data.get("title") != null) {
            CallNotifier.showMessage(this, data);
        }
    }

    @Override
    public void onNewToken(@NonNull String token) {
        // Le nouveau jeton est enregistré par l'application à sa prochaine ouverture (connexion requise).
        getSharedPreferences("family_barry_calls", MODE_PRIVATE).edit().putBoolean("token_changed", true).apply();
    }
}
