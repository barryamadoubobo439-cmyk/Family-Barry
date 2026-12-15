"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { sendPush } from "@/lib/push";
import type { ActionState } from "@/lib/action-state";

const AUDIO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(m4a|webm|ogg)$/;

async function notifyFamily(preview: string) {
  const { members, userId, profile, supabase } = await getFamilyContext();
  const others = members.filter((m) => m.id !== userId).map((m) => m.id);
  after(() =>
    sendPush(others, {
      title: profile.display_name,
      body: preview,
      url: "/messages",
      tag: "messages",
    }, supabase),
  );
}

export async function postMessage(_: ActionState, formData: FormData): Promise<ActionState> {
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Le message est vide." };
  const { supabase, familyId, userId } = await getFamilyContext();
  const { error } = await supabase
    .from("messages")
    .insert({ family_id: familyId, author_id: userId, body: body.slice(0, 2000) });
  if (error) return { error: "Message non envoyé. Réessayez." };
  await notifyFamily(body.length > 120 ? `${body.slice(0, 117)}…` : body);
  revalidatePath("/", "layout");
  return {};
}

/** Enregistre un message vocal déjà envoyé dans l'espace de stockage de la famille. */
export async function postVoiceMessage(path: string, durationMs: number): Promise<{ error?: string }> {
  const { supabase, familyId, userId } = await getFamilyContext();
  if (!AUDIO_PATH.test(path) || !path.startsWith(`${familyId}/${userId}/`)) {
    return { error: "Fichier audio invalide." };
  }
  const { error } = await supabase.from("messages").insert({
    family_id: familyId,
    author_id: userId,
    audio_path: path,
    audio_duration_ms: Math.min(600000, Math.max(0, Math.round(Number(durationMs) || 0))),
  });
  if (error) {
    await supabase.storage.from("voice-messages").remove([path]);
    return { error: "Message vocal non envoyé. Réessayez." };
  }
  await notifyFamily("🎙️ Message vocal");
  revalidatePath("/", "layout");
  return {};
}

export async function deleteMessage(formData: FormData) {
  const { supabase, userId } = await getFamilyContext();
  const { data } = await supabase
    .from("messages")
    .delete()
    .eq("id", String(formData.get("id")))
    .eq("author_id", userId)
    .select("audio_path");
  const paths = (data ?? []).map((m) => m.audio_path).filter((p): p is string => Boolean(p));
  if (paths.length) await supabase.storage.from("voice-messages").remove(paths);
  revalidatePath("/", "layout");
}
