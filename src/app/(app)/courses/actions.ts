"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import type { ActionState } from "@/lib/action-state";

export async function addItem(_: ActionState, formData: FormData): Promise<ActionState> {
  const name = String(formData.get("name") ?? "").trim();
  const quantity = String(formData.get("quantity") ?? "").trim();
  if (!name) return { error: "Indiquez un article." };
  const { supabase, familyId } = await getFamilyContext();
  const { error } = await supabase.from("shopping_items").insert({
    family_id: familyId,
    name: name.slice(0, 120),
    quantity: quantity ? quantity.slice(0, 40) : null,
  });
  if (error) return { error: "Impossible d'ajouter l'article." };
  revalidatePath("/", "layout");
  return {};
}

export async function toggleItem(formData: FormData) {
  const { supabase } = await getFamilyContext();
  await supabase
    .from("shopping_items")
    .update({ bought: formData.get("bought") !== "true" })
    .eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function deleteItem(formData: FormData) {
  const { supabase } = await getFamilyContext();
  await supabase.from("shopping_items").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function clearBought() {
  const { supabase, familyId } = await getFamilyContext();
  await supabase.from("shopping_items").delete().eq("family_id", familyId).eq("bought", true);
  revalidatePath("/", "layout");
}
