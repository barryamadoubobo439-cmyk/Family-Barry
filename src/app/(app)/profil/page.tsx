import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { ActionForm, SubmitButton } from "@/components/form";
import { PushToggle } from "@/components/push-toggle";
import { RingtoneHelp } from "@/components/ringtone-help";
import { AndroidAppCard } from "@/components/android-app-card";
import { UpdateSettings } from "@/components/app-update";
import { getFamilyContext } from "@/lib/data";
import { updateDisplayName } from "@/lib/family-actions";
import { signOut } from "@/app/connexion/actions";

export const metadata: Metadata = { title: "Mon profil" };

export default async function ProfilePage() {
  const { profile, email } = await getFamilyContext();

  return (
    <div className="space-y-6">
      <h1 className="page-title">Profil et paramètres</h1>

      <section className="card flex items-center gap-4">
        <Avatar id={profile.id} name={profile.display_name} />
        <div className="min-w-0">
          <p className="font-semibold">{profile.display_name}</p>
          <p className="truncate text-sm text-stone-500">{email}</p>
        </div>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Prénom affiché</h2>
        <ActionForm action={updateDisplayName} keepValues className="flex flex-wrap gap-2">
          <label htmlFor="display_name" className="sr-only">
            Prénom
          </label>
          <input
            id="display_name"
            name="display_name"
            required
            maxLength={60}
            defaultValue={profile.display_name}
            className="input flex-1"
          />
          <SubmitButton pendingText="…">Enregistrer</SubmitButton>
        </ActionForm>
      </section>

      <AndroidAppCard />
      <section className="card">
        <h2 className="mb-3 font-semibold">Notifications</h2>
        <PushToggle />
        <RingtoneHelp />
      </section>

      <section className="card" aria-labelledby="maj-titre">
        <h2 id="maj-titre" className="mb-3 font-semibold">
          Mises à jour de l’application
        </h2>
        <UpdateSettings />
      </section>

      <form action={signOut}>
        <SubmitButton className="btn-secondary w-full" pendingText="Déconnexion…">
          Se déconnecter
        </SubmitButton>
      </form>
    </div>
  );
}
