import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { ConfirmButton } from "@/components/confirm-button";
import { ActionForm, SubmitButton } from "@/components/form";
import { getFamilyContext } from "@/lib/data";
import type { Contribution, FinanceEntry } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { formatDueDate, getTimeZone, todayIn } from "@/lib/time";
import { deleteContribution, deleteEntry, recordPayment, setContributionArchived } from "../../actions";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Cotisation" };

export default async function ContributionPage({ params }: PageProps<"/finances/cotisations/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, members, profile, family } = await getFamilyContext();
  const isAdmin = profile.role === "admin";
  const money = (n: number) => formatMoney(n, family.currency);
  const today = todayIn(await getTimeZone());

  const [{ data: contribution }, { data: payments }] = await Promise.all([
    supabase
      .from("contributions")
      .select("id, title, amount_per_member, due_date, notes, archived")
      .eq("id", id)
      .maybeSingle<Contribution>(),
    supabase
      .from("finance_entries")
      .select("id, kind, amount, category, label, occurred_on, member_id, contribution_id")
      .eq("contribution_id", id)
      .order("occurred_on", { ascending: false })
      .returns<FinanceEntry[]>(),
  ]);
  if (!contribution) notFound();

  const paidBy = new Map<string, number>();
  for (const p of payments ?? []) if (p.member_id) paidBy.set(p.member_id, (paidBy.get(p.member_id) ?? 0) + p.amount);
  const expected = contribution.amount_per_member * members.length;
  const collected = (payments ?? []).reduce((s, p) => s + p.amount, 0);
  const names = new Map(members.map((m) => [m.id, m.display_name]));
  const late = contribution.due_date !== null && contribution.due_date < today && !contribution.archived;

  return (
    <div className="space-y-6">
      <Link href="/finances?vue=cotisations" className="btn-ghost -ml-2 w-fit text-brand-700">
        <Icon name="chevron" className="h-4 w-4 rotate-180" /> Cotisations
      </Link>
      <div>
        <p className="eyebrow">Cotisation</p>
        <h1 className="page-title break-words">{contribution.title}</h1>
        <p className="text-sm text-stone-600">
          {money(contribution.amount_per_member)} par membre
          {contribution.due_date && (
            <span className={late ? "font-semibold text-red-600" : ""}>
              {" "}
              · avant le {formatDueDate(contribution.due_date)}
            </span>
          )}
          {contribution.archived && " · clôturée"}
        </p>
        {contribution.notes && <p className="mt-2 whitespace-pre-line text-sm text-stone-700">{contribution.notes}</p>}
      </div>

      <section className="card">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm text-stone-600">Collecté</p>
            <p className="font-display text-3xl font-bold tracking-tight text-emerald-700">{money(collected)}</p>
          </div>
          <p className="text-right text-sm text-stone-600">
            sur {money(expected)}
            <br />
            reste {money(Math.max(0, expected - collected))}
          </p>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-stone-200" aria-hidden>
          <div
            className="bg-aurora h-2.5 rounded-full transition-[width] duration-1000"
            style={{ width: `${expected ? Math.min(100, Math.round((collected / expected) * 100)) : 0}%` }}
          />
        </div>
      </section>

      <section>
        <h2 className="section-title mb-2">Par membre</h2>
        <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
          {members.map((m) => {
            const paid = paidBy.get(m.id) ?? 0;
            const status =
              paid >= contribution.amount_per_member ? "paid" : paid > 0 ? "partial" : "unpaid";
            return (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar id={m.id} name={m.display_name} size="sm" />
                <span className="min-w-0 flex-1 truncate font-medium">{m.display_name}</span>
                <span className="text-right text-sm tabular-nums text-stone-600">{money(paid)}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    status === "paid"
                      ? "bg-emerald-100 text-emerald-800"
                      : status === "partial"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {status === "paid" ? "Payé" : status === "partial" ? "Partiel" : "À payer"}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {isAdmin && !contribution.archived && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Enregistrer un paiement</h2>
          <ActionForm action={recordPayment} className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <input type="hidden" name="contribution_id" value={contribution.id} />
            <div>
              <label htmlFor="member_id" className="label">
                Membre
              </label>
              <select id="member_id" name="member_id" required defaultValue="" className="input">
                <option value="" disabled>
                  Choisir…
                </option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>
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
                defaultValue={String(contribution.amount_per_member)}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="occurred_on" className="label">
                Date
              </label>
              <input id="occurred_on" name="occurred_on" type="date" defaultValue={today} className="input" />
            </div>
            <div className="sm:col-span-3">
              <SubmitButton pendingText="Enregistrement…">Enregistrer le paiement</SubmitButton>
            </div>
          </ActionForm>
        </section>
      )}

      <section>
        <h2 className="section-title mb-2">Paiements reçus</h2>
        {!payments?.length ? (
          <p className="card text-center text-stone-500">Aucun paiement pour l’instant.</p>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-1 pr-2">
                <Link
                  href={`/finances/operations/${p.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 transition hover:bg-stone-50 active:bg-stone-100"
                >
                  <Avatar id={p.member_id ?? "x"} name={(p.member_id && names.get(p.member_id)) || "?"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{(p.member_id && names.get(p.member_id)) ?? "Ancien membre"}</p>
                    <p className="text-xs text-stone-500">{formatDueDate(p.occurred_on)}</p>
                  </div>
                  <span className="text-sm font-semibold text-emerald-700 tabular-nums">+{money(p.amount)}</span>
                  <span aria-hidden className="text-stone-300">
                    ›
                  </span>
                </Link>
                {isAdmin && (
                  <form action={deleteEntry}>
                    <input type="hidden" name="id" value={p.id} />
                    <ConfirmButton className="btn-icon" label="Supprimer le paiement" message="Supprimer ce paiement ?">
                      ✕
                    </ConfirmButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {isAdmin && (
        <section className="flex flex-wrap gap-3">
          <form action={setContributionArchived}>
            <input type="hidden" name="id" value={contribution.id} />
            <input type="hidden" name="archived" value={String(!contribution.archived)} />
            <SubmitButton className="btn-secondary" pendingText="…">
              {contribution.archived ? "Rouvrir la cotisation" : "Clôturer la cotisation"}
            </SubmitButton>
          </form>
          <form action={deleteContribution}>
            <input type="hidden" name="id" value={contribution.id} />
            <ConfirmButton
              className="btn-danger"
              message="Supprimer cette cotisation ? Les paiements déjà reçus restent dans l’historique des recettes."
            >
              Supprimer
            </ConfirmButton>
          </form>
        </section>
      )}
    </div>
  );
}
