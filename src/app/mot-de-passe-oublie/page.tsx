import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { SecurityShell } from "@/components/security/shell";
import { requestPasswordReset } from "@/app/connexion/actions";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function ForgotPasswordPage() {
  return (
    <SecurityShell title="Mot de passe oublié" icon="key">
      <p className="text-sm text-stone-600">
        Saisissez l’adresse email de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.
      </p>
      <ActionForm action={requestPasswordReset} keepValues className="space-y-4">
        <div>
          <label htmlFor="email" className="label">
            Email
          </label>
          <input id="email" name="email" type="email" required className="input" autoComplete="email" />
        </div>
        <SubmitButton className="btn-primary w-full" pendingText="Envoi…">
          Recevoir le lien
        </SubmitButton>
      </ActionForm>
      <p className="text-center text-sm">
        <Link href="/connexion" className="text-brand-700 underline underline-offset-2">
          Retour à la connexion
        </Link>
      </p>
    </SecurityShell>
  );
}
