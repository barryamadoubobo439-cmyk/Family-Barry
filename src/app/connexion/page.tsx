import { Logo } from "@/components/logo";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { InstallAppButton } from "@/components/install-app";
import { signIn, signUp } from "./actions";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: PageProps<"/connexion">) {
  const { mode, erreur } = await searchParams;
  const isSignUp = mode === "inscription";

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2">
          <Logo className="h-10 w-10" />
          <span className="text-xl font-bold">Family Barry</span>
        </Link>

        <div className="card">
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-stone-100 p-1 text-sm font-medium">
            <Link
              href="/connexion"
              className={`rounded-lg py-2 text-center ${!isSignUp ? "bg-white shadow-sm" : "text-stone-500"}`}
            >
              Connexion
            </Link>
            <Link
              href="/connexion?mode=inscription"
              className={`rounded-lg py-2 text-center ${isSignUp ? "bg-white shadow-sm" : "text-stone-500"}`}
            >
              Inscription
            </Link>
          </div>

          {erreur && (
            <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              Le lien n’a pas pu ouvrir votre session (par exemple s’il a été ouvert sur un autre appareil). Votre email est probablement confirmé : connectez-vous ci-dessous.
            </p>
          )}

          {isSignUp ? (
            <ActionForm action={signUp} keepValues className="space-y-4">
              <div>
                <label htmlFor="display_name" className="label">
                  Prénom
                </label>
                <input id="display_name" name="display_name" required maxLength={60} className="input" autoComplete="given-name" />
              </div>
              <div>
                <label htmlFor="email" className="label">
                  Email
                </label>
                <input id="email" name="email" type="email" required className="input" autoComplete="email" />
              </div>
              <div>
                <label htmlFor="password" className="label">
                  Mot de passe
                </label>
                <input id="password" name="password" type="password" required minLength={6} className="input" autoComplete="new-password" />
              </div>
              <SubmitButton className="btn-primary w-full" pendingText="Création…">
                Créer mon compte
              </SubmitButton>
            </ActionForm>
          ) : (
            <ActionForm action={signIn} keepValues className="space-y-4">
              <div>
                <label htmlFor="email" className="label">
                  Email
                </label>
                <input id="email" name="email" type="email" required className="input" autoComplete="email" />
              </div>
              <div>
                <label htmlFor="password" className="label">
                  Mot de passe
                </label>
                <input id="password" name="password" type="password" required className="input" autoComplete="current-password" />
              </div>
              <SubmitButton className="btn-primary w-full" pendingText="Connexion…">
                Se connecter
              </SubmitButton>
              <p className="text-center text-sm">
                <Link href="/mot-de-passe-oublie" className="text-brand-700 underline underline-offset-2">
                  Mot de passe oublié ?
                </Link>
              </p>
            </ActionForm>
          )}
        </div>
        <div className="mt-6 flex justify-center">
          <InstallAppButton variant="hero" />
        </div>
      </div>
    </main>
  );
}
