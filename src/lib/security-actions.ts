"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { securityErrorMessage } from "@/lib/security";
import type { ActionState } from "@/lib/action-state";

/**
 * Actions de sécurité du compte. Toutes les vérifications sont faites dans la base
 * (fonctions security_*) : appelées directement, elles n'accordent rien de plus.
 */

export type CodesState = { codes?: string[]; error?: string } | undefined;

/** Crée 10 nouveaux codes de secours (session vérifiée exigée) ; les anciens cessent de marcher. */
export async function generateRecoveryCodes(): Promise<CodesState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("security_generate_recovery_codes");
  if (error) return { error: securityErrorMessage(error) };
  revalidatePath("/securite");
  revalidatePath("/fondateur/securite");
  return { codes: (data as string[]) ?? [] };
}

/** Récupération avec un code de secours : retire tous les appareils et ferme les autres connexions. */
export async function recoverWithCode(_: ActionState, f: FormData): Promise<ActionState> {
  const code = String(f.get("code") ?? "").trim();
  if (code.replace(/[^A-Za-z0-9]/g, "").length !== 10) return { error: "Un code de secours a 10 caractères (ex. ABCDE-FGH23)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("security_recover_with_code", { p_code: code });
  if (error) return { error: securityErrorMessage(error) };
  const r = data as { ok: boolean; error?: string; attempts_left?: number; locked_until?: string };
  if (!r.ok) {
    if (r.error === "recovery_locked") {
      const until = r.locked_until
        ? new Date(r.locked_until).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Conakry" })
        : "dans une heure";
      return { error: `Trop de codes erronés : la récupération est bloquée jusqu’à ${until}.` };
    }
    return { error: `Code incorrect. Il vous reste ${r.attempts_left ?? 0} essai(s) avant un blocage d’une heure.` };
  }
  revalidatePath("/", "layout");
  redirect("/securite?recupere=1");
}

/** « Ce n'était pas moi » : ferme toutes les autres connexions et gèle les actions sensibles 72 h. */
export async function lockdownAccount(): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("security_lockdown");
  if (error) return { error: securityErrorMessage(error) };
  revalidatePath("/", "layout");
  return {
    ok: "Toutes les autres connexions sont fermées et les actions sensibles gelées 72 h. Changez maintenant votre mot de passe.",
  };
}
