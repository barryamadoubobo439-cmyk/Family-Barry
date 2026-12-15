import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Réenregistre un abonnement push renouvelé par le navigateur (événement pushsubscriptionchange). */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: String(body?.endpoint ?? ""),
    p_p256dh: String(body?.keys?.p256dh ?? ""),
    p_auth: String(body?.keys?.auth ?? ""),
  });
  if (error) return NextResponse.json({ error: "Abonnement invalide" }, { status: 400 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
