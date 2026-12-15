"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFamilyContext } from "@/lib/data";
import { parseAmount } from "@/lib/money";
import type { ActionState } from "@/lib/action-state";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

async function adminContext() {
  const ctx = await getFamilyContext();
  if (ctx.profile.role !== "admin") return null;
  return ctx;
}

function refresh() {
  revalidatePath("/", "layout");
}

export async function addEntry(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return { error: "Seuls les administrateurs peuvent enregistrer des opérations." };
  const kind = formData.get("kind") === "expense" ? "expense" : "income";
  const amount = parseAmount(formData.get("amount"));
  const category = String(formData.get("category") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim();
  const occurredOn = String(formData.get("occurred_on") ?? "");
  const occurredTime = String(formData.get("occurred_time") ?? "");
  const memberId = String(formData.get("member_id") ?? "") || null;
  const beneficiaryId = String(formData.get("beneficiary_id") ?? "") || null;
  const beneficiaryName = beneficiaryId ? "" : String(formData.get("beneficiary_name") ?? "").trim();
  if (!amount) return { error: "Saisissez un montant valide (nombre entier, en francs guinéens)." };
  if (!category) return { error: "Choisissez une catégorie." };
  if (memberId && !ctx.members.some((m) => m.id === memberId)) return { error: "Membre inconnu." };
  if (beneficiaryId && !ctx.members.some((m) => m.id === beneficiaryId)) return { error: "Bénéficiaire inconnu." };

  const { error } = await ctx.supabase.from("finance_entries").insert({
    family_id: ctx.familyId,
    kind,
    amount,
    category: category.slice(0, 60),
    label: label ? label.slice(0, 200) : null,
    occurred_on: DATE.test(occurredOn) ? occurredOn : undefined,
    occurred_time: TIME.test(occurredTime) ? occurredTime : null,
    member_id: memberId,
    beneficiary_id: beneficiaryId,
    beneficiary_name: beneficiaryName ? beneficiaryName.slice(0, 120) : null,
  });
  if (error) return { error: "Impossible d'enregistrer l'opération." };
  refresh();
  return { ok: kind === "income" ? "Recette enregistrée." : "Dépense enregistrée." };
}

export async function deleteEntry(formData: FormData) {
  const ctx = await adminContext();
  if (!ctx) return;
  await ctx.supabase.from("finance_entries").delete().eq("id", String(formData.get("id")));
  refresh();
  if (formData.get("back") === "1") redirect("/finances");
}

export async function createContribution(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return { error: "Seuls les administrateurs peuvent créer une cotisation." };
  const title = String(formData.get("title") ?? "").trim();
  const amount = parseAmount(formData.get("amount_per_member"));
  const dueDate = String(formData.get("due_date") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!title) return { error: "Donnez un nom à la cotisation." };
  if (!amount) return { error: "Saisissez le montant attendu par membre." };

  const { data, error } = await ctx.supabase
    .from("contributions")
    .insert({
      family_id: ctx.familyId,
      title: title.slice(0, 120),
      amount_per_member: amount,
      due_date: DATE.test(dueDate) ? dueDate : null,
      notes: notes ? notes.slice(0, 1000) : null,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "Impossible de créer la cotisation." };
  refresh();
  redirect(`/finances/cotisations/${data.id}`);
}

export async function recordPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await adminContext();
  if (!ctx) return { error: "Seuls les administrateurs peuvent enregistrer un paiement." };
  const contributionId = String(formData.get("contribution_id") ?? "");
  const memberId = String(formData.get("member_id") ?? "");
  const amount = parseAmount(formData.get("amount"));
  const occurredOn = String(formData.get("occurred_on") ?? "");
  if (!ctx.members.some((m) => m.id === memberId)) return { error: "Choisissez un membre." };
  if (!amount) return { error: "Saisissez un montant valide." };

  const { data: contribution } = await ctx.supabase
    .from("contributions")
    .select("id, title")
    .eq("id", contributionId)
    .single();
  if (!contribution) return { error: "Cotisation introuvable." };

  const { error } = await ctx.supabase.from("finance_entries").insert({
    family_id: ctx.familyId,
    kind: "income",
    amount,
    category: "Cotisation",
    label: contribution.title,
    occurred_on: DATE.test(occurredOn) ? occurredOn : undefined,
    member_id: memberId,
    contribution_id: contribution.id,
  });
  if (error) return { error: "Impossible d'enregistrer le paiement." };
  refresh();
  return { ok: "Paiement enregistré." };
}

export async function setContributionArchived(formData: FormData) {
  const ctx = await adminContext();
  if (!ctx) return;
  await ctx.supabase
    .from("contributions")
    .update({ archived: formData.get("archived") === "true" })
    .eq("id", String(formData.get("id")));
  refresh();
}

export async function deleteContribution(formData: FormData) {
  const ctx = await adminContext();
  if (!ctx) return;
  await ctx.supabase.from("contributions").delete().eq("id", String(formData.get("id")));
  refresh();
  redirect("/finances?vue=cotisations");
}
