"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";

const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;

/** Enregistre la nouvelle photo (déjà envoyée dans l'espace privé) et retire l'ancienne. */
export async function setAvatar(path: string): Promise<{ ok?: true; error?: string }> {
  const { supabase, familyId, userId, profile } = await getFamilyContext();
  if (!PATH.test(path) || !path.startsWith(`${familyId}/${userId}/`)) return { error: "Photo invalide." };

  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId);
  if (error) return { error: "Impossible d’enregistrer la photo." };

  const old = profile.avatar_path;
  if (old && old !== path) await supabase.storage.from("avatars").remove([old]);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Retire sa propre photo de profil (les initiales s'affichent à nouveau). */
export async function removeAvatar(): Promise<{ ok?: true; error?: string }> {
  const { supabase, userId, profile } = await getFamilyContext();
  const { error } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", userId);
  if (error) return { error: "Impossible de retirer la photo." };
  if (profile.avatar_path) await supabase.storage.from("avatars").remove([profile.avatar_path]);
  revalidatePath("/", "layout");
  return { ok: true };
}

const REPORT_CATEGORIES = ["abus", "fraude", "bug", "compte", "invitation", "autre"];

/** « Signaler un problème » : transmis au fondateur de Family Barry. */
export async function submitReport(
  _: { error?: string; ok?: string } | undefined,
  formData: FormData,
): Promise<{ error?: string; ok?: string }> {
  const category = String(formData.get("category") ?? "");
  const message = String(formData.get("message") ?? "").trim();
  const target = String(formData.get("target") ?? "");
  if (!REPORT_CATEGORIES.includes(category)) return { error: "Choisissez le type de problème." };
  if (message.length < 5) return { error: "Décrivez le problème en quelques mots." };
  const { supabase } = await getFamilyContext();
  const { error } = await supabase.rpc("submit_report", {
    p_category: category,
    p_message: message.slice(0, 2000),
    p_target: /^[0-9a-f-]{36}$/.test(target) ? target : null,
  });
  if (error) return { error: error.message.includes("Trop") ? error.message : "Envoi impossible. Réessayez plus tard." };
  return { ok: "Merci, votre signalement a été transmis au fondateur de Family Barry." };
}
