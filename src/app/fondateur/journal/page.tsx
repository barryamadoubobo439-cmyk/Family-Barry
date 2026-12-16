import type { Metadata } from "next";
import Link from "next/link";
import { fmtDate, founderErrorMessage, getFounderContext } from "@/lib/founder";

export const metadata: Metadata = { title: "Journal" };

type Audit = {
  id: number;
  at: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
};
type Incident = { id: number; at: string; source: string; message: string; path: string | null; digest: string | null; user_id: string | null };

const ACTIONS: Record<string, string> = {
  "account.suspended": "Compte suspendu",
  "account.banned": "Compte bloqué",
  "account.active": "Compte réactivé",
  "account.deleted": "Compte supprimé",
  "family.suspended": "Famille suspendue",
  "family.active": "Famille réactivée",
  "family.invite_regenerated": "Code d’invitation régénéré",
  "member.role_admin": "Nommé administrateur",
  "member.role_member": "Rôle d’administrateur retiré",
  "member.removed": "Retiré d’une famille",
  "report.open": "Signalement rouvert",
  "report.in_progress": "Signalement en cours",
  "report.resolved": "Signalement résolu",
  "report.rejected": "Signalement classé",
  "setting.changed": "Paramètre modifié",
  "founder.designated": "Fondateur désigné",
  "founder.transfer_started": "Transfert du statut de fondateur proposé",
  "founder.transfer_cancelled": "Transfert annulé",
  "founder.transfer_accepted": "Transfert accepté",
  "security.factor_added": "Sécurité : appareil ajouté",
  "security.factor_removed": "Sécurité : appareil retiré",
  "security.recovery_codes_generated": "Sécurité : codes de secours créés",
  "security.recovery_code_used": "Sécurité : code de secours utilisé",
  "security.recovery_locked": "Sécurité : récupération bloquée (5 erreurs)",
  "security.lockdown": "Sécurité : compte verrouillé",
  "security.emergency_reset": "Sécurité : réinitialisation d’urgence",
};

function detail(a: Audit) {
  const d = a.details ?? {};
  const parts: string[] = [];
  if (typeof d.email === "string") parts.push(d.email);
  if (typeof d.name === "string") parts.push(d.name);
  if (a.target_type === "setting") parts.push(`${a.target_id} : ${JSON.stringify(d.from)} → ${JSON.stringify(d.to)}`);
  if (typeof d.reason === "string") parts.push(`motif : ${d.reason}`);
  return parts.join(" · ");
}

export default async function FounderJournalPage({ searchParams }: PageProps<"/fondateur/journal">) {
  const { vue } = await searchParams;
  const incidents = vue === "incidents";
  const { supabase } = await getFounderContext();
  const { data, error } = incidents
    ? await supabase.rpc("founder_incidents", { p_limit: 200 })
    : await supabase.rpc("founder_audit", { p_limit: 200 });

  return (
    <div className="space-y-4">
      <h1 className="page-title">Journal</h1>
      <div className="flex gap-2">
        <Link
          href="/fondateur/journal"
          className={`rounded-full px-3 py-1 text-sm ${!incidents ? "bg-stone-900 text-white" : "bg-white ring-1 ring-stone-200"}`}
        >
          🧾 Journal d’audit
        </Link>
        <Link
          href="/fondateur/journal?vue=incidents"
          className={`rounded-full px-3 py-1 text-sm ${incidents ? "bg-stone-900 text-white" : "bg-white ring-1 ring-stone-200"}`}
        >
          ⚠️ Erreurs techniques
        </Link>
      </div>
      <p className="text-sm text-stone-600">
        {incidents
          ? "Erreurs rencontrées par l’application (serveur et téléphones), enregistrées automatiquement."
          : "Toutes les actions sensibles du fondateur, horodatées. Ce journal ne peut être ni modifié ni effacé, même par le fondateur."}
      </p>
      {error && <p className="text-sm text-red-700">{founderErrorMessage(error)}</p>}
      {incidents ? (
        <ul className="space-y-2">
          {((data as Incident[] | null) ?? []).map((i) => (
            <li key={i.id} className="card p-3 text-sm">
              <p className="text-xs text-stone-500">
                {fmtDate(i.at)} · {i.source === "server" ? "🖥️ serveur" : "📱 téléphone"} · {i.path ?? "—"}
                {i.digest && <> · réf. {i.digest}</>}
              </p>
              <p className="mt-1 font-mono text-xs break-words">{i.message}</p>
            </li>
          ))}
          {!(data as Incident[] | null)?.length && <li className="card text-sm text-stone-600">Aucune erreur enregistrée.</li>}
        </ul>
      ) : (
        <ul className="space-y-2">
          {((data as Audit[] | null) ?? []).map((a) => (
            <li key={a.id} className="card p-3 text-sm">
              <p className="text-xs text-stone-500">
                {fmtDate(a.at)} · {a.actor_email ?? "système"}
              </p>
              <p className="font-medium">{ACTIONS[a.action] ?? a.action}</p>
              {detail(a) && <p className="text-xs break-words text-stone-600">{detail(a)}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
