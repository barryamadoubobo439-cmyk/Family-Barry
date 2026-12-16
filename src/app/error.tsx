"use client";

import { useEffect } from "react";
import { getBrowserClient } from "@/lib/supabase/client";
import { StatusScreen } from "@/components/ui/status-screen";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Erreur transmise au journal technique du fondateur (volume plafonné par la base).
  useEffect(() => {
    void getBrowserClient()
      .rpc("report_incident", {
        p_source: "client",
        p_message: String(error?.message || "Erreur inconnue").slice(0, 1000),
        p_path: window.location.pathname,
        p_digest: error?.digest ?? null,
        p_details: { ua: navigator.userAgent.slice(0, 200) },
      })
      .then(
        () => undefined,
        () => undefined,
      );
  }, [error]);

  return (
    <StatusScreen
      code="Oups"
      title="Un problème est survenu"
      actions={
        <button onClick={reset} className="btn-primary">
          Réessayer
        </button>
      }
    >
      Vérifiez votre connexion internet puis réessayez. L’incident a été signalé automatiquement.
    </StatusScreen>
  );
}
