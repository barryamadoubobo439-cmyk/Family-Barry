"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import type { ActionState } from "@/lib/action-state";

export async function addEvent(_: ActionState, formData: FormData): Promise<ActionState> {
  const title = String(formData.get("title") ?? "").trim();
  const startsAt = new Date(String(formData.get("starts_at") ?? ""));
  const location = String(formData.get("location") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!title) return { error: "Donnez un titre à l'événement." };
  if (isNaN(startsAt.getTime())) return { error: "Choisissez une date et une heure." };

  const { supabase, familyId } = await getFamilyContext();
  const { error } = await supabase.from("events").insert({
    family_id: familyId,
    title: title.slice(0, 200),
    starts_at: startsAt.toISOString(),
    location: location ? location.slice(0, 200) : null,
    description: description ? description.slice(0, 2000) : null,
  });
  if (error) return { error: "Impossible d'ajouter l'événement." };
  revalidatePath("/", "layout");
  return {};
}

export async function deleteEvent(formData: FormData) {
  const { supabase } = await getFamilyContext();
  await supabase.from("events").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}
