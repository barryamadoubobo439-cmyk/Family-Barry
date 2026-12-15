"use server";

import { getViewer } from "@/lib/data";
import { sendPushReport, type PushReport } from "@/lib/push";

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Enregistre l'abonnement aux notifications de cet appareil (le reprend s'il servait à un autre compte). */
export async function savePushSubscription(sub: Subscription): Promise<{ error?: string }> {
  const { supabase } = await getViewer();
  const endpoint = String(sub?.endpoint ?? "");
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) return { error: "Abonnement invalide." };
  const p256dh = String(sub.keys?.p256dh ?? "").slice(0, 200);
  const auth = String(sub.keys?.auth ?? "").slice(0, 100);
  if (!p256dh || !auth) return { error: "Abonnement invalide." };

  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
  });
  if (error) console.error("push: enregistrement de l'abonnement impossible", error.message);
  return error ? { error: "Impossible d'activer les notifications." } : {};
}

export async function deletePushSubscription(endpoint: string) {
  const { supabase } = await getViewer();
  await supabase.from("push_subscriptions").delete().eq("endpoint", String(endpoint));
}

/** Nombre d'appareils de l'utilisateur connecté abonnés aux notifications. */
export async function countMyPushDevices(): Promise<number> {
  const { supabase, userId } = await getViewer();
  const { count } = await supabase
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return count ?? 0;
}

/** Envoie une notification d'appel de test aux appareils de l'utilisateur connecté. */
export async function sendTestPush(): Promise<PushReport> {
  const { supabase, userId } = await getViewer();
  return sendPushReport(
    [userId],
    {
      title: "📞 Test de sonnerie Family Barry",
      body: "Si vous voyez ceci, les appels vous parviendront même application fermée.",
      url: "/profil",
      tag: "test-push",
      call: true,
    },
    supabase,
  );
}

/** Enregistre le jeton Firebase de l'application Android de cet appareil. */
export async function saveNativeToken(token: string): Promise<{ error?: string }> {
  const { supabase } = await getViewer();
  const value = String(token ?? "").trim();
  if (value.length < 20 || value.length > 4096) return { error: "Jeton invalide." };
  const { error } = await supabase.rpc("save_native_token", { p_token: value });
  if (error) console.error("fcm: enregistrement du jeton impossible", error.message);
  return error ? { error: "Impossible d'activer les appels sur ce téléphone." } : {};
}
