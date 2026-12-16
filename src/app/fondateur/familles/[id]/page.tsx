import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { ConfirmButton } from "@/components/confirm-button";
import { STATUS_LABEL, fmtDate, fmtNumber, getFounderContext } from "@/lib/founder";
import { regenerateInvite, setFamilyStatus, setMemberRole } from "../../actions";

export const metadata: Metadata = { title: "Famille" };

type FamilyDetail = {
  id: string;
  name: string;
  created_at: string;
  currency: string;
  invite_code: string;
  created_by: string | null;
  moderation: { status: string; reason: string; updated_at: string } | null;
  members: {
    id: string;
    display_name: string;
    role: string;
    joined_at: string;
    email: string;
    last_sign_in_at: string | null;
    is_founder: boolean;
    status: string;
  }[];
  counts: Record<string, number>;
  history: { at: string; action: string; details: Record<string, unknown> }[];
};

const COUNT_LABELS: Record<string, string> = {
  messages: "Messages",
  messages_7d: "Messages (7 jours)",
  events: "Événements",
  tasks: "Tâches",
  finance_entries: "Opérations financières",
  calls: "Appels",
  meetings: "Réunions",
};

export default async function FounderFamilyPage({ params }: PageProps<"/fondateur/familles/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase } = await getFounderContext();
  const { data, error } = await supabase.rpc("founder_family", { p_family: id });
  if (error || !data) notFound();
  const f = data as FamilyDetail;
  const status = f.moderation ? "suspended" : "active";
  const st = STATUS_LABEL[status];
  const hasFounder = f.members.some((m) => m.is_founder);
  const admins = f.members.filter((m) => m.role === "admin").length;

  return (
    <div className="space-y-5">
      <Link href="/fondateur/familles" className="text-sm text-brand-700">
        ← Toutes les familles
      </Link>
      <section className="card space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-bold">🏡 {f.name}</h1>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-stone-500">Créée le</dt>
          <dd className="text-right">{fmtDate(f.created_at)}</dd>
          <dt className="text-stone-500">Créée par</dt>
          <dd className="text-right">{f.created_by ?? "—"}</dd>
          <dt className="text-stone-500">Monnaie</dt>
          <dd className="text-right">{f.currency}</dd>
          <dt className="text-stone-500">Code d’invitation</dt>
          <dd className="text-right font-mono">{f.invite_code}</dd>
          {Object.entries(COUNT_LABELS).map(([k, label]) => (
            <div key={k} className="contents">
              <dt className="text-stone-500">{label}</dt>
              <dd className="text-right">{fmtNumber(f.counts[k])}</dd>
            </div>
          ))}
        </dl>
        {f.moderation && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Motif de suspension : {f.moderation.reason}</p>
        )}
        {admins === 0 && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">⚠️ Cette famille n’a plus d’administrateur : nommez-en un.</p>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Membres ({f.members.length})</h2>
        <ul className="divide-y divide-stone-100">
          {f.members.map((m) => {
            const ms = STATUS_LABEL[m.status] ?? STATUS_LABEL.active;
            return (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/fondateur/utilisateurs/${m.id}`} className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {m.is_founder && "👑 "}
                    {m.display_name} {m.role === "admin" && <span className="text-xs text-stone-500">(admin)</span>}
                  </span>
                  <span className="block truncate text-xs text-stone-500">
                    {m.email} · vu {fmtDate(m.last_sign_in_at)}
                  </span>
                </Link>
                <span className="flex shrink-0 items-center gap-2">
                  {m.status !== "active" && <span className={`rounded-full px-2 py-0.5 text-xs ${ms.cls}`}>{ms.label}</span>}
                  {!m.is_founder && (
                    <ActionForm action={setMemberRole}>
                      <input type="hidden" name="user" value={m.id} />
                      <input type="hidden" name="family" value={f.id} />
                      <input type="hidden" name="role" value={m.role === "admin" ? "member" : "admin"} />
                      <SubmitButton className="rounded-lg px-2 py-1 text-xs font-medium text-brand-700 ring-1 ring-stone-200">
                        {m.role === "admin" ? "Retirer admin" : "Nommer admin"}
                      </SubmitButton>
                    </ActionForm>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Interventions</h2>
        <ActionForm action={regenerateInvite}>
          <input type="hidden" name="family" value={f.id} />
          <ConfirmButton className="btn-secondary w-full" message="Créer un nouveau code ? L’ancien ne fonctionnera plus.">
            Régénérer le code d’invitation
          </ConfirmButton>
        </ActionForm>
        {hasFounder ? (
          <p className="text-sm text-stone-600">Votre propre famille ne peut pas être suspendue.</p>
        ) : status === "active" ? (
          <ActionForm action={setFamilyStatus} className="space-y-2">
            <input type="hidden" name="family" value={f.id} />
            <input type="hidden" name="status" value="suspended" />
            <label htmlFor="reason" className="label">
              Suspendre la famille — motif
            </label>
            <input id="reason" name="reason" required minLength={3} maxLength={500} className="input" />
            <ConfirmButton
              className="btn-danger w-full"
              message="Suspendre cette famille ? Ses membres n’auront plus accès à ses données (rien n’est supprimé)."
            >
              Suspendre la famille
            </ConfirmButton>
          </ActionForm>
        ) : (
          <ActionForm action={setFamilyStatus}>
            <input type="hidden" name="family" value={f.id} />
            <input type="hidden" name="status" value="active" />
            <ConfirmButton className="btn-primary w-full" message="Réactiver cette famille ?">
              Réactiver la famille
            </ConfirmButton>
          </ActionForm>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Historique</h2>
        {f.history.length ? (
          <ul className="space-y-1 text-sm">
            {f.history.map((h, i) => (
              <li key={i}>
                <span className="text-stone-500">{fmtDate(h.at)}</span> · {h.action}
                {typeof h.details?.reason === "string" && <span className="text-stone-500"> — {h.details.reason}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">Aucune intervention.</p>
        )}
      </section>
    </div>
  );
}
