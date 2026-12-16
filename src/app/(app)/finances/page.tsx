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
import { Icon } from "@/components/icons";
import { BarChart } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { lastMonths, monthlyFinance, shortMonth } from "@/lib/stats";

export const metadata: Metadata = { title: "Finances" };

const TYPES = [
  { key: "", label: "Tout" },
  { key: "recettes", label: "Recettes" },
  { key: "depenses", label: "Dépenses" },
] as const;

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

  const months = lastMonths(6, tz);
  const [{ data: summaryRows }, { data: recent }] = await Promise.all([
    supabase.rpc("finance_summary"),
    supabase
      .from("finance_entries")
      .select("kind, amount, occurred_on")
      .eq("family_id", familyId)
      .gte("occurred_on", `${months[0]}-01`)
      .limit(5000),
  ]);
  const monthly = monthlyFinance((recent ?? []) as { kind: string; amount: number; occurred_on: string }[], months);
  const summary = (summaryRows as { total_income: number; total_expense: number; balance: number }[] | null)?.[0] ?? {
    total_income: 0,
    total_expense: 0,
    balance: 0,
  };

  const tabLink = (vue: string) => (vue === "operations" ? "/finances" : `/finances?vue=${vue}`);

  return (
    <div className="space-y-6">
      <PageHeader title="Finances" subtitle="Le budget commun de la famille, en toute transparence." icon="wallet" />

      <section className="fb-night rise relative overflow-hidden rounded-[2rem] p-5 text-white shadow-[var(--shadow-pop)] sm:p-6" style={{ "--i": 1 } as React.CSSProperties}>
        <div aria-hidden className="bg-aurora aurora-animated absolute inset-0" />
        <div aria-hidden className="absolute -top-20 -right-16 h-60 w-60 rounded-full bg-white/15 blur-2xl" />
        <div className="relative">
          <p className="text-xs font-semibold tracking-[0.14em] text-white/75 uppercase">Solde de la famille</p>
          <p className="mt-1 font-display text-4xl font-bold tracking-tight break-words tabular-nums sm:text-5xl">{money(summary.balance)}</p>
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-white/15 p-3 backdrop-blur">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/30">
                  <Icon name="up" className="h-3 w-3" strokeWidth={2.6} />
                </span>
                Recettes
              </p>
              <p className="mt-1 font-display text-lg font-bold break-words tabular-nums">{money(summary.total_income)}</p>
            </div>
            <div className="rounded-2xl bg-white/15 p-3 backdrop-blur">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-red-400/30">
                  <Icon name="down" className="h-3 w-3" strokeWidth={2.6} />
                </span>
                Dépenses
              </p>
              <p className="mt-1 font-display text-lg font-bold break-words tabular-nums">{money(summary.total_expense)}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="card rise" style={{ "--i": 2 } as React.CSSProperties} aria-label="Recettes et dépenses des 6 derniers mois">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title flex items-center gap-2.5">
            <Icon name="chart" className="h-5 w-5 text-brand-600" /> 6 derniers mois
          </h2>
          <div className="flex gap-3 text-xs font-semibold text-stone-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-500" /> Recettes
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff7a45]" /> Dépenses
            </span>
          </div>
        </div>
        <BarChart
          money={money}
          ariaLabel={monthly.map((m) => `${shortMonth(m.month)} : recettes ${money(m.income)}, dépenses ${money(m.expense)}`).join(" ; ")}
          data={monthly.map((m) => ({ label: shortMonth(m.month), a: m.income, b: m.expense }))}
        />
      </section>

      <div className="segmented grid-cols-2">
        {(["operations", "cotisations"] as const).map((v) => (
          <Link
            key={v}
            href={tabLink(v)}
            aria-current={view === v ? "page" : undefined}
            className="py-2 text-center"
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
              Nouvelle opération
            </>
          }
        >
          <ActionForm action={addEntry} className="mt-4 grid gap-3 sm:grid-cols-2">
            <fieldset className="sm:col-span-2">
              <legend className="label">Type</legend>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border hairline px-3 py-2.5 text-sm font-semibold has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800">
                  <input type="radio" name="kind" value="income" defaultChecked className="sr-only" />
                  <Icon name="up" className="h-4 w-4" /> Recette
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border hairline px-3 py-2.5 text-sm font-semibold has-[:checked]:border-red-500 has-[:checked]:bg-red-50 has-[:checked]:text-red-800">
                  <input type="radio" name="kind" value="expense" className="sr-only" />
                  <Icon name="down" className="h-4 w-4" /> Dépense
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
              className={type === t.key ? "chip-active" : "chip"}
            >
              {t.label}
            </Link>
          ))}
          <form action="/finances" className="ml-auto flex items-center gap-2">
            {type && <input type="hidden" name="type" value={type} />}
            <label htmlFor="mois" className="sr-only">
              Mois
            </label>
            <input id="mois" name="mois" type="month" defaultValue={month} className="input w-auto py-1.5" />
            <button className="btn-secondary py-1.5 text-xs">Filtrer</button>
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
          <div className="card">
            <EmptyState icon="wallet" title="Aucune opération">
              Les recettes et dépenses enregistrées par les administrateurs apparaîtront ici.
            </EmptyState>
          </div>
        ) : (
          <ul className="card divide-y divide-stone-100 overflow-hidden p-0 sm:p-0">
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
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                        e.kind === "income" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                      }`}
                    >
                      <Icon name={e.kind === "income" ? "up" : "down"} className="h-5 w-5" strokeWidth={2.4} />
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
                  <Icon name="chevron" className="h-4 w-4 shrink-0 text-stone-300" />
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
              Nouvelle cotisation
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
        <div className="card">
          <EmptyState icon="users" title="Aucune cotisation">
            Créez une cotisation pour suivre qui a déjà participé.
          </EmptyState>
        </div>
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
                  className={`card card-hover block ${c.archived ? "opacity-60" : ""}`}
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
                    <span className="badge shrink-0 bg-brand-100 px-2.5 py-1 text-sm text-brand-700">{pct} %</span>
                  </div>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-stone-100" aria-hidden>
                    <div className="bg-aurora h-full rounded-full transition-[width] duration-700" style={{ width: `${pct}%` }} />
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
