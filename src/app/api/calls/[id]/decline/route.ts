import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Refuser un appel depuis la notification (bouton « Refuser »), sans ouvrir l'application.
 * Appelé par le service worker avec les cookies de session de l'appareil.
 */
export async function POST(_request: Request, ctx: RouteContext<"/api/calls/[id]/decline">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Appel invalide" }, { status: 400 });
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Non connecté" }, { status: 401 });

  const { data, error } = await supabase
    .from("calls")
    .update({ status: "declined" })
    .eq("id", id)
    .eq("callee_id", userId)
    .eq("status", "ringing")
    .select("id");
  if (error) return NextResponse.json({ error: "Impossible de refuser l'appel" }, { status: 500 });
  return NextResponse.json(
    { ok: true, declined: (data ?? []).length > 0 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
