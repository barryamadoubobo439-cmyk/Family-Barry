"use client";

import { useEffect } from "react";
import { getBrowserClient } from "@/lib/supabase/client";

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
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-5xl">😕</p>
      <h1 className="page-title">Oups, un problème est survenu</h1>
      <p className="text-stone-600">Vérifiez votre connexion internet puis réessayez.</p>
      <button onClick={reset} className="btn-primary">
        Réessayer
      </button>
    </main>
  );
}
