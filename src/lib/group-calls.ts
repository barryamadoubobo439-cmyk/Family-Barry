import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deactivateMeeting, kickParticipants, rtkEnabled } from "@/lib/realtimekit";
import { getQuotaStatus, mustStop, type Pool, type QuotaStatus } from "@/lib/rtk-quota";
import { sendPush } from "@/lib/push";

function logError(context: string, error: unknown) {
  console.error(`[appels de groupe] ${context}:`, error instanceof Error ? error.message : error);
}

/**
 * Applique côté Cloudflare le résultat d'un ménage `gc_sweep` / `gc_quota_stop` :
 * expulse les connexions fermées et désactive les réunions terminées, pour que
 * Cloudflare arrête de compter des minutes.
 */
async function applyActions(rows: { action: string; meeting_id: string | null; participant_id: string | null }[]) {
  const kicks = new Map<string, string[]>();
  const deactivate = new Set<string>();
  for (const row of rows) {
    if (!row.meeting_id) continue;
    if (row.action === "deactivate") deactivate.add(row.meeting_id);
    else if (row.action === "kick" && row.participant_id) {
      kicks.set(row.meeting_id, [...(kicks.get(row.meeting_id) ?? []), row.participant_id]);
    }
  }
  await Promise.all([
    ...[...kicks].filter(([m]) => !deactivate.has(m)).map(([m, ids]) =>
      kickParticipants(m, ids).catch((e) => logError("expulsion", e)),
    ),
    ...[...deactivate].map((m) => deactivateMeeting(m).catch((e) => logError("désactivation", e))),
  ]);
}

/** Ferme les connexions mortes et les appels vides ou trop longs. */
export async function sweepGroupCalls(supabase: SupabaseClient) {
  if (!rtkEnabled()) return;
  const { data, error } = await supabase.rpc("gc_sweep");
  if (error) return logError("ménage", error);
  await applyActions(data ?? []);
}

/** Termine immédiatement une réunion côté Cloudflare. */
export async function endMeeting(meetingId: string | null) {
  if (!meetingId || !rtkEnabled()) return;
  await deactivateMeeting(meetingId).catch((e) => logError("fin de réunion", e));
}

/**
 * Vérifie le quota. Si un type d'appel atteint la limite, coupe les appels en cours
 * de ce type dans la famille et prévient les administrateurs (une fois par cycle).
 */
export async function enforceQuota(
  supabase: SupabaseClient,
  adminIds: string[],
): Promise<QuotaStatus | null> {
  let status: QuotaStatus;
  try {
    status = await getQuotaStatus(supabase);
  } catch (error) {
    logError("quota", error);
    return null;
  }
  const cycle = status.start.toISOString().slice(0, 10);
  for (const pool of ["audio", "video"] as Pool[]) {
    const usage = status.pools[pool];
    const label = pool === "audio" ? "audio" : "vidéo";
    if (mustStop(usage)) {
      const { data } = await supabase.rpc("gc_quota_stop", { p_kind: pool });
      await applyActions((data ?? []).map((r: { meeting_id: string }) => ({ action: "deactivate", meeting_id: r.meeting_id, participant_id: null })));
    }
    if (usage.level === "blocked" || usage.level === "warning") {
      const level = usage.level === "blocked" ? "limit" : "warning";
      const { data: first } = await supabase.rpc("rtk_alert_once", { p_month: cycle, p_pool: pool, p_level: level });
      if (first) {
        await sendPush(adminIds, {
          title: level === "limit" ? `⛔ Appels de groupe ${label} suspendus` : `⚠️ Quota d’appels de groupe ${label}`,
          body:
            level === "limit"
              ? `La limite de ${Math.round(usage.limit).toLocaleString("fr-FR")} minutes-participants est atteinte : aucun dépassement payant ne sera déclenché.`
              : `${Math.round(usage.percentOfIncluded)} % du quota gratuit utilisé (${Math.round(usage.used).toLocaleString("fr-FR")} / ${usage.included.toLocaleString("fr-FR")} minutes-participants).`,
          url: "/administration",
          tag: `rtk-${pool}-${level}`,
        }, supabase);
      }
    }
  }
  return status;
}

export const GROUP_ERRORS: Record<string, string> = {
  not_in_family: "Vous devez faire partie d’une famille.",
  no_invitees: "Choisissez au moins une personne.",
  too_many_participants: "Trop de participants pour ce type d’appel.",
  invitee_not_in_family: "Une des personnes choisies ne fait pas partie de la famille.",
  not_found: "Appel introuvable.",
  call_ended: "Cet appel est terminé.",
  not_invited: "Vous n’êtes pas invité à cet appel.",
  call_full: "L’appel est complet.",
};

export function groupErrorMessage(error: { message?: string } | null | undefined, fallback: string) {
  const code = Object.keys(GROUP_ERRORS).find((k) => error?.message?.includes(k));
  return code ? GROUP_ERRORS[code] : fallback;
}
