"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { founderErrorMessage } from "@/lib/founder";
import type { ActionState } from "@/lib/action-state";

export async function acceptFounderTransfer(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("founder_transfer_accept", { p_id: id });
  if (error) return { error: founderErrorMessage(error) };
  revalidatePath("/", "layout");
  redirect("/fondateur");
}
