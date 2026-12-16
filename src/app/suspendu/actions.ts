"use server";

import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action-state";

/** Contestation d'une suspension : transmise au fondateur comme signalement. */
export async function contestSuspension(_: ActionState, formData: FormData): Promise<ActionState> {
  const message = String(formData.get("message") ?? "").trim();
  if (message.length < 5) return { error: "Expliquez votre situation en quelques mots." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_report", { p_category: "compte", p_message: message.slice(0, 2000) });
  if (error) return { error: error.message.includes("Trop") ? error.message : "Envoi impossible. Réessayez plus tard." };
  return { ok: "Message transmis au fondateur de Family Barry." };
}
