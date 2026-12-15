import { NextResponse } from "next/server";
import { after } from "next/server";
import { getFamilyContext } from "@/lib/data";
import { addParticipant, kickParticipants, rtkEnabled } from "@/lib/realtimekit";
import { canJoin, mustStop, quotaMessage, type Pool } from "@/lib/rtk-quota";
import { endMeeting, enforceQuota, groupErrorMessage, sweepGroupCalls } from "@/lib/group-calls";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DURATION_MIN: Record<Pool, number> = { audio: 180, video: 90 };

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
 * Appels de groupe :
 *  POST /api/group-calls/:id/join       → jeton RealtimeKit pour rejoindre
 *  POST /api/group-calls/:id/heartbeat  → signe de vie (toutes les 20 s) + contrôle du quota
 *  POST /api/group-calls/:id/leave      → départ (aussi envoyé par sendBeacon à la fermeture)
 *  POST /api/group-calls/:id/end        → termine l'appel pour tous (créateur ou administrateur)
 */
export async function POST(request: Request, ctx: RouteContext<"/api/group-calls/[id]/[action]">) {
  const { id, action } = await ctx.params;
  if (!UUID.test(id)) return json({ error: "Appel introuvable." }, 404);
  if (!rtkEnabled()) return json({ error: "Les appels de groupe ne sont pas configurés." }, 503);

  const { supabase, profile, members, userId } = await getFamilyContext();
  const admins = members.filter((m) => m.role === "admin").map((m) => m.id);

  if (action === "join") {
    const { data: call } = await supabase
      .from("group_calls")
      .select("id, kind, status, created_at")
      .eq("id", id)
      .maybeSingle<{ id: string; kind: Pool; status: string; created_at: string }>();
    if (!call) return json({ error: "Appel introuvable." }, 404);
    if (call.status !== "active") return json({ error: "Cet appel est terminé." }, 410);

    await sweepGroupCalls(supabase);
    const quota = await enforceQuota(supabase, admins);
    if (!quota) return json({ error: "Impossible de vérifier le quota d’appels." }, 503);
    if (!canJoin(quota.pools[call.kind])) return json({ error: quotaMessage(call.kind), quota: true }, 403);

    const { data: reserved, error } = await supabase
      .rpc("gc_reserve_attendance", { p_call: id })
      .single<{ attendance_id: string; previous_participants: string[]; meeting_id: string; kind: Pool }>();
    if (error || !reserved) {
      return json({ error: groupErrorMessage(error, "Impossible de rejoindre l’appel.") }, 409);
    }

    try {
      // Une ancienne connexion de la même personne (autre onglet, rechargement) est expulsée :
      // chaque onglet connecté serait facturé séparément.
      await kickParticipants(reserved.meeting_id, reserved.previous_participants);
      const expiresOn = new Date(+new Date(call.created_at) + (MAX_DURATION_MIN[call.kind] + 5) * 60_000);
      const { participantId, token } = await addParticipant(reserved.meeting_id, {
        name: profile.display_name,
        voice: reserved.kind === "audio",
        customId: `${userId}:${reserved.attendance_id}`,
        expiresOn,
      });
      const { error: attachError } = await supabase.rpc("gc_attach_participant", {
        p_attendance: reserved.attendance_id,
        p_participant: participantId,
      });
      if (attachError) throw attachError;
      return json({ token, attendanceId: reserved.attendance_id, kind: reserved.kind });
    } catch (e) {
      console.error("[appels de groupe] jeton :", e instanceof Error ? e.message : e);
      await supabase.rpc("gc_close_attendance", { p_attendance: reserved.attendance_id, p_reason: "error" });
      return json({ error: "Le service d’appels de groupe ne répond pas. Réessayez." }, 502);
    }
  }

  if (action === "heartbeat") {
    const attendanceId = await readAttendance(request);
    if (!attendanceId) return json({ error: "Requête invalide." }, 400);
    const { data: state } = await supabase.rpc("gc_heartbeat", { p_attendance: attendanceId });
    after(() => sweepGroupCalls(supabase));
    if (state !== "active") return json({ status: "ended" });

    const { data: call } = await supabase.from("group_calls").select("kind").eq("id", id).maybeSingle<{ kind: Pool }>();
    const quota = await enforceQuota(supabase, admins);
    const usage = call && quota ? quota.pools[call.kind] : null;
    if (usage && mustStop(usage)) return json({ status: "quota", message: quotaMessage(call!.kind) });
    return json({
      status: "active",
      quota: usage
        ? { level: usage.level, remainingMinutes: Math.floor(usage.remainingBeforeLimit) }
        : null,
    });
  }

  if (action === "leave") {
    const attendanceId = await readAttendance(request);
    if (!attendanceId) return json({ error: "Requête invalide." }, 400);
    const { data } = await supabase.rpc("gc_close_attendance", { p_attendance: attendanceId, p_reason: "left" });
    const row = (data as { meeting_id: string | null; participant_id: string | null }[] | null)?.[0];
    if (row?.meeting_id && row.participant_id) {
      await kickParticipants(row.meeting_id, [row.participant_id]).catch((e) =>
        console.error("[appels de groupe] départ :", e instanceof Error ? e.message : e),
      );
    }
    after(() => sweepGroupCalls(supabase));
    return json({ ok: true });
  }

  if (action === "end") {
    const { data: meetingId } = await supabase.rpc("gc_end_call", { p_call: id, p_reason: "ended_by_host" });
    if (!meetingId) return json({ error: "Seul l’initiateur ou un administrateur peut terminer l’appel." }, 403);
    await endMeeting(meetingId as string);
    return json({ ok: true });
  }

  return json({ error: "Action inconnue." }, 404);
}
