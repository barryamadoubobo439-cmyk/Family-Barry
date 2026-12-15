"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import type { ActionState } from "@/lib/action-state";

export async function postMessage(_: ActionState, formData: FormData): Promise<ActionState> {
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Le message est vide." };
  const { supabase, familyId, userId } = await getFamilyContext();
  const { error } = await supabase
    .from("messages")
    .insert({ family_id: familyId, author_id: userId, body: body.slice(0, 2000) });
  if (error) return { error: "Message non envoyé. Réessayez." };
  revalidatePath("/", "layout");
  return {};
}

export async function deleteMessage(formData: FormData) {
  const { supabase } = await getFamilyContext();
  await supabase.from("messages").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}
