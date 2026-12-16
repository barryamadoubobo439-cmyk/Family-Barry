"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { recoverWithCode } from "@/lib/security-actions";

/** Saisie d'un code de secours sur la page de vérification (tous les appareils perdus). */
export function RecoveryCodeForm() {
  return (
    <ActionForm action={recoverWithCode} keepValues className="space-y-3">
      <div>
        <label htmlFor="recovery-code" className="label">
          Code de secours
        </label>
        <input
          id="recovery-code"
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={14}
          placeholder="ABCDE-FGH23"
          className="input text-center font-mono text-lg tracking-widest uppercase"
        />
      </div>
      <p className="text-xs text-stone-500">
        Le code sera consommé. Tous vos anciens appareils seront retirés et les autres connexions fermées ; vous lierez
        ensuite votre nouvel appareil. Les actions sensibles restent gelées 72 h.
      </p>
      <SubmitButton className="btn-secondary w-full" pendingText="Vérification…">
        Récupérer mon compte
      </SubmitButton>
    </ActionForm>
  );
}
