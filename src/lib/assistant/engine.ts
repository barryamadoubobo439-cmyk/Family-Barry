import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { amountsIn, nameMatches, textMentions } from "./numbers";
import type { Proposal, Turn } from "./types";

export const ASSISTANT_MODEL = "claude-haiku-5-5";

export function assistantEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

/** Demandes autorisées par famille et par mois (protège la facture). */
export function assistantMonthlyLimit() {
  const n = Number(process.env.ASSISTANT_MONTHLY_LIMIT ?? 500);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 500;
}
export const ASSISTANT_PER_MINUTE = 8;

type Member = { id: string; display_name: string; role: "admin" | "member" };
type ContributionRow = { id: string; title: string; amount_per_member: number; due_date: string | null; archived: boolean; created_at: string };

export type AssistantContext = {
  supabase: SupabaseClient;
  userId: string;
  userName: string;
  isAdmin: boolean;
  familyId: string;
  familyName: string;
  members: Member[];
  today: string; // AAAA-MM-JJ, fuseau de la famille
  timeZone: string;
};

/* ------------------------------------------------------------------ outils */

const nullableString = { type: ["string", "null"] } as const;
const PERIODS = ["today", "this_week", "this_month", "last_month", "this_year", "all", "custom"] as const;

const READ_TOOLS: Anthropic.Tool[] = [
  {
    name: "finance_summary",
    description:
      "Totaux de la famille sur une période : recettes, dépenses, solde de la période, répartition par catégorie, et solde global de la caisse. Utilise-le pour toute question de total, de solde ou de dépenses d'une période.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        period: { type: "string", enum: [...PERIODS], description: "Période. « custom » exige start_date et end_date." },
        start_date: { ...nullableString, description: "AAAA-MM-JJ, seulement pour custom" },
        end_date: { ...nullableString, description: "AAAA-MM-JJ, seulement pour custom" },
      },
      required: ["period", "start_date", "end_date"],
      additionalProperties: false,
    },
  },
  {
    name: "list_operations",
    description:
      "Liste les opérations (recettes et dépenses), les plus récentes d'abord, avec leur identifiant. Filtres facultatifs : type, membre, catégorie, période.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["income", "expense", "any"] },
        member_id: { ...nullableString, description: "Identifiant exact d'un membre de la liste, ou null" },
        category: { ...nullableString, description: "Catégorie exacte, ou null" },
        period: { type: "string", enum: [...PERIODS] },
        start_date: nullableString,
        end_date: nullableString,
        limit: { type: "integer", enum: [5, 10, 20, 50] },
      },
      required: ["kind", "member_id", "category", "period", "start_date", "end_date", "limit"],
      additionalProperties: false,
    },
  },
  {
    name: "contribution_status",
    description:
      "État d'une cotisation : pour chaque membre, montant attendu, montant payé et statut (payé, partiel, non payé). Utilise-le pour « qui n'a pas encore payé ? ».",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        contribution_id: { ...nullableString, description: "Identifiant d'une cotisation de la liste, ou null pour la plus récente en cours" },
      },
      required: ["contribution_id"],
      additionalProperties: false,
    },
  },
  {
    name: "member_summary",
    description: "Situation financière d'un membre : total cotisé, cotisations payées ou non, dépenses à son nom, dernières opérations.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { member_id: { type: "string", description: "Identifiant exact d'un membre de la liste" } },
      required: ["member_id"],
      additionalProperties: false,
    },
  },
];

const WRITE_TOOLS: Anthropic.Tool[] = [
  {
    name: "propose_operation",
    description:
      "PRÉPARE (sans l'enregistrer) une recette ou une dépense. L'utilisateur verra un récapitulatif et devra confirmer lui-même. N'utilise que des informations réellement dites par l'utilisateur. Pour le paiement d'une cotisation en cours, utilise plutôt propose_contribution_payment.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["income", "expense"] },
        amount: { type: "integer", description: "Montant en francs guinéens, exactement celui dit par l'utilisateur" },
        amount_as_spoken: { type: "string", description: "Le montant tel que l'utilisateur l'a dit ou écrit, mot pour mot (ex. « 100 000 », « cent mille »)" },
        category: { type: "string", enum: [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES] },
        label: { ...nullableString, description: "Courte description reprise des mots de l'utilisateur, ou null" },
        member_id: { ...nullableString, description: "Identifiant du membre concerné s'il a été nommé, sinon null" },
        member_name_as_spoken: { ...nullableString, description: "Le prénom tel que l'utilisateur l'a dit, ou « moi », ou null" },
        occurred_on: { ...nullableString, description: "AAAA-MM-JJ si l'utilisateur a donné une date (aujourd'hui, hier, le 3…), sinon null (= aujourd'hui)" },
      },
      required: ["kind", "amount", "amount_as_spoken", "category", "label", "member_id", "member_name_as_spoken", "occurred_on"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_contribution_payment",
    description:
      "PRÉPARE (sans l'enregistrer) le paiement d'un membre pour une cotisation de la liste. L'utilisateur devra confirmer.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        contribution_id: { type: "string", description: "Identifiant d'une cotisation de la liste" },
        member_id: { type: "string" },
        member_name_as_spoken: { type: "string", description: "Le prénom tel que l'utilisateur l'a dit, ou « moi »" },
        amount: { type: "integer" },
        amount_as_spoken: { type: "string" },
        occurred_on: nullableString,
      },
      required: ["contribution_id", "member_id", "member_name_as_spoken", "amount", "amount_as_spoken", "occurred_on"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_delete_operation",
    description:
      "PRÉPARE (sans l'exécuter) la suppression d'une opération existante, identifiée avec list_operations. L'utilisateur devra confirmer.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { operation_id: { type: "string" } },
      required: ["operation_id"],
      additionalProperties: false,
    },
  },
];

export function toolsFor(isAdmin: boolean): Anthropic.Tool[] {
  return isAdmin ? [...READ_TOOLS, ...WRITE_TOOLS] : READ_TOOLS;
}

/* ---------------------------------------------------------------- consignes */

export const SYSTEM_PROMPT = `Tu es « l'Assistant IA Family Barry », l'assistant financier d'une famille guinéenne. Tu parles français, simplement et chaleureusement, comme à un proche qui n'est pas à l'aise avec la technologie.

La monnaie est le franc guinéen (GNF, noté « FG »). Les montants sont des entiers, sans centimes. Écris-les avec des espaces : 1 500 000 FG.

Tu disposes d'outils reliés aux vraies données de la famille. Règles absolues :
- Réponds uniquement à partir des résultats des outils et du contexte fourni. N'invente jamais un montant, un nom, une date, une opération ou un total. Si une information manque, dis-le.
- Pour toute question chiffrée, appelle d'abord l'outil adapté, puis réponds en une à trois phrases courtes.
- Les membres sont identifiés par leur identifiant dans la liste du contexte. Si un prénom prononcé ne correspond à aucun membre, ou à plusieurs, demande de préciser. Ne choisis jamais au hasard.
- Pour enregistrer quelque chose, tu ne peux que PRÉPARER l'opération avec un outil propose_* : rien n'est enregistré tant que l'utilisateur n'a pas touché « Confirmer » sur le récapitulatif. Ne dis donc jamais « c'est enregistré » : dis « Vérifiez le récapitulatif et touchez Confirmer ».
- Le montant d'une opération doit être exactement celui que l'utilisateur a dit. S'il n'a pas donné de montant, demande-le. Ne déduis jamais un montant d'une cotisation ou d'une autre opération.
- « Cotiser », « payer sa cotisation » : si une cotisation en cours correspond, utilise propose_contribution_payment ; s'il y en a plusieurs possibles, demande laquelle ; s'il n'y en a aucune, prépare une recette de catégorie « Cotisation » avec le membre.
- « Dépenser », « acheter », « payer » une facture : c'est une dépense. Choisis la catégorie la plus proche (les courses de nourriture vont dans « Alimentation »).
- Une phrase peut contenir plusieurs opérations : prépare-les toutes.
- Si un outil répond par une erreur, explique-la simplement et pose la question nécessaire.
- Si l'utilisateur n'est pas administrateur, il peut tout consulter mais ne peut rien enregistrer ni supprimer : dis-lui gentiment de demander à un administrateur.
- Ne parle que des finances et de l'organisation de la famille. Pas de mise en forme Markdown (pas d'astérisques, pas de titres) : ta réponse peut être lue à voix haute.`;

export function contextPrompt(ctx: AssistantContext, contributions: ContributionRow[]) {
  const members = ctx.members
    .map((m) => `- ${m.display_name} (id: ${m.id}${m.role === "admin" ? ", administrateur" : ""}${m.id === ctx.userId ? ", c'est l'utilisateur" : ""})`)
    .join("\n");
  const open = contributions.filter((c) => !c.archived);
  const contribs = open.length
    ? open
        .map((c) => `- « ${c.title} » (id: ${c.id}) : ${formatMoney(c.amount_per_member)} par membre${c.due_date ? `, échéance ${c.due_date}` : ""}`)
        .join("\n")
    : "- aucune cotisation en cours";
  return `Contexte (données réelles) :
Famille : ${ctx.familyName}
Date d'aujourd'hui : ${ctx.today} (${weekday(ctx.today)})
Utilisateur : ${ctx.userName} — ${ctx.isAdmin ? "administrateur (peut préparer des opérations)" : "membre (consultation seulement)"}
Membres de la famille :
${members}
Cotisations en cours :
${contribs}
Catégories de recettes : ${INCOME_CATEGORIES.join(", ")}
Catégories de dépenses : ${EXPENSE_CATEGORIES.join(", ")}`;
}

function weekday(day: string) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

/* ------------------------------------------------------------------ dates */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function periodRange(period: string, start: string | null, end: string | null, today: string): [string | null, string | null, string] {
  const month = today.slice(0, 7);
  switch (period) {
    case "today":
      return [today, today, "aujourd'hui"];
    case "this_week": {
      const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
      return [addDays(today, -dow), today, "cette semaine"];
    }
    case "this_month":
      return [`${month}-01`, today, "ce mois-ci"];
    case "last_month": {
      const d = new Date(`${month}-01T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 1);
      const s = d.toISOString().slice(0, 10);
      return [s, addDays(`${month}-01`, -1), "le mois dernier"];
    }
    case "this_year":
      return [`${today.slice(0, 4)}-01-01`, today, "cette année"];
    case "custom":
      if (start && DATE.test(start) && end && DATE.test(end)) return [start, end, `du ${start} au ${end}`];
      return [null, null, "depuis le début"];
    default:
      return [null, null, "depuis le début"];
  }
}

/* ------------------------------------------------------------- exécution */

type ToolOutcome = { result: unknown; isError?: boolean; proposal?: Proposal };

type EntryRow = {
  id: string;
  kind: "income" | "expense";
  amount: number;
  category: string;
  label: string | null;
  occurred_on: string;
  member_id: string | null;
  contribution_id: string | null;
};

const fm = (n: number) => formatMoney(n);

async function runTool(
  name: string,
  input: Record<string, unknown>,
  ctx: AssistantContext,
  contributions: ContributionRow[],
  userText: string,
): Promise<ToolOutcome> {
  const { supabase } = ctx;
  const memberName = (id: string | null) => ctx.members.find((m) => m.id === id)?.display_name ?? null;
  const fail = (message: string): ToolOutcome => ({ result: { erreur: message }, isError: true });

  if (name === "finance_summary") {
    const [from, to, label] = periodRange(String(input.period), input.start_date as string | null, input.end_date as string | null, ctx.today);
    let q = supabase.from("finance_entries").select("kind, amount, category").eq("family_id", ctx.familyId);
    if (from) q = q.gte("occurred_on", from);
    if (to) q = q.lte("occurred_on", to);
    const [{ data, error }, { data: all }] = await Promise.all([q.limit(10000), supabase.rpc("finance_summary")]);
    if (error) return fail("Lecture des finances impossible.");
    const rows = (data ?? []) as { kind: string; amount: number; category: string }[];
    const income = rows.filter((r) => r.kind === "income").reduce((s, r) => s + r.amount, 0);
    const expense = rows.filter((r) => r.kind === "expense").reduce((s, r) => s + r.amount, 0);
    const byCat: Record<string, number> = {};
    for (const r of rows) byCat[`${r.kind === "income" ? "recette" : "dépense"} · ${r.category}`] = (byCat[`${r.kind === "income" ? "recette" : "dépense"} · ${r.category}`] ?? 0) + r.amount;
    const overall = (all as { balance: number }[] | null)?.[0]?.balance ?? 0;
    return {
      result: {
        periode: label,
        du: from,
        au: to,
        nombre_operations: rows.length,
        total_recettes: fm(income),
        total_depenses: fm(expense),
        solde_de_la_periode: fm(income - expense),
        par_categorie: Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, fm(v)])),
        solde_global_de_la_caisse: fm(Number(overall)),
      },
    };
  }

  if (name === "list_operations") {
    const [from, to, label] = periodRange(String(input.period), input.start_date as string | null, input.end_date as string | null, ctx.today);
    let q = supabase
      .from("finance_entries")
      .select("id, kind, amount, category, label, occurred_on, member_id, contribution_id")
      .eq("family_id", ctx.familyId)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(Math.min(Number(input.limit) || 10, 50));
    if (input.kind === "income" || input.kind === "expense") q = q.eq("kind", input.kind);
    if (input.member_id) {
      if (!memberName(String(input.member_id))) return fail("Membre inconnu : utilise un identifiant de la liste.");
      q = q.eq("member_id", String(input.member_id));
    }
    if (input.category) q = q.eq("category", String(input.category));
    if (from) q = q.gte("occurred_on", from);
    if (to) q = q.lte("occurred_on", to);
    const { data, error } = await q;
    if (error) return fail("Lecture des opérations impossible.");
    const titles = Object.fromEntries(contributions.map((c) => [c.id, c.title]));
    return {
      result: {
        periode: label,
        operations: ((data ?? []) as EntryRow[]).map((e) => ({
          id: e.id,
          date: e.occurred_on,
          type: e.kind === "income" ? "recette" : "dépense",
          montant: fm(e.amount),
          categorie: e.category,
          libelle: e.label,
          membre: memberName(e.member_id),
          cotisation: e.contribution_id ? titles[e.contribution_id] ?? null : null,
        })),
      },
    };
  }

  if (name === "contribution_status") {
    const id = input.contribution_id ? String(input.contribution_id) : null;
    const contribution = id
      ? contributions.find((c) => c.id === id)
      : contributions.filter((c) => !c.archived).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!contribution) return fail(id ? "Cotisation introuvable." : "Aucune cotisation en cours dans la famille.");
    const { data, error } = await supabase
      .from("finance_entries")
      .select("member_id, amount")
      .eq("family_id", ctx.familyId)
      .eq("contribution_id", contribution.id);
    if (error) return fail("Lecture des paiements impossible.");
    const paid: Record<string, number> = {};
    for (const r of (data ?? []) as { member_id: string; amount: number }[]) paid[r.member_id] = (paid[r.member_id] ?? 0) + r.amount;
    const rows = ctx.members.map((m) => {
      const p = paid[m.id] ?? 0;
      const status = p >= contribution.amount_per_member ? "payé" : p > 0 ? "partiel" : "non payé";
      return { membre: m.display_name, attendu: fm(contribution.amount_per_member), paye: fm(p), reste: fm(Math.max(0, contribution.amount_per_member - p)), statut: status };
    });
    return {
      result: {
        cotisation: contribution.title,
        echeance: contribution.due_date,
        montant_par_membre: fm(contribution.amount_per_member),
        membres: rows,
        nombre_non_payes: rows.filter((r) => r.statut !== "payé").length,
      },
    };
  }

  if (name === "member_summary") {
    const id = String(input.member_id);
    const nameOf = memberName(id);
    if (!nameOf) return fail("Membre inconnu : utilise un identifiant de la liste.");
    const { data, error } = await supabase
      .from("finance_entries")
      .select("id, kind, amount, category, label, occurred_on, member_id, contribution_id")
      .eq("family_id", ctx.familyId)
      .eq("member_id", id)
      .order("occurred_on", { ascending: false });
    if (error) return fail("Lecture impossible.");
    const rows = (data ?? []) as EntryRow[];
    const contributed = rows.filter((r) => r.kind === "income" && (r.contribution_id || r.category === "Cotisation")).reduce((s, r) => s + r.amount, 0);
    const income = rows.filter((r) => r.kind === "income").reduce((s, r) => s + r.amount, 0);
    const expense = rows.filter((r) => r.kind === "expense").reduce((s, r) => s + r.amount, 0);
    const perContribution = contributions
      .filter((c) => !c.archived)
      .map((c) => {
        const p = rows.filter((r) => r.contribution_id === c.id).reduce((s, r) => s + r.amount, 0);
        return { cotisation: c.title, attendu: fm(c.amount_per_member), paye: fm(p), statut: p >= c.amount_per_member ? "payé" : p > 0 ? "partiel" : "non payé" };
      });
    return {
      result: {
        membre: nameOf,
        total_cotise: fm(contributed),
        total_recettes_a_son_nom: fm(income),
        total_depenses_a_son_nom: fm(expense),
        cotisations_en_cours: perContribution,
        dernieres_operations: rows.slice(0, 5).map((e) => ({ date: e.occurred_on, type: e.kind === "income" ? "recette" : "dépense", montant: fm(e.amount), categorie: e.category, libelle: e.label })),
      },
    };
  }

  /* ---------------- outils de préparation (administrateurs uniquement) ---------------- */
  if (!ctx.isAdmin) return fail("Seuls les administrateurs peuvent enregistrer ou supprimer des opérations.");

  const checkAmount = (): number | ToolOutcome => {
    const amount = Number(input.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0) return fail("Montant invalide.");
    if (!amountsIn(userText).has(amount)) {
      return fail(`Le montant ${fm(amount)} n'a pas été dit par l'utilisateur. Demande-lui le montant exact.`);
    }
    return amount;
  };
  const checkMember = (id: string | null, spoken: string | null): string | null | ToolOutcome => {
    if (!id) return null;
    const m = ctx.members.find((x) => x.id === id);
    if (!m) return fail("Membre inconnu : utilise un identifiant de la liste.");
    const said = (spoken ?? "").trim();
    const self = m.id === ctx.userId && /^(moi|je|j)$/i.test(said);
    if (!self && !(said && textMentions(userText, said) && nameMatches(said, m.display_name))) {
      return fail(`Le membre ${m.display_name} n'a pas été clairement nommé. Demande à l'utilisateur de qui il s'agit.`);
    }
    return m.id;
  };
  const checkDate = (raw: unknown): string | ToolOutcome => {
    if (raw == null || raw === "") return ctx.today;
    const d = String(raw);
    if (!DATE.test(d) || Number.isNaN(Date.parse(d))) return fail("Date invalide.");
    if (d > addDays(ctx.today, 1)) return fail("La date est dans le futur. Demande la bonne date.");
    if (d < "2000-01-01") return fail("Date invalide.");
    return d;
  };
  const isOutcome = (v: unknown): v is ToolOutcome => typeof v === "object" && v !== null && "result" in v;

  if (name === "propose_operation") {
    const amount = checkAmount();
    if (isOutcome(amount)) return amount;
    const kind = input.kind === "expense" ? "expense" : "income";
    const category = String(input.category);
    const allowed = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!allowed.includes(category)) return fail(`Catégorie incompatible avec une ${kind === "income" ? "recette" : "dépense"}.`);
    const memberId = checkMember((input.member_id as string | null) ?? null, (input.member_name_as_spoken as string | null) ?? null);
    if (isOutcome(memberId)) return memberId;
    const occurredOn = checkDate(input.occurred_on);
    if (isOutcome(occurredOn)) return occurredOn;
    const proposal: Proposal = {
      id: crypto.randomUUID(),
      type: "entry",
      kind,
      amount,
      category,
      label: input.label ? String(input.label).slice(0, 200) : null,
      memberId,
      memberName: memberName(memberId),
      occurredOn,
    };
    return { result: { statut: "préparé, en attente de confirmation de l'utilisateur", recapitulatif: describeProposal(proposal) }, proposal };
  }

  if (name === "propose_contribution_payment") {
    const contribution = contributions.find((c) => c.id === String(input.contribution_id) && !c.archived);
    if (!contribution) return fail("Cotisation introuvable ou archivée.");
    const amount = checkAmount();
    if (isOutcome(amount)) return amount;
    const memberId = checkMember(String(input.member_id), String(input.member_name_as_spoken ?? ""));
    if (isOutcome(memberId)) return memberId;
    if (!memberId) return fail("Indique le membre qui a payé.");
    const occurredOn = checkDate(input.occurred_on);
    if (isOutcome(occurredOn)) return occurredOn;
    const proposal: Proposal = {
      id: crypto.randomUUID(),
      type: "payment",
      contributionId: contribution.id,
      contributionTitle: contribution.title,
      memberId,
      memberName: memberName(memberId) ?? "",
      amount,
      occurredOn,
    };
    return { result: { statut: "préparé, en attente de confirmation de l'utilisateur", recapitulatif: describeProposal(proposal) }, proposal };
  }

  if (name === "propose_delete_operation") {
    const { data } = await supabase
      .from("finance_entries")
      .select("id, kind, amount, category, label, occurred_on, member_id, contribution_id")
      .eq("family_id", ctx.familyId)
      .eq("id", String(input.operation_id))
      .maybeSingle<EntryRow>();
    if (!data) return fail("Opération introuvable. Utilise list_operations pour trouver la bonne.");
    const proposal: Proposal = {
      id: crypto.randomUUID(),
      type: "delete",
      entryId: data.id,
      summary: `${data.kind === "income" ? "Recette" : "Dépense"} de ${fm(data.amount)} · ${data.category}${data.label ? ` (${data.label})` : ""} · ${data.occurred_on}${data.member_id ? ` · ${memberName(data.member_id) ?? ""}` : ""}`,
    };
    return { result: { statut: "suppression préparée, en attente de confirmation", operation: proposal.summary }, proposal };
  }

  return fail(`Outil inconnu : ${name}`);
}

export function describeProposal(p: Proposal): string {
  if (p.type === "entry")
    return `${p.kind === "income" ? "Recette" : "Dépense"} de ${fm(p.amount)} · ${p.category}${p.label ? ` (${p.label})` : ""}${p.memberName ? ` · ${p.memberName}` : ""} · ${p.occurredOn}`;
  if (p.type === "payment") return `Paiement de ${fm(p.amount)} par ${p.memberName} · cotisation « ${p.contributionTitle} » · ${p.occurredOn}`;
  return `Suppression : ${p.summary}`;
}

/* ------------------------------------------------------------------ boucle */

export type AssistantResult = {
  reply: string;
  proposals: Proposal[];
  usage: { input: number; output: number; cacheRead: number };
};

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim(), maxRetries: 2, timeout: 45_000 });
  return client;
}

export async function runAssistant(ctx: AssistantContext, turns: Turn[]): Promise<AssistantResult> {
  const { data: contribRows } = await ctx.supabase
    .from("contributions")
    .select("id, title, amount_per_member, due_date, archived, created_at")
    .eq("family_id", ctx.familyId)
    .order("created_at", { ascending: false });
  const contributions = (contribRows ?? []) as ContributionRow[];

  // Tout ce que l'utilisateur a dit dans cette conversation : seule source admise pour montants et prénoms.
  const userText = turns.filter((t) => t.role === "user").map((t) => t.text).join("\n");

  const messages: Anthropic.MessageParam[] = [];
  for (const t of turns) {
    const last = messages[messages.length - 1];
    if (last && last.role === t.role) last.content = `${last.content as string}\n${t.text}`;
    else messages.push({ role: t.role, content: t.text });
  }
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) return { reply: "Je n'ai rien entendu. Réessayez.", proposals: [], usage: { input: 0, output: 0, cacheRead: 0 } };

  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
    { type: "text", text: contextPrompt(ctx, contributions) },
  ];
  const tools = toolsFor(ctx.isAdmin);
  const proposals: Proposal[] = [];
  const usage = { input: 0, output: 0, cacheRead: 0 };

  for (let step = 0; step < 6; step++) {
    const response = await anthropic().messages.create({
      model: ASSISTANT_MODEL,
      max_tokens: 4000,
      output_config: { effort: "medium" },
      system,
      tools,
      messages,
    });
    usage.input += response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0);
    usage.output += response.usage.output_tokens;
    usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;

    if (response.stop_reason === "refusal") {
      return { reply: "Je ne peux pas répondre à cette demande. Reformulez-la, en parlant des finances de la famille.", proposals, usage };
    }
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (response.stop_reason !== "tool_use") {
      return { reply: text || (proposals.length ? "Vérifiez le récapitulatif ci-dessous, puis touchez Confirmer." : "Je n'ai pas compris. Pouvez-vous reformuler ?"), proposals, usage };
    }

    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      let outcome: ToolOutcome;
      try {
        outcome = await runTool(block.name, (block.input ?? {}) as Record<string, unknown>, ctx, contributions, userText);
      } catch {
        outcome = { result: { erreur: "Erreur technique pendant la lecture des données." }, isError: true };
      }
      if (outcome.proposal) proposals.push(outcome.proposal);
      results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(outcome.result), is_error: outcome.isError });
    }
    messages.push({ role: "user", content: results });
  }
  return { reply: "La demande est trop longue à traiter. Posez une question plus simple.", proposals, usage };
}
