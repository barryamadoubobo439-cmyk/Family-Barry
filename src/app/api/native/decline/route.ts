import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Refuser un appel depuis l'écran d'appel de l'application Android, sans ouvrir l'application.
 * Pas de session : le jeton de refus, propre à l'appel, n'est envoyé qu'au téléphone du destinataire.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { callId?: string; token?: string } | null;
  const callId = String(body?.callId ?? "");
  const token = String(body?.token ?? "");
  if (!UUID.test(callId) || !UUID.test(token)) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decline_call_with_token", { p_call: callId, p_token: token });
  if (error) return NextResponse.json({ error: "Impossible de refuser l'appel" }, { status: 500 });
  return NextResponse.json({ ok: true, declined: Boolean(data) }, { headers: { "Cache-Control": "no-store" } });
}
