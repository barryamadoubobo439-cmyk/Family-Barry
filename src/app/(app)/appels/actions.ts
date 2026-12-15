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

  const { data, error } = await supabase
    .from("calls")
    .insert({ family_id: familyId, caller_id: userId, callee_id: calleeId, kind })
    .select("id")
    .single();
  if (error || !data) return { error: "Impossible de lancer l'appel." };

  // Envoyée avant de répondre : la sonnerie du destinataire ne doit pas attendre.
  const calleeDevices = await sendPush(
    [calleeId],
    {
      title: kind === "video" ? "📹 Appel vidéo entrant" : "📞 Appel entrant",
      body: `${profile.display_name} vous appelle`,
      url: `/appels?appel=${data.id}`,
      tag: `call-${data.id}`,
      call: true,
      callId: data.id,
      ringMs: RING_MS,
    },
    supabase,
  );
  return { callId: data.id, calleeDevices, pushConfigured: pushEnabled() };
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
      sendPush(
        [call.callee_id!],
        {
          title: "Appel manqué",
          body: `${profile.display_name} a essayé de vous appeler${call.kind === "video" ? " (vidéo)" : ""}`,
          url: "/appels",
          tag: `call-${callId}`,
        },
        supabase,
      ),
    );
  }
  revalidatePath("/appels");
}
