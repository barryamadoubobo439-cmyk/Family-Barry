import { Wordmark } from "@/components/logo";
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
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="bg-aurora pointer-events-none absolute -top-28 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full opacity-20 blur-3xl" />
      <div className="relative w-full max-w-sm">
        <Link href="/" className="rise mb-6 flex justify-center">
          <Wordmark size="lg" />
        </Link>
        <div className="rise mb-5 text-center" style={{ "--i": 1 } as React.CSSProperties}>
          <h1 className="font-display text-2xl font-bold tracking-tight text-stone-900">
            {isSignUp ? "Créez votre compte" : "Content de vous revoir"}
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            {isSignUp ? "Quelques secondes suffisent pour rejoindre votre famille." : "Connectez-vous pour retrouver votre famille."}
          </p>
        </div>

        <div className="card rise p-5 sm:p-6" style={{ "--i": 2 } as React.CSSProperties}>
          <nav aria-label="Connexion ou inscription" className="segmented mb-5 grid-cols-2">
            <Link href="/connexion" aria-current={!isSignUp ? "page" : undefined} className="py-2 text-center">
              Connexion
            </Link>
            <Link href="/connexion?mode=inscription" aria-current={isSignUp ? "page" : undefined} className="py-2 text-center">
              Inscription
            </Link>
          </nav>

          {erreur && (
            <p role="alert" className="mb-4 rounded-2xl bg-red-50 p-3 text-sm text-red-700">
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
