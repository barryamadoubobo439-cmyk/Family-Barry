import "server-only";
import { pushEnabled } from "@/lib/push";
import { turnEnabled } from "@/lib/group-calls";
import { assistantEnabled } from "@/lib/assistant/engine";
import { fcmEnabled } from "@/lib/fcm";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Appelle une fonction de la base en mesurant son temps de réponse. */
export async function timedRpc(supabase: SupabaseClient, fn: string) {
  const started = performance.now();
  const result = await supabase.rpc(fn);
  return { ...result, latency: Math.round(performance.now() - started) };
}

export type HealthCheck = { label: string; ok: boolean | null; detail: string };

/** Test réel du relais TURN : demande des identifiants de courte durée à Cloudflare. */
async function checkTurn(): Promise<HealthCheck> {
  if (!turnEnabled()) return { label: "Relais TURN Cloudflare", ok: false, detail: "Non configuré" };
  const started = Date.now();
  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(process.env.CLOUDFLARE_TURN_KEY_ID!)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_TURN_KEY_API_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ttl: 60 }),
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    return { label: "Relais TURN Cloudflare", ok: res.ok, detail: res.ok ? `Opérationnel (${Date.now() - started} ms)` : `Erreur ${res.status}` };
  } catch {
    return { label: "Relais TURN Cloudflare", ok: false, detail: "Injoignable" };
  }
}

export async function healthChecks(dbLatencyMs: number, dbOk: boolean): Promise<HealthCheck[]> {
  const turn = await checkTurn();
  return [
    { label: "Base de données Supabase", ok: dbOk, detail: dbOk ? `Répond en ${dbLatencyMs} ms` : "Erreur" },
    turn,
    { label: "Notifications push", ok: pushEnabled(), detail: pushEnabled() ? "Configurées" : "Clés VAPID manquantes" },
    {
      label: "Notifications Android natives (FCM)",
      ok: fcmEnabled() || null,
      detail: fcmEnabled() ? "Configurées" : "Non configurées (facultatif)",
    },
    { label: "Assistant IA", ok: assistantEnabled(), detail: assistantEnabled() ? "Clé présente" : "Clé absente" },
    { label: "Ménage planifié (CRON_SECRET)", ok: Boolean(process.env.CRON_SECRET), detail: process.env.CRON_SECRET ? "Configuré" : "Absent" },
    {
      label: "Version en ligne",
      ok: true,
      detail: `${process.env.NEXT_PUBLIC_APP_VERSION ?? "locale"}${process.env.VERCEL_REGION ? ` · région ${process.env.VERCEL_REGION}` : ""}`,
    },
  ];
}
