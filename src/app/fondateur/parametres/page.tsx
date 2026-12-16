import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/form";
import { ConfirmButton } from "@/components/confirm-button";
import { fmtDate, getFounderContext } from "@/lib/founder";
import { setAnnouncement, setBooleanSetting } from "../actions";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Paramètres" };

type Setting = { key: string; value: unknown; updated_at: string };

const TOGGLES = [
  { key: "signups_open", title: "Inscriptions", on: "Ouvertes", off: "Fermées", help: "Fermées : personne ne peut créer de nouveau compte." },
  {
    key: "family_creation_open",
    title: "Création de familles",
    on: "Autorisée",
    off: "Fermée",
    help: "Fermée : les nouveaux inscrits peuvent seulement rejoindre une famille existante avec un code.",
  },
  { key: "group_calls_enabled", title: "Réunions familiales", on: "Activées", off: "Désactivées", help: "Les appels à deux restent toujours disponibles." },
  { key: "assistant_enabled", title: "Assistant IA", on: "Activé", off: "Désactivé", help: "Désactivé : le bouton de l’assistant disparaît pour tout le monde." },
] as const;

export default async function FounderSettingsPage() {
  const { supabase } = await getFounderContext();
  const { data } = await supabase.from("platform_settings").select("key, value, updated_at").returns<Setting[]>();
  const byKey = Object.fromEntries((data ?? []).map((s) => [s.key, s]));
  const announcement = typeof byKey.announcement?.value === "string" ? (byKey.announcement.value as string) : "";

  return (
    <div className="space-y-4">
      <PageHeader title="Paramètres de la plateforme" icon="sliders" tone="violet" />
      <p className="text-sm text-stone-600">Ces réglages s’appliquent à toutes les familles. Chaque changement est inscrit au journal.</p>

      {TOGGLES.map((t) => {
        const on = byKey[t.key]?.value !== false;
        return (
          <section key={t.key} className="card space-y-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{t.title}</h2>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${on ? "bg-emerald-50 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
                {on ? t.on : t.off}
              </span>
            </div>
            <p className="text-sm text-stone-600">{t.help}</p>
            <ActionForm action={setBooleanSetting}>
              <input type="hidden" name="key" value={t.key} />
              <input type="hidden" name="value" value={on ? "false" : "true"} />
              <ConfirmButton className={on ? "btn-secondary w-full" : "btn-primary w-full"} message={`${t.title} : confirmer le changement ?`}>
                {on ? `Désactiver` : `Activer`}
              </ConfirmButton>
            </ActionForm>
            {byKey[t.key] && <p className="text-xs text-stone-400">Modifié le {fmtDate(byKey[t.key].updated_at)}</p>}
          </section>
        );
      })}

      <section className="card space-y-2">
        <h2 className="font-semibold">📢 Annonce à tous les utilisateurs</h2>
        <p className="text-sm text-stone-600">Affichée en haut de l’application (maintenance, nouveauté…). Laissez vide pour la retirer.</p>
        <ActionForm action={setAnnouncement} keepValues className="space-y-2">
          <label htmlFor="announcement" className="sr-only">
            Annonce
          </label>
          <textarea id="announcement" name="announcement" defaultValue={announcement} maxLength={300} rows={3} className="input" />
          <SubmitButton className="btn-primary w-full">Publier</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
