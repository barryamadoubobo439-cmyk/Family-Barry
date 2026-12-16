import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { MfaEnroll, MfaVerify } from "@/components/security/mfa";
import { SecurityShell } from "@/components/security/shell";
import { getViewer } from "@/lib/data";
import { acceptFounderTransfer } from "./actions";

export const metadata: Metadata = { title: "Devenir fondateur" };

export default async function FounderTransferPage() {
  const { supabase, access } = await getViewer();
  const transfer = access?.pending_transfer;
  if (!transfer) redirect("/accueil");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const hasFactor = aal?.nextLevel === "aal2";

  return (
    <SecurityShell title="Devenir fondateur de Family Barry" icon="crown">
      <p className="text-sm text-stone-700">
        <strong>{transfer.from}</strong> vous propose de reprendre le statut de fondateur : l’autorité la plus élevée de la
        plateforme. Le transfert est immédiat et définitif ; l’ancien fondateur redevient un utilisateur ordinaire.
      </p>
      <p className="text-xs text-stone-500">
        Proposition valable jusqu’au {new Date(transfer.expires_at).toLocaleString("fr-FR", { timeZone: "Africa/Conakry" })}.
      </p>
      {!access.strong_session ? (
        <div className="space-y-3 rounded-xl border border-stone-200 p-3">
          <p className="text-sm font-medium">
            Étape obligatoire : {hasFactor ? "validez votre code de double authentification." : "protégez votre compte par la double authentification."}
          </p>
          {hasFactor ? <MfaVerify /> : <MfaEnroll />}
        </div>
      ) : (
        <ActionForm action={acceptFounderTransfer} className="space-y-2">
          <input type="hidden" name="id" value={transfer.id} />
          <SubmitButton className="btn-primary w-full" pendingText="Transfert…">
            Accepter et devenir fondateur
          </SubmitButton>
        </ActionForm>
      )}
    </SecurityShell>
  );
}
