import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/form";
import { ConfirmButton } from "@/components/confirm-button";
import { SecurityCenter } from "@/components/security/center";
import { fmtDate, getFounderContext } from "@/lib/founder";
import { getSecurityStatus } from "@/lib/security";
import { cancelTransfer, startTransfer } from "../actions";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Sécurité" };

type Transfer = { id: string; to_user: string; status: string; created_at: string; expires_at: string };

export default async function FounderSecurityPage({ searchParams }: PageProps<"/fondateur/securite">) {
  const { supabase, email, userId } = await getFounderContext();
  const recovered = (await searchParams).recupere === "1";
  const status = await getSecurityStatus(supabase);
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
      <PageHeader title="Sécurité du compte fondateur" icon="shield" tone="mint" />

      <p className="text-sm text-stone-600">
        Votre statut de fondateur est lié à votre <strong>compte</strong> ({email}), jamais à un appareil : perdre ou
        changer de téléphone ne le modifie pas. La base de données exige seulement, pour chaque action de fondateur, une
        connexion vérifiée par l’un de vos appareils ou par un code de secours.
      </p>
      {status && <SecurityCenter status={status} email={email} isFounder recovered={recovered} />}

      <section className="card space-y-3">
        <h2 className="font-semibold">👑 Transférer le statut de fondateur</h2>
        <p className="text-sm text-stone-600">
          Il n’existe qu’un seul fondateur. Le transfert se fait en deux temps : vous le proposez ici, puis la personne
          l’accepte sous 72 h depuis son propre compte, protégé par sa double authentification. Vous redevenez alors un
          utilisateur ordinaire (votre famille et vos données ne changent pas).
        </p>
        {status?.cooldown_until && !transfer && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Transfert impossible pendant le délai de sécurité (jusqu’au {fmtDate(status.cooldown_until)}) : personne ne
            peut s’emparer du statut juste après un changement d’appareil ou une récupération.
          </p>
        )}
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
