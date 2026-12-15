import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { ActionForm, SubmitButton } from "@/components/form";
import { getFamilyContext } from "@/lib/data";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Contribution, type FinanceEntry } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { formatDueDate, getTimeZone, nowTimeIn, todayIn } from "@/lib/time";
import { Avatar } from "@/components/avatar";
import { Disclosure } from "@/components/disclosure";
import { addEntry, createContribution, deleteEntry } from "./actions";

export const metadata: Metadata = { title: "Finances" };

const TYPES = [
  { key: "", label: "Tout" },
  { key: "recettes", label: "Recettes" },
  { key: "depenses", label: "Dépenses" },
] as const;

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="card p-3 text-center sm:p-4">
      <span className={`block text-base font-bold break-words sm:text-xl ${tone}`}>{value}</span>
      <span className="text-xs text-stone-600">{label}</span>
    </div>
  );
}

export default async function FinancesPage({ searchParams }: PageProps<"/finances">) {
  const params = await searchParams;
  const view = params.vue === "cotisations" ? "cotisations" : "operations";
  const type = params.type === "recettes" || params.type === "depenses" ? params.type : "";
  const month = typeof params.mois === "string" && /^\d{4}-\d{2}$/.test(params.mois) ? params.mois : "";

  const { supabase, familyId, members, profile, family } = await getFamilyContext();
  const isAdmin = profile.role === "admin";
  const currency = family.currency;
  const money = (n: number) => formatMoney(n, currency);
  const tz = await getTimeZone();
  const today = todayIn(tz);
  const now = nowTimeIn(tz);
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  const { data: summaryRows } = await supabase.rpc("finance_summary");
  const summary = (summaryRows as { total_income: number; total_expense: number; balance: number }[] | null)?.[0] ?? {
    total_income: 0,
    total_expense: 0,
    balance: 0,
  };

  const tabLink = (vue: string) => (vue === "operations" ? "/finances" : `/finances?vue=${vue}`);

  return (
    <div className="space-y-6">
      <h1 className="page-title">Finances</h1>

      <section className="card bg-gradient-to-br from-brand-600 to-brand-700 text-white">
        <p className="text-sm text-white/80">Solde de la famille</p>
        <p className="mt-1 text-3xl font-extrabold tracking-tight break-words">{money(summary.balance)}</p>
      </section>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Total des recettes" value={money(summary.total_income)} tone="text-emerald-700" />
        <Stat label="Total des dépenses" value={money(summary.total_expense)} tone="text-red-700" />
      </div>

      <div className="grid grid-cols-2 rounded-xl bg-stone-200/70 p-1 text-sm font-medium">
        {(["operations", "cotisations"] as const).map((v) => (
          <Link
            key={v}
            href={tabLink(v)}
            aria-current={view === v ? "page" : undefined}
            className={`rounded-lg py-2 text-center ${view === v ? "bg-white shadow-sm" : "text-stone-600"}`}
          >
            {v === "operations" ? "Opérations" : "Cotisations"}
          </Link>
        ))}
      </div>

      {view === "operations" ? (
        <Operations
          isAdmin={isAdmin}
          type={type}
          month={month}
          today={today}
          now={now}
          money={money}
          names={names}
          members={members}
          supabase={supabase}
          familyId={familyId}
        />
      ) : (
        <Contributions isAdmin={isAdmin} money={money} memberCount={members.length} supabase={supabase} familyId={familyId} />
      )}

      {!isAdmin && (
        <p className="text-center text-xs text-stone-500">
          Les opérations sont enregistrées par les administrateurs de la famille.
        </p>
      )}
    </div>
  );
}

type Supabase = Awaited<ReturnType<typeof getFamilyContext>>["supabase"];

async function Operations({
  isAdmin,
  type,
  month,
  today,
  now,
  money,
  names,
  members,
  supabase,
  familyId,
}: {
  isAdmin: boolean;
  type: "" | "recettes" | "depenses";
  month: string;
  today: string;
  now: string;
  money: (n: number) => string;
  names: Map<string, string>;
  members: { id: string; display_name: string }[];
  supabase: Supabase;
  familyId: string;
}) {
  let query = supabase
    .from("finance_entries")
    .select("id, kind, amount, category, label, occurred_on, member_id, contribution_id")
    .eq("family_id", familyId);
  if (type) query = query.eq("kind", type === "recettes" ? "income" : "expense");
  if (month) {
    const [y, m] = month.split("-").map(Number) as [number, number];
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    query = query.gte("occurred_on", `${month}-01`).lt("occurred_on", `${next}-01`);
  }
  const { data } = await query
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(month ? 500 : 100)
    .returns<FinanceEntry[]>();
  const entries = data ?? [];
  const periodIncome = entries.filter((e) => e.kind === "income").reduce((s, e) => s + e.amount, 0);
  const periodExpense = entries.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0);

  const filterHref = (next: { type?: string; mois?: string }) => {
    const p = new URLSearchParams();
    const t = next.type ?? type;
    const mo = next.mois ?? month;
    if (t) p.set("type", t);
    if (mo) p.set("mois", mo);
    const qs = p.toString();
    return qs ? `/finances?${qs}` : "/finances";
  };

  return (
    <>
      {isAdmin && (
        <Disclosure
          className="card group"
          initiallyOpen={entries.length === 0}
          summary={
            <>
              <span className="text-brand-700">＋</span> Nouvelle opération
            </>
          }
        >
          <ActionForm action={addEntry} className="mt-4 grid gap-3 sm:grid-cols-2">
            <fieldset className="sm:col-span-2">
              <legend className="label">Type</legend>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800">
                  <input type="radio" name="kind" value="income" defaultChecked className="sr-only" />↗ Recette
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-300 px-3 py-2 text-sm font-medium has-[:checked]:border-red-500 has-[:checked]:bg-red-50 has-[:checked]:text-red-800">
                  <input type="radio" name="kind" value="expense" className="sr-only" />↘ Dépense
                </label>
              </div>
            </fieldset>
            <div>
              <label htmlFor="amount" className="label">
                Montant (GNF)
              </label>
              <input
                id="amount"
                name="amount"
                required
                inputMode="numeric"
                pattern="[0-9 .]*"
                placeholder="Ex. 500 000"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="category" className="label">
                Catégorie
              </label>
              <input id="category" name="category" required maxLength={60} list="categories" className="input" />
              <datalist id="categories">
                {[...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="label" className="label">
                Motif <span className="font-normal text-stone-400">(facultatif)</span>
              </label>
              <input id="label" name="label" maxLength={200} placeholder="Ex. Frais de scolarité de Fatou" className="input" />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <div>
                <label htmlFor="occurred_on" className="label">
                  Date
                </label>
                <input id="occurred_on" name="occurred_on" type="date" defaultValue={today} className="input" />
              </div>
              <div>
                <label htmlFor="occurred_time" className="label">
                  Heure
                </label>
                <input id="occurred_time" name="occurred_time" type="time" defaultValue={now} className="input" />
              </div>
            </div>
            <div>
              <label htmlFor="member_id" className="label">
                Dépôt ou retrait effectué par <span className="font-normal text-stone-400">(facultatif)</span>
              </label>
              <select id="member_id" name="member_id" defaultValue="" className="input">
                <option value="">—</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="beneficiary_id" className="label">
                Reçu ou dépensé par <span className="font-normal text-stone-400">(facultatif)</span>
              </label>
              <select id="beneficiary_id" name="beneficiary_id" defaultValue="" className="input">
                <option value="">—</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="beneficiary_name" className="label">
                Ou bénéficiaire hors famille <span className="font-normal text-stone-400">(facultatif)</span>
              </label>
              <input
                id="beneficiary_name"
                name="beneficiary_name"
                maxLength={120}
                placeholder="Ex. École Les Palmiers, pharmacie…"
                className="input"
              />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton>
            </div>
          </ActionForm>
        </Disclosure>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {TYPES.map((t) => (
            <Link
              key={t.key}
              href={filterHref({ type: t.key })}
              className={`rounded-full px-3 py-1 text-sm font-medium ${
                type === t.key ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"
              }`}
            >
              {t.label}
            </Link>
          ))}
          <form action="/finances" className="ml-auto flex items-center gap-2">
            {type && <input type="hidden" name="type" value={type} />}
            <label htmlFor="mois" className="sr-only">
              Mois
            </label>
            <input id="mois" name="mois" type="month" defaultValue={month} className="input w-auto py-1" />
            <button className="btn-secondary py-1 text-xs">Filtrer</button>
            {month && (
              <Link href={filterHref({ mois: "" })} className="text-xs text-stone-500 underline">
                Tous les mois
              </Link>
            )}
          </form>
        </div>

        {month && (
          <p className="text-sm text-stone-600">
            Sur la période : <span className="font-semibold text-emerald-700">+{money(periodIncome)}</span> ·{" "}
            <span className="font-semibold text-red-700">−{money(periodExpense)}</span>
          </p>
        )}

        {entries.length > 0 && <p className="text-xs text-stone-500">Touchez une opération pour voir tous ses détails.</p>}
        {entries.length === 0 ? (
          <p className="card text-center text-stone-500">Aucune opération.</p>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center gap-1 pr-2">
                <Link
                  href={`/finances/operations/${e.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 transition hover:bg-stone-50 active:bg-stone-100"
                  aria-label={`${e.kind === "income" ? "Recette" : "Dépense"} de ${money(e.amount)} : ${e.label || e.category}. Voir le détail`}
                >
                  <span className="relative shrink-0">
                    <span
                      aria-hidden
                      className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${
                        e.kind === "income" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                      }`}
                    >
                      {e.kind === "income" ? "↗" : "↘"}
                    </span>
                    {e.member_id && names.get(e.member_id) && (
                      <Avatar
                        id={e.member_id}
                        name={names.get(e.member_id)!}
                        size="xs"
                        className="absolute -right-1 -bottom-1 ring-2 ring-white"
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{e.label || e.category}</p>
                    <p className="truncate text-xs text-stone-500">
                      {formatDueDate(e.occurred_on)} · {e.category}
                      {e.member_id && names.get(e.member_id) ? ` · ${names.get(e.member_id)}` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-right text-sm font-semibold tabular-nums ${
                      e.kind === "income" ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {e.kind === "income" ? "+" : "−"}
                    {money(e.amount)}
                  </span>
                  <span aria-hidden className="shrink-0 text-stone-300">
                    ›
                  </span>
                </Link>
                {isAdmin && (
                  <form action={deleteEntry}>
                    <input type="hidden" name="id" value={e.id} />
                    <ConfirmButton
                      className="btn-icon"
                      label="Supprimer l’opération"
                      message="Supprimer définitivement cette opération ?"
                    >
                      ✕
                    </ConfirmButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function Contributions({
  isAdmin,
  money,
  memberCount,
  supabase,
  familyId,
}: {
  isAdmin: boolean;
  money: (n: number) => string;
  memberCount: number;
  supabase: Supabase;
  familyId: string;
}) {
  const [{ data: contributions }, { data: payments }] = await Promise.all([
    supabase
      .from("contributions")
      .select("id, title, amount_per_member, due_date, notes, archived")
      .eq("family_id", familyId)
      .order("archived")
      .order("created_at", { ascending: false })
      .returns<Contribution[]>(),
    supabase
      .from("finance_entries")
      .select("contribution_id, amount")
      .eq("family_id", familyId)
      .not("contribution_id", "is", null)
      .returns<{ contribution_id: string; amount: number }[]>(),
  ]);
  const collected = new Map<string, number>();
  for (const p of payments ?? []) collected.set(p.contribution_id, (collected.get(p.contribution_id) ?? 0) + p.amount);

  return (
    <>
      {isAdmin && (
        <Disclosure
          className="card"
          initiallyOpen={!contributions?.length}
          summary={
            <>
              <span className="text-brand-700">＋</span> Nouvelle cotisation
            </>
          }
        >
          <ActionForm action={createContribution} keepValues className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="title" className="label">
                Nom
              </label>
              <input id="title" name="title" required maxLength={120} placeholder="Ex. Cotisation de janvier 2027" className="input" />
            </div>
            <div>
              <label htmlFor="amount_per_member" className="label">
                Montant par membre (GNF)
              </label>
              <input
                id="amount_per_member"
                name="amount_per_member"
                required
                inputMode="numeric"
                pattern="[0-9 .]*"
                placeholder="Ex. 200 000"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="due_date" className="label">
                Date limite <span className="font-normal text-stone-400">(facultatif)</span>
              </label>
              <input id="due_date" name="due_date" type="date" className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="notes" className="label">
                Objet <span className="font-normal text-stone-400">(facultatif)</span>
              </label>
              <textarea id="notes" name="notes" maxLength={1000} rows={2} className="input" />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton pendingText="Création…">Créer la cotisation</SubmitButton>
            </div>
          </ActionForm>
        </Disclosure>
      )}

      {!contributions?.length ? (
        <p className="card text-center text-stone-500">Aucune cotisation.</p>
      ) : (
        <ul className="space-y-3">
          {contributions.map((c) => {
            const expected = c.amount_per_member * memberCount;
            const got = collected.get(c.id) ?? 0;
            const pct = expected ? Math.min(100, Math.round((got / expected) * 100)) : 0;
            return (
              <li key={c.id}>
                <Link
                  href={`/finances/cotisations/${c.id}`}
                  className={`card block hover:border-brand-300 ${c.archived ? "opacity-60" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{c.title}</p>
                      <p className="text-xs text-stone-500">
                        {money(c.amount_per_member)} par membre
                        {c.due_date ? ` · avant le ${formatDueDate(c.due_date)}` : ""}
                        {c.archived ? " · clôturée" : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-brand-700">{pct} %</span>
                  </div>
                  <div className="mt-3 h-2 rounded-full bg-stone-200" aria-hidden>
                    <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-stone-600">
                    {money(got)} collectés sur {money(expected)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
