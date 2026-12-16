import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MfaVerify } from "@/components/security/mfa";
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
      <details className="text-sm text-stone-600">
        <summary className="cursor-pointer font-medium">Téléphone perdu ?</summary>
        <p className="mt-2">
          Utilisez votre appareil de secours s’il est lié. Sinon, la procédure de récupération est décrite dans la
          documentation de Family Barry (réservée au propriétaire du projet Supabase).
        </p>
      </details>
      <form action={signOut}>
        <button type="submit" className="btn-secondary w-full">
          Se déconnecter
        </button>
      </form>
    </SecurityShell>
  );
}
