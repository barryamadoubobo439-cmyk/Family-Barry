import { Logo } from "@/components/logo";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/form";
import { getViewer } from "@/lib/data";
import { createFamily, joinFamily } from "@/lib/family-actions";
import { signOut } from "@/app/connexion/actions";

export const metadata: Metadata = { title: "Bienvenue" };

export default async function WelcomePage() {
  const { profile } = await getViewer();
  if (profile.family_id) redirect("/accueil");

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-4 py-10">
      <div className="mb-8 text-center">
        <Logo className="mx-auto mb-4 h-12 w-12" />
        <h1 className="page-title">Bienvenue {profile.display_name} 👋</h1>
        <p className="mt-2 text-stone-600">Créez l’espace de votre famille, ou rejoignez-le avec un code.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card">
          <h2 className="mb-1 text-lg font-semibold">Créer une famille</h2>
          <p className="mb-4 text-sm text-stone-600">Vous en serez l’administrateur et pourrez inviter les autres.</p>
          <ActionForm action={createFamily} keepValues className="space-y-3">
            <label htmlFor="name" className="label">
              Nom de la famille
            </label>
            <input id="name" name="name" required maxLength={80} defaultValue="Famille Barry" className="input" />
            <SubmitButton className="btn-primary w-full" pendingText="Création…">
              Créer
            </SubmitButton>
          </ActionForm>
        </section>

        <section className="card">
          <h2 className="mb-1 text-lg font-semibold">Rejoindre une famille</h2>
          <p className="mb-4 text-sm text-stone-600">Demandez le code d’invitation à un membre (page Famille).</p>
          <ActionForm action={joinFamily} keepValues className="space-y-3">
            <label htmlFor="code" className="label">
              Code d’invitation
            </label>
            <input
              id="code"
              name="code"
              required
              maxLength={12}
              placeholder="Ex. 5TFLTZVK"
              autoCapitalize="characters"
              className="input font-mono uppercase tracking-widest"
            />
            <SubmitButton className="btn-secondary w-full" pendingText="Vérification…">
              Rejoindre
            </SubmitButton>
          </ActionForm>
        </section>
      </div>

      <form action={signOut} className="mt-8 text-center">
        <button className="text-sm text-stone-500 underline hover:text-stone-700">Se déconnecter</button>
      </form>
    </main>
  );
}
