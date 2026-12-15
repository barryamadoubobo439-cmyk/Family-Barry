"use server";

import { getViewer } from "@/lib/data";
import { getAdminClient } from "@/lib/supabase/admin";

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Enregistre l'abonnement aux notifications de cet appareil. */
export async function savePushSubscription(sub: Subscription): Promise<{ error?: string }> {
  const { supabase, userId } = await getViewer();
  const endpoint = String(sub?.endpoint ?? "");
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) return { error: "Abonnement invalide." };
  const p256dh = String(sub.keys?.p256dh ?? "").slice(0, 200);
  const auth = String(sub.keys?.auth ?? "").slice(0, 100);
  if (!p256dh || !auth) return { error: "Abonnement invalide." };

  // Si cet appareil était abonné pour un autre compte (téléphone partagé), on reprend l'abonnement.
  await getAdminClient()?.from("push_subscriptions").delete().eq("endpoint", endpoint).neq("user_id", userId);

  const { error } = await supabase
    .from("push_subscriptions")
    .upsert({ user_id: userId, endpoint, p256dh, auth }, { onConflict: "endpoint" });
  return error ? { error: "Impossible d'activer les notifications." } : {};
}

export async function deletePushSubscription(endpoint: string) {
  const { supabase } = await getViewer();
  await supabase.from("push_subscriptions").delete().eq("endpoint", String(endpoint));
}
