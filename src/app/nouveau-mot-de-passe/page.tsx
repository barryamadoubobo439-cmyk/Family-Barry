import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { SecurityShell } from "@/components/security/shell";
import { updatePassword } from "@/app/connexion/actions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Nouveau mot de passe" };

export default async function NewPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/connexion");

  return (
    <SecurityShell title="Nouveau mot de passe" icon="lock">
      <ActionForm action={updatePassword} className="space-y-4">
        <div>
          <label htmlFor="password" className="label">
            Nouveau mot de passe (8 caractères minimum)
          </label>
          <input id="password" name="password" type="password" required minLength={8} className="input" autoComplete="new-password" />
        </div>
        <div>
          <label htmlFor="confirm" className="label">
            Confirmez le mot de passe
          </label>
          <input id="confirm" name="confirm" type="password" required minLength={8} className="input" autoComplete="new-password" />
        </div>
        <SubmitButton className="btn-primary w-full" pendingText="Enregistrement…">
          Enregistrer
        </SubmitButton>
      </ActionForm>
      <p className="text-xs text-stone-500">
        Compte protégé par la double authentification ? Le serveur exige d’abord le code de votre application ou un code
        de secours :{" "}
        <Link href="/verification" className="font-medium text-brand-700 underline">
          page Vérification
        </Link>
        .
      </p>
    </SecurityShell>
  );
}
