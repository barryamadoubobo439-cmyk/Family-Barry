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
