import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Quota mensuel de Cloudflare RealtimeKit et garde-fous contre la facturation.
 *
 * Cloudflare offre chaque mois (tarifs officiels, vérifiés en décembre 2026) :
 *  - 10 000 minutes-participants « audio seul »  → puis 0,0005 $ / minute ;
 *  - 10 000 minutes-participants « audio/vidéo » → puis 0,002 $ / minute.
 * Une minute-participant = une personne connectée pendant une minute :
 * un appel de 30 minutes à 10 personnes consomme 300 minutes-participants.
 *
 * Family Barry bloque les appels de groupe AVANT d'atteindre le quota gratuit
 * (marge de sécurité), sauf dépassement explicitement autorisé par le propriétaire
 * via les variables d'environnement Vercel.
 */

export type Pool = "audio" | "video";

export const PRICE_PER_MINUTE_USD: Record<Pool, number> = { audio: 0.0005, video: 0.002 };

/** Minutes réservées par participant au moment de rejoindre (marge pour finir l'appel). */
const JOIN_RESERVE_MINUTES = 5;

function intEnv(name: string, fallback: number, min: number, max: number) {
  const raw = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
}

export function quotaSettings() {
  return {
    included: {
      audio: intEnv("RTK_AUDIO_INCLUDED_MINUTES", 10_000, 0, 10_000_000),
      video: intEnv("RTK_VIDEO_INCLUDED_MINUTES", 10_000, 0, 10_000_000),
    } as Record<Pool, number>,
    /** Dépassement autorisé (payant) en minutes. 0 = aucune facturation possible. */
    authorizedOverage: {
      audio: intEnv("RTK_AUDIO_AUTHORIZED_OVERAGE_MINUTES", 0, 0, 10_000_000),
      video: intEnv("RTK_VIDEO_AUTHORIZED_OVERAGE_MINUTES", 0, 0, 10_000_000),
    } as Record<Pool, number>,
    safetyMarginPercent: intEnv("RTK_SAFETY_MARGIN_PERCENT", 5, 0, 50),
    alertPercent: intEnv("RTK_ALERT_PERCENT", 80, 1, 99),
    /** Jour de début du cycle de facturation Cloudflare (1 à 28). */
    cycleDay: intEnv("RTK_BILLING_CYCLE_DAY", 1, 1, 28),
    maxParticipants: {
      audio: intEnv("RTK_AUDIO_MAX_PARTICIPANTS", 50, 2, 100),
      // Première version : vidéo de groupe limitée à 4 personnes.
      video: intEnv("RTK_VIDEO_MAX_PARTICIPANTS", 4, 2, 4),
    } as Record<Pool, number>,
  };
}

/** Début (UTC) du cycle de facturation en cours. */
export function cycleStart(now = new Date(), day = quotaSettings().cycleDay) {
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth();
  if (now.getUTCDate() < day) month -= 1;
  if (month < 0) {
    month = 11;
    year -= 1;
  }
  return new Date(Date.UTC(year, month, day));
}

export function cycleEnd(start: Date) {
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()));
}

export type PoolUsage = {
  pool: Pool;
  /** Compteur Family Barry (minutes-participants). */
  counted: number;
  /** Minutes en plus constatées par Cloudflare et non vues par Family Barry. */
  cloudflareExtra: number;
  /** Consommation retenue pour les décisions (la plus prudente). */
  used: number;
  included: number;
  authorizedOverage: number;
  /** Seuil où Family Barry bloque les appels de groupe. */
  limit: number;
  remainingFree: number;
  remainingBeforeLimit: number;
  percentOfIncluded: number;
  openConnections: number;
  level: "ok" | "warning" | "blocked";
  /** Coût estimé du mois (0 tant que le quota gratuit n'est pas dépassé). */
  estimatedCostUsd: number;
};

export type QuotaStatus = {
  start: Date;
  end: Date;
  cloudflareTotal: number;
  pools: Record<Pool, PoolUsage>;
};

export async function getQuotaStatus(supabase: SupabaseClient): Promise<QuotaStatus> {
  const settings = quotaSettings();
  const start = cycleStart();
  const end = cycleEnd(start);
  const [{ data: usage, error }, { data: cfTotal }] = await Promise.all([
    supabase.rpc("rtk_usage", { p_month_start: start.toISOString() }).single<{
      audio_seconds: number;
      video_seconds: number;
      audio_open: number;
      video_open: number;
    }>(),
    supabase.rpc("rtk_cloudflare_total", { p_month: start.toISOString().slice(0, 10) }),
  ]);
  if (error) throw error;

  const counted: Record<Pool, number> = {
    audio: Number(usage?.audio_seconds ?? 0) / 60,
    video: Number(usage?.video_seconds ?? 0) / 60,
  };
  const open: Record<Pool, number> = { audio: usage?.audio_open ?? 0, video: usage?.video_open ?? 0 };
  const cloudflareTotal = Number(cfTotal ?? 0);
  // Cloudflare ne sépare pas audio et vidéo dans ses statistiques : par prudence,
  // tout écart en plus est ajouté aux deux compteurs.
  const extra = Math.max(0, cloudflareTotal - counted.audio - counted.video);

  const pools = {} as Record<Pool, PoolUsage>;
  for (const pool of ["audio", "video"] as Pool[]) {
    const included = settings.included[pool];
    const authorizedOverage = settings.authorizedOverage[pool];
    const margin = Math.ceil((included * settings.safetyMarginPercent) / 100);
    const limit = Math.max(0, included + authorizedOverage - margin);
    const used = counted[pool] + extra;
    const level =
      used + open[pool] >= limit
        ? "blocked"
        : used >= (included * settings.alertPercent) / 100 || used >= limit * 0.9
          ? "warning"
          : "ok";
    pools[pool] = {
      pool,
      counted: counted[pool],
      cloudflareExtra: extra,
      used,
      included,
      authorizedOverage,
      limit,
      remainingFree: Math.max(0, included - used),
      remainingBeforeLimit: Math.max(0, limit - used),
      percentOfIncluded: included > 0 ? (used / included) * 100 : 100,
      openConnections: open[pool],
      level,
      estimatedCostUsd: Math.max(0, used - included) * PRICE_PER_MINUTE_USD[pool],
    };
  }
  return { start, end, cloudflareTotal, pools };
}

/** Une nouvelle personne peut-elle rejoindre un appel de ce type ? */
export function canJoin(usage: PoolUsage) {
  return usage.used + (usage.openConnections + 1) * JOIN_RESERVE_MINUTES < usage.limit;
}

/** Les appels en cours de ce type doivent-ils être coupés ? */
export function mustStop(usage: PoolUsage) {
  return usage.used + usage.openConnections >= usage.limit;
}

export function quotaMessage(pool: Pool) {
  return pool === "audio"
    ? "Le quota gratuit d’appels audio de groupe de ce mois est presque épuisé : les appels de groupe audio sont suspendus jusqu’au prochain cycle. Les appels à deux restent disponibles."
    : "Le quota gratuit d’appels vidéo de groupe de ce mois est presque épuisé : les appels vidéo de groupe sont suspendus jusqu’au prochain cycle. Les appels à deux restent disponibles.";
}
