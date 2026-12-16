import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { ConfirmButton } from "@/components/confirm-button";
import { STATUS_LABEL, fmtDate, fmtNumber, getFounderContext } from "@/lib/founder";
import { deleteAccount, removeMember, setAccountStatus, setMemberRole } from "../../actions";

export const metadata: Metadata = { title: "Compte" };

type UserDetail = {
  id: string;
  email: string;
  provider: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  confirmed: boolean;
  display_name: string | null;
  role: string | null;
  family_id: string | null;
  family_name: string | null;
  is_founder: boolean;
  mfa_factors: number;
  sessions: number;
  moderation: { status: string; reason: string; until: string | null; updated_at: string } | null;
  activity: { messages: number; last_message_at: string | null; calls: number; meetings: number; finance_recorded: number; devices: number };
  reports_about: number;
  history: { at: string; action: string; details: Record<string, unknown> }[];
};

const ACTION_LABEL: Record<string, string> = {
  "account.suspended": "Suspendu",
  "account.banned": "Bloqué",
  "account.active": "Réactivé",
  "member.role_admin": "Nommé administrateur",
  "member.role_member": "Redevenu membre",
  "member.removed": "Retiré de sa famille",
  "founder.designated": "Désigné fondateur",
  "founder.transfer_started": "Transfert du statut de fondateur proposé",
  "founder.transfer_accepted": "Devenu fondateur",
};

export default async function FounderUserPage({ params }: PageProps<"/fondateur/utilisateurs/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase } = await getFounderContext();
  const { data, error } = await supabase.rpc("founder_user", { p_user: id });
  if (error || !data) notFound();
  const u = data as UserDetail;
  const status = u.moderation?.status ?? "active";
  const st = STATUS_LABEL[status] ?? STATUS_LABEL.active;

  return (
    <div className="space-y-5">
      <Link href="/fondateur/utilisateurs" className="text-sm text-brand-700">
        ← Tous les utilisateurs
      </Link>

      <section className="card space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold">
              {u.is_founder && "👑 "}
              {u.display_name ?? "—"}
            </h1>
            <p className="truncate text-sm text-stone-500">{u.email}</p>
          </div>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-stone-500">Famille</dt>
          <dd className="text-right">
            {u.family_id ? (
              <Link href={`/fondateur/familles/${u.family_id}`} className="text-brand-700">
                {u.family_name}
              </Link>
            ) : (
              "Aucune"
            )}
          </dd>
          <dt className="text-stone-500">Rôle dans la famille</dt>
          <dd className="text-right">{u.is_founder ? "Fondateur · " : ""}{u.role === "admin" ? "Administrateur" : "Membre"}</dd>
          <dt className="text-stone-500">Inscrit le</dt>
          <dd className="text-right">{fmtDate(u.created_at)}</dd>
          <dt className="text-stone-500">Dernière connexion</dt>
          <dd className="text-right">{fmtDate(u.last_sign_in_at)}</dd>
          <dt className="text-stone-500">Email confirmé</dt>
          <dd className="text-right">{u.confirmed ? "Oui" : "Non"}</dd>
          <dt className="text-stone-500">Double authentification</dt>
          <dd className="text-right">{u.mfa_factors ? `Oui (${u.mfa_factors})` : "Non"}</dd>
          <dt className="text-stone-500">Sessions ouvertes</dt>
          <dd className="text-right">{u.sessions}</dd>
          <dt className="text-stone-500">Signalements le visant</dt>
          <dd className="text-right">{u.reports_about}</dd>
        </dl>
        {u.moderation && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Motif : {u.moderation.reason}
            {u.moderation.until && <> · jusqu’au {fmtDate(u.moderation.until)}</>}
          </p>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Activité</h2>
        <p className="text-xs text-stone-500">Chiffres uniquement : le contenu des messages et des finances reste privé.</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-stone-500">Messages envoyés</dt>
          <dd className="text-right">{fmtNumber(u.activity.messages)}</dd>
          <dt className="text-stone-500">Dernier message</dt>
          <dd className="text-right">{fmtDate(u.activity.last_message_at)}</dd>
          <dt className="text-stone-500">Appels</dt>
          <dd className="text-right">{fmtNumber(u.activity.calls)}</dd>
          <dt className="text-stone-500">Réunions</dt>
          <dd className="text-right">{fmtNumber(u.activity.meetings)}</dd>
          <dt className="text-stone-500">Opérations saisies</dt>
          <dd className="text-right">{fmtNumber(u.activity.finance_recorded)}</dd>
          <dt className="text-stone-500">Appareils notifiés</dt>
          <dd className="text-right">{fmtNumber(u.activity.devices)}</dd>
        </dl>
      </section>

      {u.is_founder ? (
        <p className="card text-sm text-stone-600">
          🛡️ Compte du fondateur : protégé par la base de données contre toute suspension, suppression ou changement de
          rôle.
        </p>
      ) : (
        <>
          <section className="card space-y-4">
            <h2 className="font-semibold">Statut du compte</h2>
            {status === "active" ? (
              <>
                <ActionForm action={setAccountStatus} className="space-y-2">
                  <input type="hidden" name="user" value={u.id} />
                  <input type="hidden" name="status" value="suspended" />
                  <label htmlFor="reason-s" className="label">
                    Suspendre — motif
                  </label>
                  <input id="reason-s" name="reason" required minLength={3} maxLength={500} className="input" />
                  <label htmlFor="days" className="label">
                    Durée
                  </label>
                  <select id="days" name="days" className="input" defaultValue="7">
                    <option value="1">1 jour</option>
                    <option value="7">7 jours</option>
                    <option value="30">30 jours</option>
                    <option value="0">Jusqu’à réactivation</option>
                  </select>
                  <ConfirmButton className="btn-secondary w-full" message="Suspendre ce compte ? Ses sessions seront fermées.">
                    Suspendre
                  </ConfirmButton>
                </ActionForm>
                <ActionForm action={setAccountStatus} className="space-y-2 border-t border-stone-100 pt-4">
                  <input type="hidden" name="user" value={u.id} />
                  <input type="hidden" name="status" value="banned" />
                  <label htmlFor="reason-b" className="label">
                    Bloquer définitivement (fraude, abus) — motif
                  </label>
                  <input id="reason-b" name="reason" required minLength={3} maxLength={500} className="input" />
                  <ConfirmButton className="btn-danger w-full" message="Bloquer définitivement ce compte ?">
                    Bloquer le compte
                  </ConfirmButton>
                </ActionForm>
              </>
            ) : (
              <ActionForm action={setAccountStatus}>
                <input type="hidden" name="user" value={u.id} />
                <input type="hidden" name="status" value="active" />
                <ConfirmButton className="btn-primary w-full" message="Réactiver ce compte ?">
                  Réactiver le compte
                </ConfirmButton>
              </ActionForm>
            )}
          </section>

          {u.family_id && (
            <section className="card space-y-4">
              <h2 className="font-semibold">Famille « {u.family_name} »</h2>
              <ActionForm action={setMemberRole}>
                <input type="hidden" name="user" value={u.id} />
                <input type="hidden" name="family" value={u.family_id} />
                <input type="hidden" name="role" value={u.role === "admin" ? "member" : "admin"} />
                <SubmitButton className="btn-secondary w-full">
                  {u.role === "admin" ? "Retirer le rôle d’administrateur" : "Nommer administrateur de la famille"}
                </SubmitButton>
              </ActionForm>
              <ActionForm action={removeMember} className="space-y-2">
                <input type="hidden" name="user" value={u.id} />
                <input type="hidden" name="family" value={u.family_id} />
                <label htmlFor="reason-r" className="label">
                  Retirer de la famille — motif
                </label>
                <input id="reason-r" name="reason" required minLength={3} maxLength={500} className="input" />
                <ConfirmButton className="btn-secondary w-full" message="Retirer cette personne de sa famille ?">
                  Retirer de la famille
                </ConfirmButton>
              </ActionForm>
            </section>
          )}

          <section className="card space-y-3 border-red-200">
            <h2 className="font-semibold text-red-800">Supprimer le compte</h2>
            {status === "active" ? (
              <p className="text-sm text-stone-600">
                Procédure sécurisée : suspendez ou bloquez d’abord le compte. La suppression sera ensuite possible.
              </p>
            ) : (
              <ActionForm action={deleteAccount} keepValues className="space-y-2">
                <p className="text-sm text-stone-600">
                  Irréversible. Le compte et sa connexion sont effacés ; ses messages et opérations restent dans la famille,
                  sans nom d’auteur.
                </p>
                <input type="hidden" name="user" value={u.id} />
                <label htmlFor="confirm_email" className="label">
                  Retapez l’adresse email du compte
                </label>
                <input id="confirm_email" name="confirm_email" type="email" required className="input" autoComplete="off" />
                <label htmlFor="reason-d" className="label">
                  Motif
                </label>
                <input id="reason-d" name="reason" required minLength={3} maxLength={500} className="input" />
                <ConfirmButton className="btn-danger w-full" message="Supprimer définitivement ce compte ?">
                  Supprimer définitivement
                </ConfirmButton>
              </ActionForm>
            )}
          </section>
        </>
      )}

      <section className="card space-y-2">
        <h2 className="font-semibold">Historique des décisions</h2>
        {u.history.length ? (
          <ul className="space-y-1 text-sm">
            {u.history.map((h, i) => (
              <li key={i}>
                <span className="text-stone-500">{fmtDate(h.at)}</span> · {ACTION_LABEL[h.action] ?? h.action}
                {typeof h.details?.reason === "string" && <span className="text-stone-500"> — {h.details.reason}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">Aucune décision enregistrée.</p>
        )}
      </section>
    </div>
  );
}
