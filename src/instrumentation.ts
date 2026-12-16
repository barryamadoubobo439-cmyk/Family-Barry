import type { Instrumentation } from "next";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

/** Erreurs du serveur : inscrites dans le journal technique du fondateur (volume plafonné par la base). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return;
  const message = err instanceof Error ? err.message : String(err);
  const digest = typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : null;
  // Redirections et pages introuvables ne sont pas des erreurs.
  if (digest?.startsWith("NEXT_") || message.startsWith("NEXT_")) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/report_incident`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_source: "server",
        p_message: message.slice(0, 1000),
        p_path: request.path.split("?")[0].slice(0, 300),
        p_digest: digest,
        p_details: { method: request.method, route: context.routePath, type: context.routeType },
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Le journal ne doit jamais aggraver la panne.
  }
};
