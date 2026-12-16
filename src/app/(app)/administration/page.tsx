import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyContext } from "@/lib/data";
import { pushEnabled } from "@/lib/push";
import { MEETING_LIMITS, turnEnabled } from "@/lib/group-calls";
import { assistantEnabled, assistantMonthlyLimit } from "@/lib/assistant/engine";
import { Icon, IconBadge } from "@/components/icons";
import { Ring } from "@/components/ui/charts";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";

export const metadata: Metadata = { title: "Administration" };

const fmt = (n: number) => Math.round(n).toLocaleString("fr-FR");
const usd = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

export default async function AdministrationPage() {
  const { supabase, profile } = await getFamilyContext();
  if (profile.role !== "admin") redirect("/accueil");
  const monthStart0 = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const { data: meetings } = await supabase
    .from("group_calls")
    .select("id, group_call_attendance(joined_at, left_at)")
    .gte("created_at", monthStart0)
    .returns<{ id: string; group_call_attendance: { joined_at: string; left_at: string | null }[] }[]>();
  const meetingCount = meetings?.length ?? 0;
  const meetingMinutes = (meetings ?? []).reduce(
    (sum, m) =>
      sum +
      m.group_call_attendance.reduce(
        (s2, a) => s2 + Math.max(0, ((a.left_at ? +new Date(a.left_at) : Date.now()) - +new Date(a.joined_at)) / 60000),
        0,
      ),
    0,
  );
  const relay = turnEnabled();

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { data: aiRows } = await supabase.rpc("assistant_usage", { p_since: monthStart });
  const ai = (aiRows as { family_requests: number; input_tokens: number; output_tokens: number; cache_read_tokens: number }[] | null)?.[0];
  const aiRequests = Number(ai?.family_requests ?? 0);
  const aiLimit = assistantMonthlyLimit();
  // Tarif Claude Haiku 5.5 : 0,10 $ / million de jetons en entrée, 0,50 $ en sortie, lecture du cache ≈ 0,01 $.
  const aiCost =
    (Number(ai?.input_tokens ?? 0) * 0.1 + Number(ai?.output_tokens ?? 0) * 0.5 + Number(ai?.cache_read_tokens ?? 0) * 0.01) / 1_000_000;

  const checks = [
    { ok: relay, label: "Relais Cloudflare TURN des appels et réunions (CLOUDFLARE_TURN_KEY_ID, CLOUDFLARE_TURN_KEY_API_TOKEN)" },
    { ok: pushEnabled(), label: "Notifications push (sonneries, invitations)" },
    { ok: assistantEnabled(), label: "Assistant IA Family Barry (ANTHROPIC_API_KEY)" },
    { ok: Boolean(process.env.CRON_SECRET), label: "Ménage automatique planifié (CRON_SECRET)" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Réservé aux administrateurs"
        title="Administration"
        subtitle="Consommation et configuration de l’espace familial."
        icon="settings"
        tone="ink"
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Réunions ce mois-ci" value={meetingCount} icon="video" tone="mint" index={0} />
        <StatCard label="Minutes en réunion" value={Math.round(meetingMinutes)} icon="clock" tone="sky" hint="Toutes personnes confondues" index={1} />
        <StatCard
          label="Demandes à l’assistant"
          value={aiRequests}
          icon="sparkles"
          tone="violet"
          hint={`sur ${fmt(aiLimit)} par mois`}
          index={2}
        />
        <StatCard label="Coût IA estimé" display={usd(aiCost)} icon="wallet" tone="sun" hint="Crédit prépayé" index={3} />
      </div>

      <section className="card space-y-3" aria-label="Réunions familiales">
        <div className="flex items-start gap-3">
          <IconBadge name="video" tone="mint" />
          <div>
            <h2 className="section-title">Réunions familiales</h2>
            <p className="text-sm text-stone-600">
              Les téléphones des participants sont reliés directement entre eux, comme pour les appels à deux :
              <strong> aucun coût à la minute</strong>, aucun abonnement. Jusqu’à {MEETING_LIMITS.video} personnes en
              vidéo et {MEETING_LIMITS.audio} en audio.
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl bg-stone-50 p-3 text-sm">
          <dt className="text-stone-500">Réunions ce mois-ci</dt>
          <dd className="text-right font-semibold">{fmt(meetingCount)}</dd>
          <dt className="text-stone-500">Temps passé (toutes personnes)</dt>
          <dd className="text-right">{fmt(meetingMinutes)} min</dd>
          <dt className="text-stone-500">Relais de secours (TURN)</dt>
          <dd className="text-right">
            {relay ? (
              <span className="badge bg-emerald-100 text-emerald-700">Actif</span>
            ) : (
              <span className="badge bg-amber-100 text-amber-800">Non configuré</span>
            )}
          </dd>
        </dl>
        {!relay && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
            Sans relais TURN, certaines connexions mobiles (4G) peuvent ne pas réussir à se relier. Ajoutez une clé
            TURN Cloudflare (gratuite jusqu’à 1 000 Go par mois) : voir la documentation de déploiement.
          </p>
        )}
        <p className="text-xs text-stone-500">Durée maximale d’une réunion : 3 h en audio, 1 h 30 en vidéo.</p>
      </section>

      <section className="card space-y-3" aria-label="Assistant IA">
        <div className="flex items-start gap-3">
          <IconBadge name="sparkles" tone="violet" />
          <h2 className="section-title self-center">Assistant IA (Claude Haiku 5.5)</h2>
        </div>
        {assistantEnabled() ? (
          <>
            <div className="flex items-center gap-4">
              <Ring value={aiLimit > 0 ? aiRequests / aiLimit : 0} size={72} />
              <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-stone-500">Demandes ce mois-ci</dt>
                <dd className="text-right font-semibold">
                  {fmt(aiRequests)} / {fmt(aiLimit)}
                </dd>
                <dt className="text-stone-500">Jetons lus / écrits</dt>
                <dd className="text-right">
                  {fmt(Number(ai?.input_tokens ?? 0) + Number(ai?.cache_read_tokens ?? 0))} / {fmt(Number(ai?.output_tokens ?? 0))}
                </dd>
                <dt className="text-stone-500">Coût estimé ce mois-ci</dt>
                <dd className="text-right font-semibold">{usd(aiCost)}</dd>
              </dl>
            </div>
            <p className="text-xs text-stone-500">
              Au-delà de {fmt(aiLimit)} demandes par mois (variable ASSISTANT_MONTHLY_LIMIT), l’assistant se met en
              pause jusqu’au 1er du mois suivant. Le crédit est prépayé chez Anthropic : il ne peut pas dépasser ce que
              vous avez acheté.
            </p>
          </>
        ) : (
          <p className="text-sm text-stone-600">
            Non activé : ajoutez la variable ANTHROPIC_API_KEY dans Vercel (voir la documentation de déploiement).
          </p>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex items-start gap-3">
          <IconBadge name="sliders" tone="ink" />
          <h2 className="section-title self-center">Configuration</h2>
        </div>
        <ul className="space-y-2 text-sm">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-2.5">
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${c.ok ? "bg-emerald-500 text-white" : "bg-stone-200 text-stone-500"}`}
              >
                <Icon name={c.ok ? "check" : "close"} className="h-3 w-3" strokeWidth={2.6} />
              </span>
              <span className={c.ok ? "text-stone-800" : "text-stone-500"}>
                <span className="sr-only">{c.ok ? "Actif : " : "Inactif : "}</span>
                {c.label}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
