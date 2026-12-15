"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Bouton d'envoi qui demande une confirmation avant d'exécuter l'action. */
export function ConfirmButton({
  children,
  message,
  className,
  label,
}: {
  children: ReactNode;
  message: string;
  className?: string;
  /** Libellé accessible quand le bouton ne contient qu'une icône. */
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      aria-label={label}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {pending ? "Patientez…" : children}
    </button>
  );
}
