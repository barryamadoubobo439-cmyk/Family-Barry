import type { Metadata } from "next";
import Link from "next/link";
import { AvatarEditor } from "@/components/avatar-editor";
import { ActionForm, SubmitButton } from "@/components/form";
import { PushToggle } from "@/components/push-toggle";
import { RingtoneHelp } from "@/components/ringtone-help";
import { AndroidAppCard } from "@/components/android-app-card";
import { UpdateSettings } from "@/components/app-update";
import { Icon, IconBadge, type IconName, type Tone } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { PageHeader } from "@/components/ui/page-header";
import { getFamilyContext } from "@/lib/data";
import { updateDisplayName } from "@/lib/family-actions";
import { signOut } from "@/app/connexion/actions";
import { submitReport } from "./actions";

export const metadata: Metadata = { title: "Mon profil" };

function SectionHead({ id, icon, tone, title, children }: { id?: string; icon: IconName; tone: Tone; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <IconBadge name={icon} tone={tone} />
      <div className="min-w-0">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {children && <p className="text-sm text-stone-600">{children}</p>}
      </div>
    </div>
  );
}

export default async function ProfilePage() {
  const { profile, email, familyId, members } = await getFamilyContext();

  return (
    <div className="space-y-6">
      <PageHeader title="Profil et paramètres" subtitle="Votre compte, vos préférences et la sécurité." icon="user" tone="violet" />

      <section className="card space-y-4 overflow-hidden" aria-labelledby="photo-titre">
        <div className="bg-aurora aurora-animated fb-night -mx-4 -mt-4 mb-2 px-4 pt-5 pb-4 text-center text-white sm:-mx-5 sm:-mt-5 sm:px-5 sm:text-left">
          <p className="font-display text-xl font-bold">{profile.display_name}</p>
          <p className="truncate text-sm text-white/80">{email}</p>
          <span className="badge mt-2 bg-white/20 text-white">{profile.role === "admin" ? "Administrateur de la famille" : "Membre de la famille"}</span>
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
        <SectionHead icon="edit" tone="ink" title="Prénom affiché" />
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

      <section className="card" aria-labelledby="apparence-titre">
        <SectionHead id="apparence-titre" icon="sun" tone="amber" title="Apparence">
          Clair, sombre, ou automatique selon votre téléphone.
        </SectionHead>
        <ThemeToggle withLabels />
      </section>

      <AndroidAppCard />
      <section className="card">
        <SectionHead icon="bell" tone="sun" title="Notifications">
          Messages, appels et réunions, même application fermée.
        </SectionHead>
        <PushToggle />
        <RingtoneHelp />
      </section>

      <section className="card" aria-labelledby="maj-titre">
        <SectionHead id="maj-titre" icon="download" tone="sky" title="Mises à jour de l’application" />
        <UpdateSettings />
      </section>

      <section className="card space-y-2" aria-labelledby="securite-titre">
        <SectionHead id="securite-titre" icon="shield" tone="mint" title="Sécurité du compte">
          Double authentification, appareils de confiance, codes de secours en cas de perte du téléphone.
        </SectionHead>
        <Link href="/securite" className="btn-secondary inline-flex items-center gap-2">
          Gérer la sécurité <Icon name="arrow" className="h-4 w-4" />
        </Link>
      </section>

      <section className="card" aria-labelledby="signaler-titre">
        <SectionHead id="signaler-titre" icon="flag" tone="rose" title="Signaler un problème">
          Abus, fraude, souci d’invitation ou de compte, bug : votre message est transmis directement au fondateur de
          Family Barry.
        </SectionHead>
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
        <SubmitButton className="btn-secondary w-full text-red-600" pendingText="Déconnexion…">
          Se déconnecter
        </SubmitButton>
      </form>
    </div>
  );
}
