import { ringGroupAgain } from "@/app/(app)/appels/group-actions";

/** Renvois de la notification d'invitation (ms après l'invitation), comme pour les appels à deux. */
const RING_AGAIN_AT = [7_000, 14_000, 21_000, 28_000, 35_000];

const timers = new Map<string, ReturnType<typeof setTimeout>[]>();

/**
 * Fait sonner les invités pendant toute la durée de sonnerie : une notification ne sonne qu'une fois,
 * on la renvoie donc toutes les quelques secondes tant qu'ils n'ont pas rejoint la réunion.
 * Les minuteurs sont gardés hors des composants : ils continuent quand on passe à l'écran de la réunion.
 */
export function keepMeetingRinging(callId: string) {
  stopMeetingRinging(callId);
  timers.set(
    callId,
    RING_AGAIN_AT.map((delay) => setTimeout(() => void ringGroupAgain(callId).catch(() => {}), delay)),
  );
}

/** Arrête les renvois (réunion quittée ou terminée). */
export function stopMeetingRinging(callId: string) {
  timers.get(callId)?.forEach(clearTimeout);
  timers.delete(callId);
}
