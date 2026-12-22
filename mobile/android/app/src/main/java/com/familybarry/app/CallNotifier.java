package com.familybarry.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import java.util.Map;

/** Sonnerie et notifications d'appel de Family Barry (application fermée ou téléphone verrouillé). */
public final class CallNotifier {

    static final String BASE_URL = "https://family-barry-kohl.vercel.app";
    /** Préfixe du canal des appels : suivi de la version de la sonnerie (res/values/ringtone.xml). */
    private static final String CHANNEL_CALLS_PREFIX = "fb_calls_";
    static final String CHANNEL_MESSAGES = "fb_messages_v1";
    static final String CHANNEL_MISSED = "fb_missed_v1";
    static final String ACTION_CALL_ENDED = "com.familybarry.app.CALL_ENDED";
    static final String EXTRA_CALL_ID = "callId";
    static final String EXTRA_CALLER = "caller";
    static final String EXTRA_KIND = "kind";
    static final String EXTRA_TOKEN = "declineToken";
    static final String EXTRA_RING_MS = "ringMs";
    static final String EXTRA_OPEN_PATH = "openPath";
    static final String EXTRA_ANSWER_CALL = "answerCallId";
    /** Réunion familiale : page à ouvrir pour la rejoindre (chemin relatif au site). */
    static final String EXTRA_ANSWER_URL = "answerUrl";
    /** « 1 » pour une invitation à une réunion familiale (appel de groupe). */
    static final String EXTRA_MEETING = "meeting";
    private static final String PREFS = "family_barry_calls";

    private CallNotifier() {}

    static int notificationId(String callId) {
        return ("call-" + callId).hashCode();
    }

    /** Canal des appels de la sonnerie actuelle (un nouveau canal à chaque nouvelle sonnerie). */
    static String callsChannel(Context ctx) {
        return CHANNEL_CALLS_PREFIX + ctx.getString(R.string.ringtone_version);
    }

    /** Sonnerie officielle de Family Barry (res/raw/fb_ringtone.ogg). */
    static Uri ringtoneUri(Context ctx) {
        return Uri.parse("android.resource://" + ctx.getPackageName() + "/" + R.raw.fb_ringtone);
    }

    static void ensureChannels(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;

        String channelId = callsChannel(ctx);
        // Android ne permet pas de changer le son d'un canal existant : les anciens canaux sont retirés.
        for (NotificationChannel old : nm.getNotificationChannels()) {
            if (old.getId().startsWith(CHANNEL_CALLS_PREFIX) && !old.getId().equals(channelId)) {
                nm.deleteNotificationChannel(old.getId());
            }
        }
        NotificationChannel calls = new NotificationChannel(channelId, "Appels entrants", NotificationManager.IMPORTANCE_HIGH);
        calls.setDescription("Sonnerie Family Barry et écran d'appel quand un membre de la famille vous appelle");
        Uri ring = ringtoneUri(ctx);
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        calls.setSound(ring, attrs);
        calls.enableVibration(true);
        calls.setVibrationPattern(new long[] { 0, 1000, 800, 1000, 800 });
        calls.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(calls);

        NotificationChannel messages = new NotificationChannel(CHANNEL_MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH);
        messages.setDescription("Nouveaux messages de la famille");
        nm.createNotificationChannel(messages);

        NotificationChannel missed = new NotificationChannel(CHANNEL_MISSED, "Appels manqués", NotificationManager.IMPORTANCE_DEFAULT);
        missed.setDescription("Appels auxquels vous n'avez pas répondu");
        nm.createNotificationChannel(missed);
    }

    /** Appel déjà terminé (refusé, annulé, manqué) : ne doit plus sonner, même si un message arrive en retard. */
    static boolean isEnded(Context ctx, String callId) {
        return prefs(ctx).getLong("ended-" + callId, 0) > System.currentTimeMillis() - 10 * 60_000;
    }

    private static void markEnded(Context ctx, String callId) {
        prefs(ctx).edit().putLong("ended-" + callId, System.currentTimeMillis()).apply();
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static int flags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    /** Intention d'ouvrir Family Barry sur une page (décrocher un appel, voir un message). */
    static Intent openApp(Context ctx, String path, String answerCallId) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra(EXTRA_OPEN_PATH, path);
        if (answerCallId != null) i.putExtra(EXTRA_ANSWER_CALL, answerCallId);
        return i;
    }

    static String answerPath(String callId) {
        return answerPath(callId, null);
    }

    /** Page ouverte au décroché : la réunion elle-même, ou l'appel à deux. Seuls les chemins du site sont acceptés. */
    static String answerPath(String callId, String answerUrl) {
        if (answerUrl != null && answerUrl.startsWith("/") && !answerUrl.startsWith("//")) return answerUrl;
        return "/appels?appel=" + callId + "&repondre=1";
    }

    /** Appel entrant : sonnerie continue, écran d'appel plein écran, boutons Décrocher / Refuser. */
    static void showIncoming(Context ctx, Map<String, String> data) {
        String callId = data.get("callId");
        if (callId == null || callId.isEmpty() || isEnded(ctx, callId)) return;
        // Family Barry est ouverte à l'écran : elle affiche et fait sonner l'appel elle-même.
        if (MainActivity.visible) return;
        ensureChannels(ctx);

        String caller = valueOr(data.get("caller"), "Un membre de la famille");
        String kind = valueOr(data.get("kind"), "audio");
        String token = valueOr(data.get("declineToken"), "");
        boolean meeting = "1".equals(data.get("meeting"));
        String answerUrl = meeting ? data.get("answerUrl") : null;
        long ringMs = 40_000;
        try {
            ringMs = Long.parseLong(valueOr(data.get("ringMs"), "40000"));
        } catch (NumberFormatException ignored) {}
        ringMs = Math.max(5_000, Math.min(ringMs, 45_000));
        int id = notificationId(callId);

        Intent full = new Intent(ctx, IncomingCallActivity.class);
        full.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        full.putExtra(EXTRA_CALL_ID, callId);
        full.putExtra(EXTRA_CALLER, caller);
        full.putExtra(EXTRA_KIND, kind);
        full.putExtra(EXTRA_TOKEN, token);
        full.putExtra(EXTRA_RING_MS, ringMs);
        full.putExtra(EXTRA_MEETING, meeting);
        if (answerUrl != null) full.putExtra(EXTRA_ANSWER_URL, answerUrl);
        PendingIntent fullPi = PendingIntent.getActivity(ctx, id, full, flags());

        PendingIntent answerPi = PendingIntent.getActivity(ctx, id + 1, openApp(ctx, answerPath(callId, answerUrl), callId), flags());

        Intent decline = new Intent(ctx, CallActionReceiver.class);
        decline.setAction(CallActionReceiver.ACTION_DECLINE);
        decline.putExtra(EXTRA_CALL_ID, callId);
        decline.putExtra(EXTRA_TOKEN, token);
        PendingIntent declinePi = PendingIntent.getBroadcast(ctx, id + 2, decline, flags());

        Person person = new Person.Builder().setName(caller).setImportant(true).build();
        String title = meeting
            ? ("video".equals(kind) ? "Réunion vidéo de la famille" : "Réunion audio de la famille")
            : ("video".equals(kind) ? "Appel vidéo Family Barry" : "Appel Family Barry");
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, callsChannel(ctx))
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle(caller)
            .setContentText(title)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setFullScreenIntent(fullPi, true)
            .setContentIntent(fullPi)
            .setOngoing(true)
            .setAutoCancel(false)
            .setTimeoutAfter(ringMs)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(person, declinePi, answerPi).setIsVideo("video".equals(kind)));
        Notification n = b.build();
        // La sonnerie se répète jusqu'à ce qu'on décroche, refuse, ou que l'appel se termine.
        n.flags |= Notification.FLAG_INSISTENT;
        try {
            NotificationManagerCompat.from(ctx).notify(id, n);
        } catch (SecurityException ignored) {
            // Notifications refusées par l'utilisateur.
        }
    }

    /** Fin de la sonnerie d'un appel (décroché, refusé, annulé ou manqué). */
    static void stopRinging(Context ctx, String callId) {
        if (callId == null) return;
        markEnded(ctx, callId);
        NotificationManagerCompat.from(ctx).cancel(notificationId(callId));
        Intent ended = new Intent(ACTION_CALL_ENDED);
        ended.setPackage(ctx.getPackageName());
        ended.putExtra(EXTRA_CALL_ID, callId);
        ctx.sendBroadcast(ended);
    }

    /** L'appelant a raccroché sans réponse : la sonnerie s'arrête et « Appel manqué » s'affiche. */
    static void showMissed(Context ctx, String callId, String title, String body) {
        stopRinging(ctx, callId);
        ensureChannels(ctx);
        PendingIntent open = PendingIntent.getActivity(ctx, notificationId(callId) + 3, openApp(ctx, "/appels", null), flags());
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_MISSED)
            .setSmallIcon(android.R.drawable.sym_call_missed)
            .setContentTitle(valueOr(title, "Appel manqué"))
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
            .setContentIntent(open)
            .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(ctx).notify(notificationId(callId) + 4, b.build());
        } catch (SecurityException ignored) {}
    }

    /** Notification ordinaire (nouveau message, rappel…). */
    static void showMessage(Context ctx, Map<String, String> data) {
        ensureChannels(ctx);
        String tag = valueOr(data.get("tag"), "message");
        String url = valueOr(data.get("url"), "/accueil");
        int id = tag.hashCode();
        PendingIntent open = PendingIntent.getActivity(ctx, id, openApp(ctx, url, null), flags());
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_MESSAGES)
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle(valueOr(data.get("title"), "Family Barry"))
            .setContentText(data.get("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.get("body")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(open)
            .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(ctx).notify(id, b.build());
        } catch (SecurityException ignored) {}
    }

    static String valueOr(String value, String fallback) {
        return value == null || value.isEmpty() ? fallback : value;
    }
}
