import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** État de sécurité du compte connecté (public.security_status). */
export type SecurityStatus = {
  factors: number;
  codes_left: number;
  codes_generated_at: string | null;
  cooldown_started_at: string | null;
  cooldown_until: string | null;
  cooldown_reason: "new_device" | "recovery" | "lockdown" | "emergency_reset" | null;
  locked_until: string | null;
  strong_session: boolean;
  events: { at: string; kind: string; details: Record<string, unknown> }[];
};

export async function getSecurityStatus(supabase: SupabaseClient) {
  const { data } = await supabase.rpc("security_status");
  return (data as SecurityStatus | null) ?? null;
}

export const EVENT_LABEL: Record<string, string> = {
  factor_added: "Appareil ajouté",
  factor_removed: "Appareil retiré",
  recovery_codes_generated: "Codes de secours créés",
  recovery_code_used: "Compte récupéré avec un code de secours",
  recovery_locked: "Récupération bloquée après 5 codes erronés",
  lockdown: "Compte verrouillé (« Ce n’était pas moi »)",
  emergency_reset: "Réinitialisation d’urgence (console Supabase)",
};

export const COOLDOWN_REASON: Record<string, string> = {
  new_device: "un nouvel appareil a été ajouté",
  recovery: "le compte a été récupéré avec un code de secours",
  lockdown: "le compte a été verrouillé",
  emergency_reset: "la double authentification a été réinitialisée",
};

const SECURITY_ERRORS: Record<string, string> = {
  security_cooldown:
    "Délai de sécurité en cours : cette action est gelée jusqu’à sa fin (protection contre une prise de contrôle).",
  mfa_required: "Validez d’abord votre code de double authentification.",
  mfa_not_enabled: "Activez d’abord la double authentification.",
  not_authenticated: "Reconnectez-vous.",
};

export function securityErrorMessage(error: { message?: string } | null | undefined) {
  const code = Object.keys(SECURITY_ERRORS).find((k) => error?.message?.includes(k));
  return code ? SECURITY_ERRORS[code] : "L’opération a échoué. Réessayez.";
}
