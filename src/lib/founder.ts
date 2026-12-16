import "server-only";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/data";

/** Messages des refus renvoyés par les fonctions du fondateur dans la base. */
const FOUNDER_ERRORS: Record<string, string> = {
  founder_only: "Action réservée au fondateur de Family Barry.",
  mfa_required: "Validez d’abord votre code de double authentification.",
  founder_protected: "Le compte du fondateur est protégé : cette action est impossible.",
  founder_family: "La famille du fondateur ne peut pas être suspendue.",
  suspend_first: "Suspendez ou bloquez d’abord ce compte avant de le supprimer.",
  email_mismatch: "L’adresse email saisie ne correspond pas à ce compte.",
  reason_required: "Indiquez un motif (3 caractères minimum).",
  last_admin: "Cette famille doit garder au moins un administrateur.",
  not_in_family: "Ce compte ne fait partie d’aucune famille.",
  not_found: "Élément introuvable.",
  bad_until: "La date de fin doit être dans le futur.",
  target_suspended: "Ce compte est suspendu.",
  self_transfer: "Vous êtes déjà le fondateur.",
  expired: "Cette proposition a expiré.",
  not_pending: "Cette proposition n’est plus valable.",
  stale_transfer: "Cette proposition n’est plus valable.",
  bad_value: "Valeur invalide.",
  security_cooldown:
    "Délai de sécurité en cours (72 h après un nouvel appareil, une récupération ou un verrouillage) : cette action sensible est gelée jusqu’à sa fin.",
  last_factor: "Gardez au moins un appareil de double authentification.",
  mfa_not_enabled: "Activez d’abord la double authentification.",
};

export function founderErrorMessage(error: { message?: string } | null | undefined) {
  const code = Object.keys(FOUNDER_ERRORS).find((k) => error?.message?.includes(k));
  return code ? FOUNDER_ERRORS[code] : "L’opération a échoué. Réessayez.";
}

/** Contexte de l'espace fondateur : toute autre personne reçoit « page introuvable ». */
export async function getFounderContext() {
  const viewer = await getViewer();
  if (!viewer.access?.is_founder) notFound();
  return viewer;
}

export const fmtDate = (iso: string | null | undefined, withTime = true) =>
  iso
    ? new Date(iso).toLocaleString("fr-FR", {
        dateStyle: "medium",
        ...(withTime ? { timeStyle: "short" } : {}),
        timeZone: "Africa/Conakry",
      })
    : "—";

export const fmtNumber = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString("fr-FR");

export const fmtBytes = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)} Go` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} Mo` : `${Math.round(n / 1e3)} Ko`;

export const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  active: { label: "Actif", cls: "bg-emerald-50 text-emerald-800" },
  suspended: { label: "Suspendu", cls: "bg-amber-50 text-amber-900" },
  banned: { label: "Bloqué", cls: "bg-red-50 text-red-800" },
};
