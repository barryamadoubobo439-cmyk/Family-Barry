"use server";

import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { getTimeZone, todayIn } from "@/lib/time";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/finance";
import { describeProposal } from "@/lib/assistant/engine";
import type { Proposal } from "@/lib/assistant/types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function nextDay(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Enregistre une opération préparée par l'assistant, après confirmation explicite de l'utilisateur.
 * Tout est revérifié ici (rôle, membre, cotisation, montant, date) : rien ne vient du modèle sans contrôle,
 * et les politiques RLS de Supabase s'appliquent en plus.
 */
export async function confirmAssistantProposal(p: Proposal): Promise<{ ok?: string; error?: string }> {
  const ctx = await getFamilyContext();
  if (ctx.profile.role !== "admin") return { error: "Seuls les administrateurs peuvent enregistrer ou supprimer des opérations." };
  const today = todayIn(await getTimeZone());
  const memberOk = (id: string | null) => id === null || ctx.members.some((m) => m.id === id);
  const amountOk = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 1e13;
  const dateOk = (d: unknown) => typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(d)) && d <= nextDay(today);

  let entryId: string | null = null;
  let action: string;

  if (p?.type === "entry") {
    if (!amountOk(p.amount)) return { error: "Montant invalide." };
    const kind = p.kind === "expense" ? "expense" : "income";
    if (!(kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).includes(p.category)) return { error: "Catégorie invalide." };
    if (!memberOk(p.memberId)) return { error: "Membre inconnu." };
    if (!dateOk(p.occurredOn)) return { error: "Date invalide." };
    const { data, error } = await ctx.supabase
      .from("finance_entries")
      .insert({
        family_id: ctx.familyId,
        kind,
        amount: p.amount,
        category: p.category,
        label: p.label ? String(p.label).trim().slice(0, 200) || null : null,
        occurred_on: p.occurredOn,
        member_id: p.memberId,
      })
      .select("id")
      .single();
    if (error || !data) return { error: "Impossible d'enregistrer l'opération." };
    entryId = data.id;
    action = kind === "income" ? "income" : "expense";
  } else if (p?.type === "payment") {
    if (!amountOk(p.amount)) return { error: "Montant invalide." };
    if (!p.memberId || !memberOk(p.memberId)) return { error: "Membre inconnu." };
    if (!dateOk(p.occurredOn)) return { error: "Date invalide." };
    const { data: contribution } = await ctx.supabase
      .from("contributions")
      .select("id, title")
      .eq("family_id", ctx.familyId)
      .eq("id", String(p.contributionId))
      .maybeSingle();
    if (!contribution) return { error: "Cotisation introuvable." };
    const { data, error } = await ctx.supabase
      .from("finance_entries")
      .insert({
        family_id: ctx.familyId,
        kind: "income",
        amount: p.amount,
        category: "Cotisation",
        label: contribution.title,
        occurred_on: p.occurredOn,
        member_id: p.memberId,
        contribution_id: contribution.id,
      })
      .select("id")
      .single();
    if (error || !data) return { error: "Impossible d'enregistrer le paiement." };
    entryId = data.id;
    action = "payment";
  } else if (p?.type === "delete") {
    const { data, error } = await ctx.supabase
      .from("finance_entries")
      .delete()
      .eq("family_id", ctx.familyId)
      .eq("id", String(p.entryId))
      .select("id");
    if (error) return { error: "Impossible de supprimer l'opération." };
    if (!data?.length) return { error: "Opération introuvable (déjà supprimée ?)." };
    entryId = data[0].id;
    action = "delete";
  } else {
    return { error: "Proposition invalide." };
  }

  await ctx.supabase.from("assistant_events").insert({
    family_id: ctx.familyId,
    kind: "confirm",
    action,
    entry_id: entryId,
    transcript: describeProposal(p).slice(0, 2000),
  });
  revalidatePath("/", "layout");
  return { ok: p.type === "delete" ? "Opération supprimée." : p.type === "payment" ? "Paiement enregistré." : p.kind === "income" ? "Recette enregistrée." : "Dépense enregistrée." };
}
