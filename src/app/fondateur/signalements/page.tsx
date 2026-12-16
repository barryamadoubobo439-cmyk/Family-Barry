import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { fmtDate, founderErrorMessage, getFounderContext } from "@/lib/founder";
import { updateReport } from "../actions";

export const metadata: Metadata = { title: "Signalements" };

type Report = {
  id: string;
  created_at: string;
  category: string;
  message: string;
  status: string;
  founder_note: string | null;
  reporter_id: string | null;
  reporter_name: string | null;
  family_id: string | null;
  family_name: string | null;
  target_user: string | null;
  target_name: string | null;
  resolved_at: string | null;
};

const CATEGORY: Record<string, string> = {
  abus: "🚫 Abus",
  fraude: "💸 Fraude",
  bug: "🐞 Problème technique",
  compte: "👤 Compte",
  invitation: "✉️ Invitation",
  autre: "💬 Autre",
};
const STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: "Nouveau", cls: "bg-red-50 text-red-800" },
  in_progress: { label: "En cours", cls: "bg-amber-50 text-amber-900" },
  resolved: { label: "Résolu", cls: "bg-emerald-50 text-emerald-800" },
  rejected: { label: "Classé", cls: "bg-stone-100 text-stone-700" },
};
const FILTERS = [
  { value: "pending", label: "À traiter" },
  { value: "", label: "Tous" },
  { value: "resolved", label: "Résolus" },
  { value: "rejected", label: "Classés" },
];

export default async function FounderReportsPage({ searchParams }: PageProps<"/fondateur/signalements">) {
  const { filtre } = await searchParams;
  const filter = typeof filtre === "string" ? filtre : "pending";
  const { supabase } = await getFounderContext();
  const { data, error } = await supabase.rpc("founder_reports", { p_status: filter });
  const rows = (data as Report[] | null) ?? [];

  return (
    <div className="space-y-4">
      <h1 className="page-title">Signalements</h1>
      <p className="text-sm text-stone-600">
        Envoyés par les utilisateurs depuis « Profil › Signaler un problème », ou depuis l’écran de suspension.
      </p>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/fondateur/signalements?filtre=${f.value}`}
            className={`rounded-full px-3 py-1 text-sm ${filter === f.value ? "bg-stone-900 text-white" : "bg-white ring-1 ring-stone-200"}`}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {error && <p className="text-sm text-red-700">{founderErrorMessage(error)}</p>}
      {!rows.length && <p className="card text-sm text-stone-600">Aucun signalement ici. 👍</p>}
      <ul className="space-y-3">
        {rows.map((r) => {
          const st = STATUS[r.status];
          return (
            <li key={r.id} className="card space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{CATEGORY[r.category] ?? r.category}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
              </div>
              <p className="text-xs text-stone-500">
                {fmtDate(r.created_at)} · par{" "}
                {r.reporter_id ? (
                  <Link href={`/fondateur/utilisateurs/${r.reporter_id}`} className="text-brand-700">
                    {r.reporter_name}
                  </Link>
                ) : (
                  "compte supprimé"
                )}
                {r.family_id && (
                  <>
                    {" "}
                    ·{" "}
                    <Link href={`/fondateur/familles/${r.family_id}`} className="text-brand-700">
                      {r.family_name}
                    </Link>
                  </>
                )}
                {r.target_user && (
                  <>
                    {" "}
                    · concerne{" "}
                    <Link href={`/fondateur/utilisateurs/${r.target_user}`} className="text-brand-700">
                      {r.target_name}
                    </Link>
                  </>
                )}
              </p>
              <p className="text-sm break-words whitespace-pre-wrap">{r.message}</p>
              <ActionForm action={updateReport} keepValues className="space-y-2 border-t border-stone-100 pt-2">
                <input type="hidden" name="id" value={r.id} />
                <label htmlFor={`note-${r.id}`} className="sr-only">
                  Note
                </label>
                <input
                  id={`note-${r.id}`}
                  name="note"
                  defaultValue={r.founder_note ?? ""}
                  maxLength={1000}
                  placeholder="Note interne (facultatif)"
                  className="input"
                />
                <div className="flex flex-wrap gap-2">
                  <select name="status" defaultValue={r.status} className="input w-auto flex-1" aria-label="Statut">
                    <option value="open">Nouveau</option>
                    <option value="in_progress">En cours</option>
                    <option value="resolved">Résolu</option>
                    <option value="rejected">Classé sans suite</option>
                  </select>
                  <SubmitButton className="btn-secondary">Enregistrer</SubmitButton>
                </div>
              </ActionForm>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
