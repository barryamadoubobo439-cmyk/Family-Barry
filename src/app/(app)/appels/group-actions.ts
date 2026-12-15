"use server";

import { after } from "next/server";
import { getFamilyContext } from "@/lib/data";
import { sendPush } from "@/lib/push";
import { createMeeting, rtkEnabled } from "@/lib/realtimekit";
import { canJoin, quotaMessage, quotaSettings, type Pool } from "@/lib/rtk-quota";
import { enforceQuota, groupErrorMessage, sweepGroupCalls } from "@/lib/group-calls";

export type StartGroupCallResult = { callId: string } | { error: string };

/** Crée un appel de groupe (réunion RealtimeKit) et prévient les invités. */
export async function startGroupCall(kind: Pool, inviteeIds: string[]): Promise<StartGroupCallResult> {
  if (kind !== "audio" && kind !== "video") return { error: "Type d’appel invalide." };
  if (!rtkEnabled()) return { error: "Les appels de groupe ne sont pas encore configurés (Cloudflare RealtimeKit)." };

  const { supabase, members, userId, profile } = await getFamilyContext();
  const invitees = [...new Set(inviteeIds)].filter((id) => id !== userId && members.some((m) => m.id === id));
  if (invitees.length === 0) return { error: "Choisissez au moins une personne à appeler." };

  const max = quotaSettings().maxParticipants[kind];
  if (invitees.length + 1 > max) {
    return {
      error:
        kind === "video"
          ? `Un appel vidéo de groupe accueille ${max} personnes au maximum (vous compris).`
          : `Un appel audio de groupe accueille ${max} personnes au maximum.`,
    };
  }

  await sweepGroupCalls(supabase);
  const admins = members.filter((m) => m.role === "admin").map((m) => m.id);
  const quota = await enforceQuota(supabase, admins);
  if (!quota) return { error: "Impossible de vérifier le quota d’appels. Réessayez dans un instant." };
  if (!canJoin(quota.pools[kind])) return { error: quotaMessage(kind) };

  const { data: callId, error } = await supabase.rpc("gc_create", {
    p_kind: kind,
    p_max: max,
    p_invitees: invitees,
  });
  if (error || !callId) return { error: groupErrorMessage(error, "Impossible de lancer l’appel de groupe.") };

  try {
    const meetingId = await createMeeting(`Family Barry – appel ${kind === "video" ? "vidéo" : "audio"} de groupe`);
    const { error: linkError } = await supabase.rpc("gc_set_meeting", { p_call: callId, p_meeting: meetingId });
    if (linkError) throw linkError;
  } catch (e) {
    console.error("[appels de groupe] création de la réunion :", e instanceof Error ? e.message : e);
    await supabase.rpc("gc_end_call", { p_call: callId, p_reason: "setup_failed" });
    return { error: "Le service d’appels de groupe ne répond pas. Réessayez dans un instant." };
  }

  after(() =>
    sendPush(invitees, {
      title: kind === "video" ? "📹 Appel vidéo de groupe" : "📞 Appel audio de groupe",
      body: `${profile.display_name} vous invite à un appel de groupe`,
      url: `/appels/groupe/${callId}`,
      tag: `group-${callId}`,
      call: true,
    }, supabase),
  );
  return { callId: callId as string };
}
