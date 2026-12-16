import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { SecurityShell } from "@/components/security/shell";
import { signOut } from "@/app/connexion/actions";
import { createClient } from "@/lib/supabase/server";
import type { AccessState } from "@/lib/data";
import { contestSuspension } from "./actions";

export const metadata: Metadata = { title: "Accès suspendu" };

export default async function SuspendedPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/connexion");
  const { data: raw } = await supabase.rpc("my_access_state");
  const access = raw as AccessState | null;
  if (!access?.account && !access?.family) redirect("/accueil");

  const account = access.account;
  const title = account
    ? account.status === "banned"
      ? "Compte bloqué"
      : "Compte suspendu"
    : "Famille suspendue";

  return (
    <SecurityShell title={title} icon="alert">
      <p className="text-sm text-stone-700">
        {account
          ? "L’accès à Family Barry est suspendu pour ce compte."
          : "L’espace de votre famille est momentanément suspendu par le fondateur de Family Barry."}
      </p>
      <dl className="space-y-1 rounded-2xl bg-stone-100 px-3 py-2 text-sm">
        <dt className="text-stone-500">Motif</dt>
        <dd className="font-medium">{account?.reason ?? access.family?.reason}</dd>
        {account?.until && (
          <>
            <dt className="text-stone-500">Jusqu’au</dt>
            <dd className="font-medium">
              {new Date(account.until).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Conakry" })}
            </dd>
          </>
        )}
      </dl>
      <p className="text-xs text-stone-500">Vos données ne sont pas supprimées.</p>
      <ActionForm action={contestSuspension} className="space-y-2">
        <label htmlFor="message" className="label">
          Contacter le fondateur
        </label>
        <textarea id="message" name="message" required minLength={5} maxLength={2000} rows={3} className="input" />
        <SubmitButton className="btn-secondary w-full" pendingText="Envoi…">
          Envoyer
        </SubmitButton>
      </ActionForm>
      <form action={signOut}>
        <button type="submit" className="btn-primary w-full">
          Se déconnecter
        </button>
      </form>
    </SecurityShell>
  );
}
