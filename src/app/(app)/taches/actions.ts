"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import type { ActionState } from "@/lib/action-state";

export async function addTask(_: ActionState, formData: FormData): Promise<ActionState> {
  const title = String(formData.get("title") ?? "").trim();
  const assignedTo = String(formData.get("assigned_to") ?? "") || null;
  const dueDate = String(formData.get("due_date") ?? "") || null;
  if (!title) return { error: "Décrivez la tâche." };

  const { supabase, familyId, members } = await getFamilyContext();
  if (assignedTo && !members.some((m) => m.id === assignedTo)) return { error: "Membre inconnu." };
  const { error } = await supabase.from("tasks").insert({
    family_id: familyId,
    title: title.slice(0, 200),
    assigned_to: assignedTo,
    due_date: dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null,
  });
  if (error) return { error: "Impossible d'ajouter la tâche." };
  revalidatePath("/", "layout");
  return {};
}

export async function toggleTask(formData: FormData) {
  const id = String(formData.get("id"));
  const done = formData.get("done") === "true";
  const { supabase } = await getFamilyContext();
  await supabase.from("tasks").update({ done: !done }).eq("id", id);
  revalidatePath("/", "layout");
}

export async function deleteTask(formData: FormData) {
  const { supabase } = await getFamilyContext();
  await supabase.from("tasks").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function clearDoneTasks() {
  const { supabase, familyId } = await getFamilyContext();
  await supabase.from("tasks").delete().eq("family_id", familyId).eq("done", true);
  revalidatePath("/", "layout");
}
