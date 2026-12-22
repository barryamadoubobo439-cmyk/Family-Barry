package com.familybarry.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.content.ContextCompat;

/** Écran d'appel plein écran, affiché même téléphone verrouillé. */
public class IncomingCallActivity extends Activity {

    private String callId;
    private String token;
    private String answerUrl;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private final BroadcastReceiver ended = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String id = intent.getStringExtra(CallNotifier.EXTRA_CALL_ID);
            if (id != null && id.equals(callId)) finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        ContextCompat.registerReceiver(this, ended, new IntentFilter(CallNotifier.ACTION_CALL_ENDED), ContextCompat.RECEIVER_NOT_EXPORTED);
        show(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        show(intent);
    }

    private void show(Intent intent) {
        callId = intent.getStringExtra(CallNotifier.EXTRA_CALL_ID);
        token = intent.getStringExtra(CallNotifier.EXTRA_TOKEN);
        if (callId == null || CallNotifier.isEnded(this, callId)) {
            finish();
            return;
        }
        String caller = CallNotifier.valueOr(intent.getStringExtra(CallNotifier.EXTRA_CALLER), "Un membre de la famille");
        boolean video = "video".equals(intent.getStringExtra(CallNotifier.EXTRA_KIND));
        long ringMs = intent.getLongExtra(CallNotifier.EXTRA_RING_MS, 40_000);
        boolean meeting = intent.getBooleanExtra(CallNotifier.EXTRA_MEETING, false);
        answerUrl = meeting ? intent.getStringExtra(CallNotifier.EXTRA_ANSWER_URL) : null;

        float dp = getResources().getDisplayMetrics().density;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(Color.parseColor("#1C1917"));
        root.setPadding((int) (24 * dp), (int) (96 * dp), (int) (24 * dp), (int) (64 * dp));

        String label = meeting
            ? (video ? "📹 Réunion vidéo · Family Barry" : "📞 Réunion audio · Family Barry")
            : (video ? "📹 Appel vidéo · Family Barry" : "📞 Appel · Family Barry");
        TextView app = text(label, 16, "#D6D3D1", false);
        TextView name = text(caller, 34, "#FFFFFF", true);
        name.setPadding(0, (int) (16 * dp), 0, 0);
        TextView hint = text(meeting ? "vous invite à la réunion…" : "vous appelle…", 18, "#A8A29E", false);

        View spacer = new View(this);
        LinearLayout.LayoutParams spacerLp = new LinearLayout.LayoutParams(1, 0, 1f);

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.CENTER);
        Button decline = round("Refuser", "#DC2626", dp);
        Button answer = round("Décrocher", "#16A34A", dp);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams((int) (120 * dp), (int) (120 * dp));
        lp.setMargins((int) (24 * dp), 0, (int) (24 * dp), 0);
        buttons.addView(decline, lp);
        buttons.addView(answer, lp);

        decline.setOnClickListener(v -> {
            CallActionReceiver.decline(getApplicationContext(), callId, token);
            finish();
        });
        answer.setOnClickListener(v -> answer());

        root.addView(app);
        root.addView(name);
        root.addView(hint);
        root.addView(spacer, spacerLp);
        root.addView(buttons);
        setContentView(root);

        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(this::finish, ringMs);
    }

    private void answer() {
        CallNotifier.stopRinging(this, callId);
        Intent open = CallNotifier.openApp(this, CallNotifier.answerPath(callId, answerUrl), callId);
        KeyguardManager km = getSystemService(KeyguardManager.class);
        if (km != null && km.isKeyguardLocked()) {
            // Téléphone verrouillé : on demande le déverrouillage puis on ouvre l'appel.
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    startActivity(open);
                    finish();
                }

                @Override
                public void onDismissCancelled() {
                    startActivity(open);
                    finish();
                }
            });
            return;
        }
        startActivity(open);
        finish();
    }

    private TextView text(String value, int sp, String color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextSize(sp);
        t.setTextColor(Color.parseColor(color));
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private Button round(String label, String color, float dp) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTextSize(16);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor(color));
        b.setBackground(bg);
        b.setElevation(6 * dp);
        return b;
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        try {
            unregisterReceiver(ended);
        } catch (IllegalArgumentException ignored) {}
        super.onDestroy();
    }
}
