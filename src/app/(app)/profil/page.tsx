import type { Metadata } from "next";
import Link from "next/link";
import { AvatarEditor } from "@/components/avatar-editor";
import { ActionForm, SubmitButton } from "@/components/form";
import { PushToggle } from "@/components/push-toggle";
import { RingtoneHelp } from "@/components/ringtone-help";
import { AndroidAppCard } from "@/components/android-app-card";
import { UpdateSettings } from "@/components/app-update";
import { getFamilyContext } from "@/lib/data";
import { updateDisplayName } from "@/lib/family-actions";
import { signOut } from "@/app/connexion/actions";
import { submitReport } from "./actions";

export const metadata: Metadata = { title: "Mon profil" };

export default async function ProfilePage() {
  const { profile, email, familyId, members } = await getFamilyContext();

  return (
    <div className="space-y-6">
      <h1 className="page-title">Profil et paramètres</h1>

      <section className="card space-y-4" aria-labelledby="photo-titre">
        <div className="min-w-0 text-center sm:text-left">
          <p className="text-lg font-semibold">{profile.display_name}</p>
          <p className="truncate text-sm text-stone-500">{email}</p>
        </div>
        <h2 id="photo-titre" className="sr-only">
          Photo de profil
        </h2>
        <AvatarEditor
          userId={profile.id}
          familyId={familyId}
          name={profile.display_name}
          hasPhoto={Boolean(profile.avatar_path)}
        />
        <p className="text-xs text-stone-500">
          Votre photo est visible uniquement par les membres de votre famille : messages, appels, liste des membres…
        </p>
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

      <section className="card space-y-2" aria-labelledby="securite-titre">
        <h2 id="securite-titre" className="font-semibold">
          🔐 Sécurité du compte
        </h2>
        <p className="text-sm text-stone-600">
          Double authentification, appareils de confiance, codes de secours en cas de perte du téléphone.
        </p>
        <Link href="/securite" className="btn-secondary inline-block">
          Gérer la sécurité
        </Link>
      </section>

      <section className="card" aria-labelledby="signaler-titre">
        <h2 id="signaler-titre" className="mb-1 font-semibold">
          🚩 Signaler un problème
        </h2>
        <p className="mb-3 text-sm text-stone-600">
          Abus, fraude, souci d’invitation ou de compte, bug : votre message est transmis directement au fondateur de
          Family Barry.
        </p>
        <ActionForm action={submitReport} className="space-y-2">
          <label htmlFor="category" className="label">
            Type de problème
          </label>
          <select id="category" name="category" required className="input" defaultValue="">
            <option value="" disabled>
              Choisir…
            </option>
            <option value="bug">Problème technique</option>
            <option value="compte">Mon compte</option>
            <option value="invitation">Invitation / rejoindre une famille</option>
            <option value="abus">Comportement abusif</option>
            <option value="fraude">Fraude</option>
            <option value="autre">Autre</option>
          </select>
          <label htmlFor="target" className="label">
            Personne concernée (facultatif)
          </label>
          <select id="target" name="target" className="input" defaultValue="">
            <option value="">Personne en particulier</option>
            {members
              .filter((m) => m.id !== profile.id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
          </select>
          <label htmlFor="report-message" className="label">
            Message
          </label>
          <textarea id="report-message" name="message" required minLength={5} maxLength={2000} rows={3} className="input" />
          <SubmitButton className="btn-secondary w-full" pendingText="Envoi…">
            Envoyer au fondateur
          </SubmitButton>
        </ActionForm>
      </section>

      <form action={signOut}>
        <SubmitButton className="btn-secondary w-full" pendingText="Déconnexion…">
          Se déconnecter
        </SubmitButton>
      </form>
    </div>
  );
}
