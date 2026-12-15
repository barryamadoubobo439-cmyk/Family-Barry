"use client";

import { useRef } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import type { ActionState } from "@/lib/action-state";

/** Formulaire d'événement : l'heure saisie (heure locale) est envoyée en UTC. */
export function EventForm({ action }: { action: (state: ActionState, formData: FormData) => Promise<ActionState> }) {
  const isoRef = useRef<HTMLInputElement>(null);
  return (
    <ActionForm action={action} className="card grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor="title" className="label">
          Événement
        </label>
        <input id="title" name="title" required maxLength={200} placeholder="Ex. Anniversaire de Mariama" className="input" />
      </div>
      <div>
        <label htmlFor="starts_local" className="label">
          Date et heure
        </label>
        <input
          id="starts_local"
          name="starts_local"
          type="datetime-local"
          required
          className="input"
          onChange={(e) => {
            const date = new Date(e.currentTarget.value);
            if (isoRef.current) isoRef.current.value = isNaN(date.getTime()) ? "" : date.toISOString();
          }}
        />
        <input ref={isoRef} type="hidden" name="starts_at" />
      </div>
      <div>
        <label htmlFor="location" className="label">
          Lieu <span className="font-normal text-stone-400">(facultatif)</span>
        </label>
        <input id="location" name="location" maxLength={200} className="input" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="description" className="label">
          Détails <span className="font-normal text-stone-400">(facultatif)</span>
        </label>
        <textarea id="description" name="description" maxLength={2000} rows={2} className="input" />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton pendingText="Ajout…">Ajouter à l’agenda</SubmitButton>
      </div>
    </ActionForm>
  );
}
