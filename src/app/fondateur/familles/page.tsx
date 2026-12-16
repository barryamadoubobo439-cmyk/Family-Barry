import type { Metadata } from "next";
import Link from "next/link";
import { STATUS_LABEL, fmtDate, founderErrorMessage, getFounderContext } from "@/lib/founder";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Familles" };

type Row = {
  id: string;
  name: string;
  created_at: string;
  created_by_name: string | null;
  members: number;
  admins: string | null;
  last_activity: string | null;
  status: string;
  reports_open: number;
};

export default async function FounderFamiliesPage({ searchParams }: PageProps<"/fondateur/familles">) {
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  const { supabase } = await getFounderContext();
  const { data, error } = await supabase.rpc("founder_families", { p_search: search });
  const rows = (data as Row[] | null) ?? [];

  return (
    <div className="space-y-4">
      <PageHeader title="Familles" subtitle="Toutes les familles inscrites sur Family Barry." icon="home" tone="sun" />
      <form className="flex gap-2" role="search">
        <label htmlFor="q" className="sr-only">
          Rechercher
        </label>
        <input id="q" name="q" defaultValue={search} placeholder="Nom de la famille" className="input" />
        <button className="btn-secondary shrink-0">Chercher</button>
      </form>
      {error && <p className="text-sm text-red-700">{founderErrorMessage(error)}</p>}
      <p className="text-sm text-stone-500">{rows.length} famille(s)</p>
      <ul className="grid gap-2 md:grid-cols-2">
        {rows.map((f) => {
          const st = STATUS_LABEL[f.status] ?? STATUS_LABEL.active;
          return (
            <li key={f.id}>
              <Link href={`/fondateur/familles/${f.id}`} className="card block space-y-1 p-3 hover:border-brand-300">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">🏡 {f.name}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                </span>
                <span className="block text-xs text-stone-500">
                  {f.members} membre(s) · admin : {f.admins ?? "aucun ⚠️"}
                </span>
                <span className="block text-xs text-stone-500">
                  Créée le {fmtDate(f.created_at, false)} · activité {fmtDate(f.last_activity)}
                </span>
                {Number(f.reports_open) > 0 && (
                  <span className="block text-xs font-medium text-red-700">🚩 {f.reports_open} signalement(s) ouvert(s)</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
