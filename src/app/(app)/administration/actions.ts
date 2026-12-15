"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { getCloudflareMinutes, rtkEnabled } from "@/lib/realtimekit";
import { cycleEnd, cycleStart } from "@/lib/rtk-quota";

export type SyncResult = { ok: true; minutes: number } | { ok: false; error: string };

/** Relève la consommation du cycle auprès de l'API Cloudflare (administrateurs). */
export async function syncCloudflareUsage(): Promise<SyncResult> {
  const { supabase, profile } = await getFamilyContext();
  if (profile.role !== "admin") return { ok: false, error: "Réservé aux administrateurs." };
  if (!rtkEnabled()) return { ok: false, error: "RealtimeKit n’est pas configuré." };
  const start = cycleStart();
  const end = new Date(Math.min(Date.now(), +cycleEnd(start) - 1));
  try {
    const minutes = await getCloudflareMinutes(start, end);
    const { error } = await supabase.rpc("rtk_set_cloudflare_usage", {
      p_month: start.toISOString().slice(0, 10),
      p_minutes: minutes,
    });
    if (error) throw error;
    revalidatePath("/administration");
    return { ok: true, minutes };
  } catch (e) {
    console.error("[administration] relevé Cloudflare :", e instanceof Error ? e.message : e);
    return { ok: false, error: "Cloudflare n’a pas répondu. Réessayez plus tard." };
  }
}
