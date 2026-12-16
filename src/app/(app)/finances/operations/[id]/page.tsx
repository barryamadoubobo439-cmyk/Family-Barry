import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { ConfirmButton } from "@/components/confirm-button";
import { getFamilyContext } from "@/lib/data";
import type { FinanceEntryDetail } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import { formatDateTime, formatLongDate, getTimeZone } from "@/lib/time";
import { deleteEntry } from "../../actions";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Détail de l’opération" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <dt className="text-xs font-medium tracking-wide text-stone-500 uppercase sm:w-44 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 break-words text-stone-900">{children}</dd>
    </div>
  );
}

function Person({ id, name, fallback }: { id: string | null; name: string | undefined; fallback: string }) {
  if (!id) return <span className="text-stone-400">{fallback}</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <Avatar id={id} name={name ?? "?"} size="md" />
      <span className="font-medium">{name ?? "Ancien membre"}</span>
    </span>
  );
}

/** Détail d'une opération : consultable par tous les membres, supprimable par les administrateurs. */
export default async function FinanceEntryPage({ params }: PageProps<"/finances/operations/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, members, profile, family } = await getFamilyContext();
  const isAdmin = profile.role === "admin";
  const tz = await getTimeZone();
  const money = (n: number) => formatMoney(n, family.currency);
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  const { data: e } = await supabase
    .from("finance_entries")
    .select(
      "id, kind, amount, category, label, occurred_on, occurred_time, member_id, beneficiary_id, beneficiary_name, contribution_id, created_by, created_at",
    )
    .eq("id", id)
    .maybeSingle<FinanceEntryDetail>();
  if (!e) notFound();

  const { data: contribution } = e.contribution_id
    ? await supabase.from("contributions").select("id, title").eq("id", e.contribution_id).maybeSingle<{ id: string; title: string }>()
    : { data: null };

  const income = e.kind === "income";
  const time = e.occurred_time?.slice(0, 5).replace(":", " h ");

  return (
    <div className="space-y-5">
      <Link href="/finances" className="btn-ghost -ml-2 w-fit text-brand-700">
        <Icon name="chevron" className="h-4 w-4 rotate-180" /> Finances
      </Link>

      <section
        className={`card text-center ${income ? "bg-emerald-50 ring-1 ring-emerald-100" : "bg-red-50 ring-1 ring-red-100"}`}
      >
        <span
          aria-hidden
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-md ${
            income ? "bg-emerald-500" : "bg-red-500"
          }`}
        >
          <Icon name={income ? "up" : "down"} className="h-7 w-7" strokeWidth={2.4} />
        </span>
        <h1 className="mt-2 text-sm font-semibold text-stone-600">{income ? "Recette (dépôt)" : "Dépense (retrait)"}</h1>
        <p
          className={`mt-1 font-display text-4xl font-extrabold tracking-tight break-words tabular-nums ${
            income ? "text-emerald-700" : "text-red-700"
          }`}
          data-testid="entry-amount"
        >
          {income ? "+" : "−"}
          {money(e.amount)}
        </p>
        <p className="mt-1 text-sm text-stone-600">{e.category}</p>
      </section>

      <dl className="card divide-y divide-stone-100 p-0 sm:p-0">
        <Row label="Montant exact">
          <span className="font-semibold tabular-nums">{money(e.amount)}</span>
        </Row>
        <Row label="Type d’opération">
          {income ? "Recette — argent entré dans la caisse" : "Dépense — argent sorti de la caisse"} · {e.category}
        </Row>
        <Row label="Date et heure">
          <span className="first-letter:uppercase">{formatLongDate(e.occurred_on)}</span>
          {time ? ` à ${time}` : <span className="text-stone-400"> · heure non précisée</span>}
        </Row>
        <Row label="Motif">{e.label || <span className="text-stone-400">Non précisé</span>}</Row>
        <Row label={income ? "Dépôt effectué par" : "Retrait effectué par"}>
          <Person id={e.member_id} name={e.member_id ? names.get(e.member_id) : undefined} fallback="Non précisé" />
        </Row>
        <Row label={income ? "Reçu par" : "Dépensé par / pour"}>
          {e.beneficiary_id ? (
            <Person id={e.beneficiary_id} name={names.get(e.beneficiary_id)} fallback="Non précisé" />
          ) : e.beneficiary_name ? (
            <span className="font-medium">{e.beneficiary_name}</span>
          ) : (
            <span className="text-stone-400">Non précisé</span>
          )}
        </Row>
        <Row label="Enregistré par">
          <span className="flex flex-col gap-1">
            <Person id={e.created_by} name={e.created_by ? names.get(e.created_by) : undefined} fallback="Inconnu" />
            <span className="text-xs text-stone-500">le {formatDateTime(e.created_at, tz)}</span>
          </span>
        </Row>
        {contribution && (
          <Row label="Cotisation">
            <Link href={`/finances/cotisations/${contribution.id}`} className="font-medium text-brand-700 hover:underline">
              {contribution.title}
            </Link>
          </Row>
        )}
      </dl>

      {isAdmin ? (
        <form action={deleteEntry}>
          <input type="hidden" name="id" value={e.id} />
          <input type="hidden" name="back" value="1" />
          <ConfirmButton
            className="btn-secondary w-full text-red-700"
            message="Supprimer définitivement cette opération ? Elle disparaîtra de l’historique de la famille."
          >
            Supprimer l’opération
          </ConfirmButton>
        </form>
      ) : (
        <p className="text-center text-xs text-stone-500">
          Seuls les administrateurs de la famille peuvent ajouter ou supprimer des opérations.
        </p>
      )}
    </div>
  );
}
