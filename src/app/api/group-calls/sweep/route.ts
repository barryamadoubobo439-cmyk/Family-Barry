import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { sweepGroupCalls } from "@/lib/group-calls";

/**
 * Ménage planifié des appels de groupe (connexions mortes, appels vides ou trop longs).
 * À appeler chaque minute par une tâche planifiée (Supabase Cron, voir la documentation),
 * avec l'en-tête « Authorization: Bearer <CRON_SECRET> ».
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SECRET_KEY manquante" }, { status: 503 });
  await sweepGroupCalls(admin);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
