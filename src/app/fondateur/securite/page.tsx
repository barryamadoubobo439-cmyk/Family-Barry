import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/form";
import { ConfirmButton } from "@/components/confirm-button";
import { MfaFactors } from "@/components/security/mfa";
import { fmtDate, getFounderContext } from "@/lib/founder";
import { cancelTransfer, startTransfer } from "../actions";

export const metadata: Metadata = { title: "Sécurité" };

type Transfer = { id: string; to_user: string; status: string; created_at: string; expires_at: string };

export default async function FounderSecurityPage() {
  const { supabase, email, userId } = await getFounderContext();
  const { data: pending } = await supabase
    .from("founder_transfers")
    .select("id, to_user, status, created_at, expires_at")
    .eq("from_user", userId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .returns<Transfer[]>();
  const transfer = pending?.[0];
  const { data: target } = transfer
    ? await supabase.rpc("founder_user", { p_user: transfer.to_user })
    : { data: null };

  return (
    <div className="space-y-4">
      <h1 className="page-title">Sécurité du compte fondateur</h1>

      <section className="card space-y-3">
        <h2 className="font-semibold">🔐 Double authentification</h2>
        <p className="text-sm text-stone-600">
          À chaque connexion de <strong>{email}</strong>, un code à 6 chiffres est demandé en plus du mot de passe. Sans ce
          code, la base de données refuse toutes les actions du fondateur.
        </p>
        <MfaFactors />
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">🛟 Récupération du compte</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
          <li>
            <strong>Mot de passe oublié</strong> : sur l’écran de connexion, « Mot de passe oublié ? » envoie un lien à {email}.
            Protégez cette boîte Gmail par sa propre validation en deux étapes.
          </li>
          <li>
            <strong>Téléphone perdu</strong> : utilisez l’appareil de secours lié ci-dessus (d’où l’importance d’en avoir deux).
          </li>
          <li>
            <strong>Dernier recours</strong> : le propriétaire du projet Supabase (votre compte) peut retirer l’appareil perdu
            depuis le tableau de bord Supabase (Authentication › Users › votre compte). Il n’existe aucun autre accès caché.
          </li>
        </ol>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">👑 Transférer le statut de fondateur</h2>
        <p className="text-sm text-stone-600">
          Il n’existe qu’un seul fondateur. Le transfert se fait en deux temps : vous le proposez ici, puis la personne
          l’accepte sous 72 h depuis son propre compte, protégé par sa double authentification. Vous redevenez alors un
          utilisateur ordinaire (votre famille et vos données ne changent pas).
        </p>
        {transfer ? (
          <div className="space-y-2">
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Proposition en attente pour {(target as { email?: string } | null)?.email ?? "un compte"} · expire le{" "}
              {fmtDate(transfer.expires_at)}
            </p>
            <ActionForm action={cancelTransfer}>
              <ConfirmButton className="btn-secondary w-full" message="Annuler la proposition de transfert ?">
                Annuler la proposition
              </ConfirmButton>
            </ActionForm>
          </div>
        ) : (
          <ActionForm action={startTransfer} keepValues className="space-y-2">
            <label htmlFor="email" className="label">
              Adresse email du futur fondateur
            </label>
            <input id="email" name="email" type="email" required className="input" autoComplete="off" />
            <label htmlFor="confirm" className="label">
              Tapez TRANSFÉRER pour confirmer
            </label>
            <input id="confirm" name="confirm" required className="input" autoComplete="off" />
            <SubmitButton className="btn-danger w-full" pendingText="Envoi…">
              Proposer le transfert
            </SubmitButton>
          </ActionForm>
        )}
      </section>
    </div>
  );
}
