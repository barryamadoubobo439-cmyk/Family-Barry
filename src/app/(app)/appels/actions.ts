"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { pushEnabled, sendPush } from "@/lib/push";

/** Durée de sonnerie (identique côté navigateur). */
const RING_MS = 40_000;

export type StartCallResult =
  | { callId: string; calleeDevices: number; pushConfigured: boolean }
  | { error: string };

/** Crée l'appel (statut « sonne ») et fait sonner le téléphone du destinataire par notification push. */
export async function startCall(calleeId: string, kind: "audio" | "video"): Promise<StartCallResult> {
  if (kind !== "audio" && kind !== "video") return { error: "Type d'appel invalide." };
  const { supabase, familyId, members, userId, profile } = await getFamilyContext();
  if (calleeId === userId || !members.some((m) => m.id === calleeId)) {
    return { error: "Ce membre ne fait pas partie de votre famille." };
  }
  // Appels restés « sonne » (appelant parti sans raccrocher) : passés en manqués.
  await supabase.rpc("expire_stale_calls");
  // Un seul appel sortant à la fois : un double appui ne doit pas laisser un second appel sonner dans le vide.
  await supabase.from("calls").update({ status: "cancelled" }).eq("caller_id", userId).eq("status", "ringing");

  const { data, error } = await supabase
    .from("calls")
    .insert({ family_id: familyId, caller_id: userId, callee_id: calleeId, kind })
    .select("id, decline_token")
    .single();
  if (error || !data) return { error: "Impossible de lancer l'appel." };

  // Envoyée avant de répondre : la sonnerie du destinataire ne doit pas attendre.
  const calleeDevices = await sendPush([calleeId], callPayload(data.id, kind, profile.display_name, RING_MS, data.decline_token), supabase);
  return { callId: data.id, calleeDevices, pushConfigured: pushEnabled() };
}

function callPayload(callId: string, kind: "audio" | "video", callerName: string, ringMs: number, declineToken?: string) {
  return {
    kind,
    callerName,
    declineToken,
    title: kind === "video" ? "📹 Appel vidéo entrant" : "📞 Appel entrant",
    body: `${callerName} vous appelle`,
    url: `/appels?appel=${callId}`,
    tag: `call-${callId}`,
    call: true,
    callId,
    ringMs,
  };
}

/**
 * Fait sonner à nouveau le téléphone du destinataire tant que l'appel n'est pas décroché :
 * une notification ne sonne qu'une fois, on la renvoie donc toutes les quelques secondes.
 */
export async function ringAgain(callId: string): Promise<void> {
  const { supabase, profile, userId } = await getFamilyContext();
  const { data: call } = await supabase
    .from("calls")
    .select("id, status, caller_id, callee_id, kind, created_at")
    .eq("id", String(callId))
    .single();
  if (!call || call.status !== "ringing" || call.caller_id !== userId || !call.callee_id) return;
  const remaining = RING_MS - (Date.now() - new Date(call.created_at).getTime());
  if (remaining < 4000) return;
  await sendPush([call.callee_id], { ...callPayload(call.id, call.kind, profile.display_name, remaining), repeat: true }, supabase);
  // Appel annulé pendant l'envoi : la notification « Appel manqué » doit rester la dernière affichée.
  const { data: now } = await supabase.from("calls").select("status").eq("id", call.id).single();
  if (now && now.status !== "ringing" && now.status !== "active") {
    await sendPush([call.callee_id], missedPayload(call.id, call.kind, profile.display_name), supabase);
  }
}

function missedPayload(callId: string, kind: string, callerName: string) {
  return {
    title: "Appel manqué",
    body: `${callerName} a essayé de vous appeler${kind === "video" ? " (vidéo)" : ""}`,
    url: "/appels",
    tag: `call-${callId}`,
    endedCallId: callId,
  };
}

/** Met fin à l'appel (statut final) et remplace la sonnerie du destinataire par « Appel manqué ». */
export async function finishCall(callId: string, status: "ended" | "missed" | "declined" | "cancelled") {
  const { supabase, profile, userId } = await getFamilyContext();
  const { data: call } = await supabase
    .from("calls")
    .select("id, status, caller_id, callee_id, kind")
    .eq("id", callId)
    .single();
  if (!call || !["ringing", "active"].includes(call.status)) return;

  const { error } = await supabase
    .from("calls")
    .update({ status })
    .eq("id", callId)
    .in("status", ["ringing", "active"]);
  if (error) return;
  // Appel non décroché (pas de réponse, ou l'appelant a raccroché pendant la sonnerie) :
  // la notification d'appel du destinataire devient « Appel manqué ».
  if (call.status === "ringing" && (status === "missed" || status === "cancelled") && call.callee_id && userId === call.caller_id) {
    after(() =>
      sendPush([call.callee_id!], missedPayload(callId, call.kind, profile.display_name), supabase),
    );
  }
  revalidatePath("/appels");
}
