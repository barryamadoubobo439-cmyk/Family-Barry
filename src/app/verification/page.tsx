import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MfaVerify } from "@/components/security/mfa";
import { RecoveryCodeForm } from "@/components/security/recovery-form";
import { SecurityShell } from "@/components/security/shell";
import { signOut } from "@/app/connexion/actions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Vérification en deux étapes" };

export default async function VerificationPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/connexion");
  if (data.claims.aal === "aal2") redirect("/accueil");

  return (
    <SecurityShell title="Vérification en deux étapes" icon="🛡️">
      <p className="text-sm text-stone-600">
        Ce compte est protégé. Ouvrez votre application d’authentification et saisissez le code affiché pour{" "}
        <strong>Family Barry</strong>.
      </p>
      <MfaVerify next="/accueil" />
      <p className="text-xs text-stone-500">
        Plusieurs appareils liés (téléphone, tablette, ordinateur) ? Choisissez-en un ci-dessus : ils donnent tous accès.
      </p>
      <details className="rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-600">
        <summary className="cursor-pointer font-medium">Téléphone perdu ou en panne ? Utiliser un code de secours</summary>
        <div className="mt-3">
          <RecoveryCodeForm />
        </div>
      </details>
      <form action={signOut}>
        <button type="submit" className="btn-secondary w-full">
          Se déconnecter
        </button>
      </form>
    </SecurityShell>
  );
}
