"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFamilyContext, getViewer } from "@/lib/data";
import type { ActionState } from "@/lib/action-state";

export async function createFamily(_: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Donnez un nom à votre famille." };
  const { supabase } = await getViewer();
  const { error } = await supabase.rpc("create_family", { family_name: name.slice(0, 80) });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/accueil");
}

export async function joinFamily(_: ActionState, formData: FormData): Promise<ActionState> {
  const code = String(formData.get("code") ?? "").replace(/\s|-/g, "");
  if (!code) return { error: "Saisissez le code d'invitation." };
  const { supabase } = await getViewer();
  const { error } = await supabase.rpc("join_family", { code });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect("/accueil");
}

export async function renameFamily(_: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Le nom ne peut pas être vide." };
  const { supabase, familyId, profile } = await getFamilyContext();
  if (profile.role !== "admin") return { error: "Réservé aux administrateurs." };
  const { error } = await supabase.from("families").update({ name: name.slice(0, 80) }).eq("id", familyId);
  if (error) return { error: "Impossible de renommer la famille." };
  revalidatePath("/", "layout");
  return { ok: "Nom mis à jour." };
}

export async function regenerateInviteCode() {
  const { supabase } = await getFamilyContext();
  await supabase.rpc("regenerate_invite_code");
  revalidatePath("/famille");
}

export async function leaveFamily() {
  const { supabase } = await getFamilyContext();
  await supabase.rpc("leave_family");
  revalidatePath("/", "layout");
  redirect("/bienvenue");
}

export async function updateDisplayName(_: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("display_name") ?? "").trim();
  if (!name) return { error: "Le prénom ne peut pas être vide." };
  const { supabase, userId } = await getViewer();
  const { error } = await supabase.from("profiles").update({ display_name: name.slice(0, 60) }).eq("id", userId);
  if (error) return { error: "Impossible d'enregistrer." };
  revalidatePath("/", "layout");
  return { ok: "Prénom mis à jour." };
}
