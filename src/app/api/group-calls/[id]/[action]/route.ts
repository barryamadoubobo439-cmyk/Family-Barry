import { NextResponse } from "next/server";
import { after } from "next/server";
import { getFamilyContext } from "@/lib/data";
import { groupErrorMessage, sweepGroupCalls } from "@/lib/group-calls";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readAttendance(request: Request) {
  try {
    const body = (await request.json()) as { attendanceId?: unknown };
    return typeof body.attendanceId === "string" && UUID.test(body.attendanceId) ? body.attendanceId : null;
  } catch {
    return null;
  }
}

/**
 * Réunions familiales :
 *  POST /api/group-calls/:id/join       → réserve une place (une connexion par personne)
 *  POST /api/group-calls/:id/heartbeat  → signe de vie (toutes les 20 s)
 *  POST /api/group-calls/:id/leave      → départ (aussi envoyé par sendBeacon à la fermeture)
 *  POST /api/group-calls/:id/end        → termine la réunion pour tous (créateur ou administrateur)
 */
export async function POST(request: Request, ctx: RouteContext<"/api/group-calls/[id]/[action]">) {
  const { id, action } = await ctx.params;
  if (!UUID.test(id)) return json({ error: "Réunion introuvable." }, 404);
  const { supabase } = await getFamilyContext();

  if (action === "join") {
    await sweepGroupCalls(supabase);
    const { data: reserved, error } = await supabase
      .rpc("gc_reserve_attendance", { p_call: id })
      .single<{ attendance_id: string; kind: "audio" | "video" }>();
    if (error || !reserved) {
      const status = error?.message?.includes("call_ended") ? 410 : error?.message?.includes("not_found") ? 404 : 409;
      return json({ error: groupErrorMessage(error, "Impossible de rejoindre la réunion.") }, status);
    }
    return json({ attendanceId: reserved.attendance_id, kind: reserved.kind });
  }

  if (action === "heartbeat") {
    const attendanceId = await readAttendance(request);
    if (!attendanceId) return json({ error: "Requête invalide." }, 400);
    const { data: state } = await supabase.rpc("gc_heartbeat", { p_attendance: attendanceId });
    after(() => sweepGroupCalls(supabase));
    if (state === "active") return json({ status: "active" });
    // Présence fermée alors que la réunion continue (téléphone en veille plus de 75 s) :
    // on réinscrit la personne au lieu de l'exclure.
    // (Pas si la personne est revenue depuis un autre appareil : left_reason « rejoined ».)
    const [{ data: call }, { data: previous }] = await Promise.all([
      supabase.from("group_calls").select("status").eq("id", id).maybeSingle<{ status: string }>(),
      supabase
        .from("group_call_attendance")
        .select("left_reason")
        .eq("id", attendanceId)
        .maybeSingle<{ left_reason: string | null }>(),
    ]);
    if (call?.status === "active" && previous?.left_reason === "stale") {
      const { data: reserved } = await supabase
        .rpc("gc_reserve_attendance", { p_call: id })
        .maybeSingle<{ attendance_id: string }>();
      if (reserved?.attendance_id) return json({ status: "active", attendanceId: reserved.attendance_id });
    }
    return json({ status: "ended" });
  }

  if (action === "leave") {
    const attendanceId = await readAttendance(request);
    if (!attendanceId) return json({ error: "Requête invalide." }, 400);
    await supabase.rpc("gc_close_attendance", { p_attendance: attendanceId, p_reason: "left" });
    after(() => sweepGroupCalls(supabase));
    return json({ ok: true });
  }

  if (action === "end") {
    const { error } = await supabase.rpc("gc_end_call", { p_call: id, p_reason: "ended_by_host" });
    // gc_end_call ne termine la réunion que pour l'organisateur ou un administrateur : on vérifie l'état.
    const { data: call } = await supabase.from("group_calls").select("status").eq("id", id).maybeSingle<{ status: string }>();
    if (error || call?.status !== "ended") {
      return json({ error: "Seul l’organisateur ou un administrateur peut terminer la réunion pour tous." }, 403);
    }
    return json({ ok: true });
  }

  return json({ error: "Action inconnue." }, 404);
}
