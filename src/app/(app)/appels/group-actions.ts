"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { sendPush } from "@/lib/push";
import { MEETING_LIMITS, groupErrorMessage, sweepGroupCalls, type MeetingKind } from "@/lib/group-calls";

export type StartGroupCallResult = { callId: string } | { error: string };

function ring(
  supabase: Awaited<ReturnType<typeof getFamilyContext>>["supabase"],
  userIds: string[],
  callId: string,
  kind: MeetingKind,
  from: string,
) {
  after(() =>
    sendPush(
      userIds,
      {
        title: kind === "video" ? "📹 Réunion vidéo de la famille" : "📞 Réunion audio de la famille",
        body: `${from} vous invite à rejoindre la réunion`,
        url: `/appels/groupe/${callId}`,
        tag: `group-${callId}`,
        call: true,
      },
      supabase,
    ),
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
