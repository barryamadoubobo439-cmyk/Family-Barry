"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/action-state";

export function SubmitButton({
  children,
  pendingText = "Patientez…",
  className = "btn-primary",
}: {
  children: ReactNode;
  pendingText?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

/** Formulaire relié à une Server Action, avec affichage des erreurs et succès. */
export function ActionForm({
  action,
  children,
  className,
  keepValues = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
  /** Ne pas vider les champs après l'envoi (utile si l'action peut échouer). */
  keepValues?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className={className}
      // React vide le formulaire après chaque action ; keepValues l'en empêche.
      onReset={keepValues ? (e) => e.preventDefault() : undefined}
    >
      {children}
      {state?.error && (
        <p role="alert" className="col-span-full mt-2 basis-full text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="col-span-full mt-2 basis-full text-sm text-emerald-700">
          {state.ok}
        </p>
      )}
    </form>
  );
}
