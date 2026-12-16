import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { ConfirmButton } from "@/components/confirm-button";
import { ActionForm, SubmitButton } from "@/components/form";
import { Icon, IconBadge } from "@/components/icons";
import { PageHeader } from "@/components/ui/page-header";
import { getFamilyContext } from "@/lib/data";
import { leaveFamily, regenerateInviteCode, renameFamily } from "@/lib/family-actions";

export const metadata: Metadata = { title: "Famille" };

export default async function FamilyPage() {
  const { family, members, profile } = await getFamilyContext();
  const isAdmin = profile.role === "admin";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Votre famille"
        title={family.name}
        subtitle={`${members.length} membre${members.length > 1 ? "s" : ""}`}
        icon="users"
        tone="violet"
      />

      <section aria-labelledby="membres-titre">
        <h2 id="membres-titre" className="section-title mb-3">
          Membres
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {members.map((m, i) => (
            <li key={m.id} className="card card-hover rise flex items-center gap-3" style={{ "--i": i } as React.CSSProperties}>
              <Avatar id={m.id} name={m.display_name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-stone-900">
                  {m.display_name}
                  {m.id === profile.id && <span className="font-normal text-stone-400"> (vous)</span>}
                </p>
                <p className="text-xs text-stone-500">{m.role === "admin" ? "Administrateur" : "Membre"}</p>
              </div>
              {m.role === "admin" && (
                <span className="badge bg-brand-100 text-brand-700">
                  <Icon name="shield" className="h-3 w-3" />
                  Admin
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card bg-aurora-soft relative overflow-hidden">
        <div className="flex items-start gap-3">
          <IconBadge name="heart" tone="rose" />
          <div>
            <h2 className="section-title">Inviter un proche</h2>
            <p className="mb-3 text-sm text-stone-600">
              Il crée son compte sur Family Barry, puis saisit ce code sur l’écran « Rejoindre une famille ».
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <code className="surface rounded-2xl border hairline px-5 py-2.5 font-mono text-2xl font-bold tracking-[0.3em] text-brand-700 shadow-sm select-all">
            {family.invite_code}
          </code>
          {isAdmin && (
            <form action={regenerateInviteCode}>
              <SubmitButton className="btn-secondary" pendingText="…">
                Générer un nouveau code
              </SubmitButton>
            </form>
          )}
        </div>
        {isAdmin && (
          <p className="mt-2 text-xs text-stone-500">Un nouveau code rend l’ancien inutilisable.</p>
        )}
      </section>

      {isAdmin && (
        <section className="card">
          <h2 className="section-title mb-3">Renommer la famille</h2>
          <ActionForm action={renameFamily} keepValues className="flex flex-wrap gap-2">
            <label htmlFor="name" className="sr-only">
              Nom de la famille
            </label>
            <input id="name" name="name" required maxLength={80} defaultValue={family.name} className="input flex-1" />
            <SubmitButton pendingText="…">Enregistrer</SubmitButton>
          </ActionForm>
        </section>
      )}

      <section className="card border-red-200/70">
        <h2 className="mb-1 flex items-center gap-2 font-display font-bold text-red-700">
          <Icon name="logout" className="h-5 w-5" /> Quitter la famille
        </h2>
        <p className="mb-3 text-sm text-stone-600">
          Vous n’aurez plus accès à ses données.
          {members.length === 1 && " Vous êtes le dernier membre : toutes les données de la famille seront supprimées."}
        </p>
        <form action={leaveFamily}>
          <ConfirmButton
            className="btn-danger"
            message={
              members.length === 1
                ? "Vous êtes le dernier membre. Quitter supprimera définitivement la famille et toutes ses données. Continuer ?"
                : "Quitter la famille ?"
            }
          >
            Quitter la famille
          </ConfirmButton>
        </form>
      </section>
    </div>
  );
}
