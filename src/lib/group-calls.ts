import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Réunions familiales (appels de groupe).
 *
 * Chaque participant est relié directement aux autres (WebRTC en « maillage »), comme pour les
 * appels à deux : aucun serveur média payant. La signalisation passe par le canal Supabase
 * Realtime privé « meet:<id> » (voir la migration group_meetings_direct).
 *
 * En maillage, chaque téléphone envoie sa vidéo à chacun des autres : au-delà de 6 personnes en
 * vidéo, la connexion montante d'un téléphone sur réseau mobile ne suffirait plus.
 */
export const MEETING_LIMITS = { audio: 12, video: 6 } as const;
export type MeetingKind = keyof typeof MEETING_LIMITS;

/** Relais TURN Cloudflare configuré (indispensable derrière certains réseaux mobiles). */
export function turnEnabled() {
  return Boolean(process.env.CLOUDFLARE_TURN_KEY_ID && process.env.CLOUDFLARE_TURN_KEY_API_TOKEN);
}

/** Ferme les connexions sans signe de vie et termine les réunions vides ou trop longues. */
export async function sweepGroupCalls(supabase: SupabaseClient) {
  const { error } = await supabase.rpc("gc_sweep");
  if (error) console.error("[réunions] ménage :", error.message);
}

export const GROUP_ERRORS: Record<string, string> = {
  not_in_family: "Vous devez faire partie d’une famille.",
  no_invitees: "Choisissez au moins une personne.",
  too_many_participants: "Trop de participants pour ce type de réunion.",
  invitee_not_in_family: "Une des personnes choisies ne fait pas partie de la famille.",
  not_found: "Réunion introuvable.",
  call_ended: "Cette réunion est terminée.",
  not_invited: "Vous n’êtes pas invité à cette réunion.",
  not_in_call: "Rejoignez la réunion pour inviter quelqu’un.",
  call_full: "La réunion est complète.",
  group_calls_disabled: "Les réunions familiales sont momentanément désactivées par le fondateur de Family Barry.",
};

export function groupErrorMessage(error: { message?: string } | null | undefined, fallback: string) {
  const code = Object.keys(GROUP_ERRORS).find((k) => error?.message?.includes(k));
  return code ? GROUP_ERRORS[code] : fallback;
}
