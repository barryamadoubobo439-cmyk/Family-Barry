import "server-only";
import * as webpush from "web-push";
import { getAdminClient } from "@/lib/supabase/admin";

export type PushPayload = {
  title: string;
  body: string;
  /** Page ouverte au clic sur la notification. */
  url: string;
  /** Les notifications de même tag se remplacent. */
  tag?: string;
  /** Notification d'appel : reste affichée et vibre plus longtemps. */
  call?: boolean;
};

let configured: boolean | undefined;
function configure() {
  if (configured !== undefined) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  configured = Boolean(publicKey && privateKey);
  if (configured) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "https://family-barry.vercel.app",
      publicKey!,
      privateKey!,
    );
  }
  return configured;
}

export function pushEnabled() {
  return configure() && getAdminClient() !== null;
}

/** Envoie une notification à tous les appareils des utilisateurs donnés. Ne lève jamais d'erreur. */
export async function sendPush(userIds: string[], payload: PushPayload) {
  const admin = getAdminClient();
  if (!configure() || !admin || userIds.length === 0) return;
  try {
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .in("user_id", userIds);
    await Promise.allSettled(
      (subs ?? []).map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(payload),
            { TTL: payload.call ? 60 : 3600, urgency: payload.call ? "high" : "normal" },
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          // Abonnement expiré ou révoqué : on le supprime.
          if (status === 404 || status === 410) {
            await admin.from("push_subscriptions").delete().eq("id", sub.id);
          }
        }
      }),
    );
  } catch {
    // Une notification ratée ne doit jamais bloquer l'application.
  }
}
