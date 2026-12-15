import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFamilyContext } from "@/lib/data";
import { formatDateTime, getTimeZone } from "@/lib/time";
import { rtkEnabled } from "@/lib/realtimekit";
import { pushEnabled } from "@/lib/push";
import { PRICE_PER_MINUTE_USD, getQuotaStatus, quotaSettings, type PoolUsage } from "@/lib/rtk-quota";
import { SyncUsageButton } from "@/components/group-calls/sync-usage-button";
import { assistantEnabled, assistantMonthlyLimit } from "@/lib/assistant/engine";

export const metadata: Metadata = { title: "Administration" };

const fmt = (n: number) => Math.round(n).toLocaleString("fr-FR");
const usd = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

function PoolCard({ usage }: { usage: PoolUsage }) {
  const label = usage.pool === "audio" ? "Appels audio de groupe" : "Appels vidéo de groupe";
  const pct = Math.min(100, usage.percentOfIncluded);
  const bar = usage.level === "blocked" ? "bg-red-600" : usage.level === "warning" ? "bg-amber-500" : "bg-emerald-600";
  const status =
    usage.level === "blocked"
      ? "⛔ Suspendus : limite atteinte"
      : usage.level === "warning"
        ? "⚠️ Bientôt épuisé"
        : "✅ Disponible";
  return (
    <section className="card space-y-3" aria-label={label}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{label}</h2>
          <p className="text-xs text-stone-500">
            {usage.pool === "audio" ? "Participants « audio seul » (preset Voice)" : "Participants audio/vidéo"}
          </p>
        </div>
        <span className="text-sm font-medium">{status}</span>
      </div>

      <div>
        <div
          className="h-3 overflow-hidden rounded-full bg-stone-200"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
          aria-label={`Quota gratuit consommé : ${Math.round(pct)} %`}
        >
          <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1 text-sm">
          <strong>{fmt(usage.used)}</strong> / {fmt(usage.included)} minutes-participants gratuites consommées (
          {usage.percentOfIncluded.toFixed(1)} %)
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-stone-500">Restant gratuit</dt>
        <dd className="text-right font-semibold">{fmt(usage.remainingFree)} min</dd>
        <dt className="text-stone-500">Restant avant blocage</dt>
        <dd className="text-right font-semibold">{fmt(usage.remainingBeforeLimit)} min</dd>
        <dt className="text-stone-500">Blocage automatique à</dt>
        <dd className="text-right">{fmt(usage.limit)} min</dd>
        <dt className="text-stone-500">Compteur Family Barry</dt>
        <dd className="text-right">{fmt(usage.counted)} min</dd>
        {usage.cloudflareExtra > 0 && (
          <>
            <dt className="text-stone-500">Écart relevé chez Cloudflare</dt>
            <dd className="text-right">+{fmt(usage.cloudflareExtra)} min</dd>
          </>
        )}
        <dt className="text-stone-500">Connexions en cours</dt>
        <dd className="text-right">{usage.openConnections}</dd>
        <dt className="text-stone-500">Dépassement payant autorisé</dt>
        <dd className="text-right">{usage.authorizedOverage > 0 ? `${fmt(usage.authorizedOverage)} min` : "Aucun"}</dd>
        <dt className="text-stone-500">Coût estimé ce cycle</dt>
        <dd className="text-right font-semibold">{usd(usage.estimatedCostUsd)}</dd>
      </dl>
      <p className="text-xs text-stone-500">
        Au-delà du quota gratuit, Cloudflare facture {usage.pool === "audio" ? "0,0005" : "0,002"} $ par
        minute-participant ({usd(usage.included > 0 ? PRICE_PER_MINUTE_USD[usage.pool] * 1000 : 0)} les 1 000 minutes).
      </p>
    </section>
  );
}

export default async function AdministrationPage() {
  const { supabase, profile } = await getFamilyContext();
  if (profile.role !== "admin") redirect("/accueil");
  const tz = await getTimeZone();
  const settings = quotaSettings();
  const enabled = rtkEnabled();

  const quota = await getQuotaStatus(supabase).catch(() => null);
  const { data: cf } = await supabase
    .from("rtk_cloudflare_usage")
    .select("total_minutes, fetched_at")
    .eq("month", quota?.start.toISOString().slice(0, 10) ?? "")
    .maybeSingle<{ total_minutes: number; fetched_at: string }>();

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
    { ok: enabled, label: "Cloudflare RealtimeKit (CLOUDFLARE_ACCOUNT_ID, REALTIMEKIT_APP_ID, CLOUDFLARE_API_TOKEN)" },
    { ok: Boolean(process.env.CLOUDFLARE_TURN_KEY_ID && process.env.CLOUDFLARE_TURN_KEY_API_TOKEN), label: "Relais TURN des appels à deux" },
    { ok: pushEnabled(), label: "Notifications push (alertes de quota, sonneries)" },
    { ok: assistantEnabled(), label: "Assistant IA Family Barry (ANTHROPIC_API_KEY)" },
    { ok: Boolean(process.env.CRON_SECRET), label: "Ménage automatique planifié (CRON_SECRET)" },
  ];

  return (
    <div className="space-y-6">
      <h1 className="page-title">Administration</h1>

      <section className="card space-y-2">
        <h2 className="font-semibold">Quota Cloudflare RealtimeKit</h2>
        {quota && (
          <p className="text-sm text-stone-600">
            Cycle du {formatDateTime(quota.start.toISOString(), tz)} au{" "}
            {formatDateTime(quota.end.toISOString(), tz)} (réinitialisation automatique).
          </p>
        )}
        <p className="text-sm text-stone-600">
          Une <strong>minute-participant</strong> = une personne connectée pendant une minute. Un appel de 30
          minutes à 10 personnes consomme <strong>300</strong> minutes-participants, pas 30. Les appels à deux
          passent en direct et ne consomment rien.
        </p>
        <p className="text-sm text-stone-600">
          Family Barry bloque les nouveaux appels de groupe à {100 - settings.safetyMarginPercent} % du quota
          gratuit et coupe les appels en cours à la limite : aucun dépassement payant n’est possible sans votre
          autorisation. Une alerte est envoyée aux administrateurs à {settings.alertPercent} %.
        </p>
      </section>

      {!enabled && (
        <p className="card text-sm text-amber-800" role="alert">
          RealtimeKit n’est pas encore configuré : les appels de groupe sont désactivés. Voir la documentation
          de déploiement.
        </p>
      )}

      {quota ? (
        <div className="grid gap-4 md:grid-cols-2">
          <PoolCard usage={quota.pools.audio} />
          <PoolCard usage={quota.pools.video} />
        </div>
      ) : (
        <p className="card text-sm text-red-700">Impossible de calculer la consommation pour le moment.</p>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Vérification auprès de Cloudflare</h2>
        <p className="text-sm text-stone-600">
          {cf
            ? `Dernier relevé : ${fmt(Number(cf.total_minutes))} minutes de session (audio et vidéo confondus), le ${formatDateTime(cf.fetched_at, tz)}.`
            : "Aucun relevé pour ce cycle."}{" "}
          Si Cloudflare compte plus que Family Barry, l’écart est ajouté par prudence aux deux compteurs.
        </p>
        {enabled && <SyncUsageButton />}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Réglages</h2>
        <ul className="space-y-1 text-sm">
          <li>
            Participants max. : {settings.maxParticipants.audio} en audio, {settings.maxParticipants.video} en
            vidéo
          </li>
          <li>Marge de sécurité : {settings.safetyMarginPercent} % · Alerte : {settings.alertPercent} %</li>
          <li>Début du cycle de facturation : le {settings.cycleDay} du mois (UTC)</li>
          <li>Durée maximale d’un appel : 3 h en audio, 1 h 30 en vidéo</li>
        </ul>
        <p className="text-xs text-stone-500">
          Ces réglages se changent dans Vercel (variables d’environnement RTK_…), ce qui réserve toute
          autorisation de dépassement payant au propriétaire du projet.
        </p>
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
