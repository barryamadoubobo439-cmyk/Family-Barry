import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { ConfirmButton } from "@/components/confirm-button";
import { ActionForm, SubmitButton } from "@/components/form";
import { getFamilyContext } from "@/lib/data";
import { leaveFamily, regenerateInviteCode, renameFamily } from "@/lib/family-actions";

export const metadata: Metadata = { title: "Famille" };

export default async function FamilyPage() {
  const { family, members, profile } = await getFamilyContext();
  const isAdmin = profile.role === "admin";

  return (
    <div className="space-y-6">
      <h1 className="page-title">{family.name}</h1>

      <section className="card">
        <h2 className="mb-3 font-semibold">Membres ({members.length})</h2>
        <ul className="space-y-3">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3">
              <Avatar id={m.id} name={m.display_name} />
              <span className="flex-1 font-medium">
                {m.display_name}
                {m.id === profile.id && <span className="text-stone-400"> (vous)</span>}
              </span>
              {m.role === "admin" && (
                <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-900">Admin</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="mb-1 font-semibold">Inviter un proche</h2>
        <p className="mb-3 text-sm text-stone-600">
          Il crée son compte sur Family Barry, puis saisit ce code sur l’écran « Rejoindre une famille ».
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded-xl bg-stone-100 px-4 py-2 font-mono text-2xl font-bold tracking-[0.3em] select-all">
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
          <h2 className="mb-3 font-semibold">Renommer la famille</h2>
          <ActionForm action={renameFamily} keepValues className="flex flex-wrap gap-2">
            <label htmlFor="name" className="sr-only">
              Nom de la famille
            </label>
            <input id="name" name="name" required maxLength={80} defaultValue={family.name} className="input flex-1" />
            <SubmitButton pendingText="…">Enregistrer</SubmitButton>
          </ActionForm>
        </section>
      )}

      <section className="card">
        <h2 className="mb-1 font-semibold">Quitter la famille</h2>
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
