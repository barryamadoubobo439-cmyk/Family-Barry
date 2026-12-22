"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { sendPush } from "@/lib/push";
import { MEETING_LIMITS, groupErrorMessage, sweepGroupCalls, type MeetingKind } from "@/lib/group-calls";

export type StartGroupCallResult = { callId: string } | { error: string };

/** Durée pendant laquelle une invitation sonne (identique à l'écran d'invitation dans l'application). */
const MEETING_RING_MS = 45_000;

function meetingPayload(callId: string, kind: MeetingKind, from: string, ringMs: number, repeat = false) {
  return {
    title: kind === "video" ? "📹 Réunion vidéo de la famille" : "📞 Réunion audio de la famille",
    body: `${from} vous invite à rejoindre la réunion`,
    url: `/appels/groupe/${callId}`,
    tag: `group-${callId}`,
    call: true,
    meetingId: callId,
    kind,
    callerName: from,
    ringMs,
    repeat,
  };
}

function ring(
  supabase: Awaited<ReturnType<typeof getFamilyContext>>["supabase"],
  userIds: string[],
  callId: string,
  kind: MeetingKind,
  from: string,
) {
  after(() => sendPush(userIds, meetingPayload(callId, kind, from, MEETING_RING_MS), supabase));
}

/**
 * Fait sonner à nouveau les invités qui n'ont pas encore rejoint la réunion.
 * Une notification ne sonne qu'une fois : comme pour les appels à deux, on la renvoie toutes les
 * quelques secondes pendant la durée de sonnerie. Seules les invitations envoyées par la personne
 * connectée sont concernées.
 */
export async function ringGroupAgain(callId: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(String(callId))) return;
  const { supabase, userId, profile } = await getFamilyContext();
  const { data: call } = await supabase
    .from("group_calls")
    .select("id, kind, status")
    .eq("id", callId)
    .maybeSingle<{ id: string; kind: MeetingKind; status: string }>();
  if (!call || call.status !== "active") return;

  const since = new Date(Date.now() - MEETING_RING_MS).toISOString();
  const [{ data: invites }, { data: present }] = await Promise.all([
    supabase
      .from("group_call_invites")
      .select("user_id, created_at")
      .eq("call_id", callId)
      .eq("invited_by", userId)
      .gt("created_at", since),
    supabase.from("group_call_attendance").select("user_id").eq("call_id", callId),
  ]);
  const joined = new Set((present ?? []).map((a) => a.user_id as string | null));
  const waiting = ((invites ?? []) as { user_id: string; created_at: string }[]).filter(
    (i) => i.user_id !== userId && !joined.has(i.user_id),
  );
  if (waiting.length === 0) return;
  // Même durée restante pour tous : on prend l'invitation la plus récente.
  const newest = Math.max(...waiting.map((i) => +new Date(i.created_at)));
  const remaining = MEETING_RING_MS - (Date.now() - newest);
  if (remaining < 4000) return;
  await sendPush(
    waiting.map((i) => i.user_id),
    meetingPayload(call.id, call.kind, profile.display_name, remaining, true),
    supabase,
  );
}

/** Crée une réunion familiale et fait sonner les téléphones des invités. */
export async function startGroupCall(kind: MeetingKind, inviteeIds: string[]): Promise<StartGroupCallResult> {
  if (kind !== "audio" && kind !== "video") return { error: "Type de réunion invalide." };

  const { supabase, members, userId, profile } = await getFamilyContext();
  const invitees = [...new Set(inviteeIds)].filter((id) => id !== userId && members.some((m) => m.id === id));
  if (invitees.length === 0) return { error: "Choisissez au moins une personne à inviter." };

  const max = MEETING_LIMITS[kind];
  if (invitees.length + 1 > max) {
    return {
      error:
        kind === "video"
          ? `Une réunion vidéo accueille ${max} personnes au maximum (vous compris).`
          : `Une réunion audio accueille ${max} personnes au maximum.`,
    };
  }

  await sweepGroupCalls(supabase);
  const { data: callId, error } = await supabase.rpc("gc_create", { p_kind: kind, p_max: max, p_invitees: invitees });
  if (error || !callId) return { error: groupErrorMessage(error, "Impossible de lancer la réunion.") };

  ring(supabase, invitees, callId as string, kind, profile.display_name);
  revalidatePath("/appels");
  return { callId: callId as string };
}

/** Invite d'autres membres pendant la réunion (réservé aux personnes connectées). */
export async function inviteToGroupCall(callId: string, userIds: string[]): Promise<{ ok?: number; error?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(callId)) return { error: "Réunion introuvable." };
  const { supabase, profile } = await getFamilyContext();
  const { data, error } = await supabase.rpc("gc_invite", { p_call: callId, p_users: [...new Set(userIds)] });
  if (error) return { error: groupErrorMessage(error, "Impossible d’inviter pour le moment.") };
  const invited = (data ?? []) as string[];
  if (invited.length) {
    const { data: call } = await supabase.from("group_calls").select("kind").eq("id", callId).single<{ kind: MeetingKind }>();
    ring(supabase, invited, callId, call?.kind ?? "video", profile.display_name);
  }
  return { ok: invited.length };
}
