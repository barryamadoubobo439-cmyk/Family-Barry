import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyContext } from "@/lib/data";
import { pushEnabled } from "@/lib/push";
import { MEETING_LIMITS, turnEnabled } from "@/lib/group-calls";
import { assistantEnabled, assistantMonthlyLimit } from "@/lib/assistant/engine";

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
      <h1 className="page-title">Administration</h1>

      <section className="card space-y-3" aria-label="Réunions familiales">
        <h2 className="font-semibold">Réunions familiales (appels de groupe)</h2>
        <p className="text-sm text-stone-600">
          Les téléphones des participants sont reliés directement entre eux, comme pour les appels à deux :
          <strong> aucun coût à la minute</strong>, aucun abonnement. Jusqu’à {MEETING_LIMITS.video} personnes en
          vidéo et {MEETING_LIMITS.audio} en audio.
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-stone-500">Réunions ce mois-ci</dt>
          <dd className="text-right font-semibold">{fmt(meetingCount)}</dd>
          <dt className="text-stone-500">Temps passé (toutes personnes)</dt>
          <dd className="text-right">{fmt(meetingMinutes)} min</dd>
          <dt className="text-stone-500">Relais de secours (TURN)</dt>
          <dd className="text-right">{relay ? "✅ Actif" : "⚠️ Non configuré"}</dd>
        </dl>
        {!relay && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
            Sans relais TURN, certaines connexions mobiles (4G) peuvent ne pas réussir à se relier. Ajoutez une clé
            TURN Cloudflare (gratuite jusqu’à 1 000 Go par mois) : voir la documentation de déploiement.
          </p>
        )}
        <p className="text-xs text-stone-500">Durée maximale d’une réunion : 3 h en audio, 1 h 30 en vidéo.</p>
      </section>

      <section className="card space-y-2" aria-label="Assistant IA">
        <h2 className="font-semibold">Assistant IA (Claude Haiku 5.5)</h2>
        {assistantEnabled() ? (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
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

      <section className="card space-y-2">
        <h2 className="font-semibold">Configuration</h2>
        <ul className="space-y-1 text-sm">
          {checks.map((c) => (
            <li key={c.label}>
              {c.ok ? "✅" : "⚪"} {c.label}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
