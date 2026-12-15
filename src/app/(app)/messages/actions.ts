"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { sendPush } from "@/lib/push";
import type { ActionState } from "@/lib/action-state";

const AUDIO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(m4a|webm|ogg)$/;
const PHOTO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

type SendResult = { id?: string; error?: string };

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

const preview = (text: string) => (text.length > 120 ? `${text.slice(0, 117)}…` : text);

/** Message texte (utilisé par la messagerie). */
export async function sendTextMessage(text: string): Promise<SendResult> {
  const body = String(text ?? "").trim();
  if (!body) return { error: "Le message est vide." };
  const { supabase, familyId, userId } = await getFamilyContext();
  const { data, error } = await supabase
    .from("messages")
    .insert({ family_id: familyId, author_id: userId, body: body.slice(0, 2000) })
    .select("id")
    .single();
  if (error || !data) return { error: "Message non envoyé. Réessayez." };
  await notifyFamily(preview(body));
  revalidatePath("/", "layout");
  return { id: data.id };
}

/** Ancienne forme (formulaire) : conservée pour compatibilité. */
export async function postMessage(_: ActionState, formData: FormData): Promise<ActionState> {
  const result = await sendTextMessage(String(formData.get("body") ?? ""));
  return result.error ? { error: result.error } : {};
}

/** Ondes sonores : au plus 128 valeurs entières de 0 à 100. */
function cleanPeaks(peaks: unknown): number[] | null {
  if (!Array.isArray(peaks) || peaks.length === 0) return null;
  return peaks.slice(0, 128).map((v) => Math.min(100, Math.max(0, Math.round(Number(v) || 0))));
}

/** Enregistre un message vocal déjà envoyé dans l'espace de stockage de la famille. */
export async function postVoiceMessage(path: string, durationMs: number, peaks?: number[]): Promise<SendResult> {
  const { supabase, familyId, userId } = await getFamilyContext();
  if (!AUDIO_PATH.test(path) || !path.startsWith(`${familyId}/${userId}/`)) {
    return { error: "Fichier audio invalide." };
  }
  const { data, error } = await supabase
    .from("messages")
    .insert({
      family_id: familyId,
      author_id: userId,
      audio_path: path,
      audio_duration_ms: Math.min(600000, Math.max(0, Math.round(Number(durationMs) || 0))),
      audio_peaks: cleanPeaks(peaks),
    })
    .select("id")
    .single();
  if (error || !data) {
    await supabase.storage.from("voice-messages").remove([path]);
    return { error: "Message vocal non envoyé. Réessayez." };
  }
  await notifyFamily("🎙️ Message vocal");
  revalidatePath("/", "layout");
  return { id: data.id };
}

/** Enregistre une photo déjà envoyée dans l'espace de stockage de la famille (légende facultative). */
export async function postPhotoMessage(
  path: string,
  width: number,
  height: number,
  caption?: string,
): Promise<SendResult> {
  const { supabase, familyId, userId } = await getFamilyContext();
  if (!PHOTO_PATH.test(path) || !path.startsWith(`${familyId}/${userId}/`)) {
    return { error: "Photo invalide." };
  }
  const size = (v: number) => Math.min(10000, Math.max(1, Math.round(Number(v) || 1)));
  const body = String(caption ?? "").trim().slice(0, 2000) || null;
  const { data, error } = await supabase
    .from("messages")
    .insert({
      family_id: familyId,
      author_id: userId,
      body,
      image_path: path,
      image_width: size(width),
      image_height: size(height),
    })
    .select("id")
    .single();
  if (error || !data) {
    await supabase.storage.from("message-photos").remove([path]);
    return { error: "Photo non envoyée. Réessayez." };
  }
  await notifyFamily(body ? `📷 ${preview(body)}` : "📷 Photo");
  revalidatePath("/", "layout");
  return { id: data.id };
}

/** Supprime un de ses propres messages (et son fichier audio ou sa photo). */
export async function removeMessage(id: string): Promise<{ error?: string }> {
  const { supabase, userId } = await getFamilyContext();
  const { data, error } = await supabase
    .from("messages")
    .delete()
    .eq("id", String(id))
    .eq("author_id", userId)
    .select("audio_path, image_path");
  if (error) return { error: "Suppression impossible. Réessayez." };
  const audio = (data ?? []).map((m) => m.audio_path).filter((p): p is string => Boolean(p));
  const photos = (data ?? []).map((m) => m.image_path).filter((p): p is string => Boolean(p));
  if (audio.length) await supabase.storage.from("voice-messages").remove(audio);
  if (photos.length) await supabase.storage.from("message-photos").remove(photos);
  revalidatePath("/", "layout");
  return {};
}

export async function deleteMessage(formData: FormData) {
  await removeMessage(String(formData.get("id")));
}
