import type { Metadata } from "next";
import Link from "next/link";
import { STATUS_LABEL, fmtDate, founderErrorMessage, getFounderContext } from "@/lib/founder";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Utilisateurs" };

type Row = {
  id: string;
  email: string;
  display_name: string | null;
  family_id: string | null;
  family_name: string | null;
  role: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  confirmed: boolean;
  mfa: boolean;
  status: string;
  is_founder: boolean;
};

const FILTERS = [
  { value: "", label: "Tous" },
  { value: "active", label: "Actifs" },
  { value: "suspended", label: "Suspendus" },
  { value: "banned", label: "Bloqués" },
];

export default async function FounderUsersPage({ searchParams }: PageProps<"/fondateur/utilisateurs">) {
  const { q, statut, supprime } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  const status = typeof statut === "string" ? statut : "";
  const { supabase } = await getFounderContext();
  const { data, error } = await supabase.rpc("founder_users", { p_search: search, p_status: status, p_limit: 200 });
  const rows = (data as Row[] | null) ?? [];

  return (
    <div className="space-y-4">
      <PageHeader title="Utilisateurs" subtitle="Comptes, statuts et modération." icon="users" tone="sky" />
      {supprime && (
        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Compte supprimé. L’action est inscrite au journal d’audit.
        </p>
      )}
      <form className="flex gap-2" role="search">
        <label htmlFor="q" className="sr-only">
          Rechercher
        </label>
        <input id="q" name="q" defaultValue={search} placeholder="Nom, email ou famille" className="input" />
        {status && <input type="hidden" name="statut" value={status} />}
        <button className="btn-secondary shrink-0">Chercher</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/fondateur/utilisateurs?${new URLSearchParams({ ...(search ? { q: search } : {}), ...(f.value ? { statut: f.value } : {}) })}`}
            className={status === f.value ? "chip-active" : "chip"}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {error && <p className="text-sm text-red-700">{founderErrorMessage(error)}</p>}
      <p className="text-sm text-stone-500">{rows.length} compte(s)</p>
      <ul className="space-y-2">
        {rows.map((u) => {
          const st = STATUS_LABEL[u.status] ?? STATUS_LABEL.active;
          return (
            <li key={u.id}>
              <Link href={`/fondateur/utilisateurs/${u.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-brand-300">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {u.is_founder && "👑 "}
                    {u.display_name ?? "—"}
                    {u.role === "admin" && <span className="ml-1 text-xs text-stone-500">(admin)</span>}
                  </span>
                  <span className="block truncate text-xs text-stone-500">{u.email}</span>
                  <span className="block truncate text-xs text-stone-500">
                    {u.family_name ?? "Sans famille"} · dernière connexion {fmtDate(u.last_sign_in_at)}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                  {!u.confirmed && <span className="text-[10px] text-amber-700">Email non confirmé</span>}
                  {u.mfa && <span className="text-[10px] text-emerald-700">🔐 2FA</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
