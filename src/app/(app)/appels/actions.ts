"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getFamilyContext } from "@/lib/data";
import { sendPush } from "@/lib/push";

export type StartCallResult = { callId: string } | { error: string };

/** Crée l'appel (statut « sonne ») et prévient le destinataire par notification. */
export async function startCall(calleeId: string, kind: "audio" | "video"): Promise<StartCallResult> {
  if (kind !== "audio" && kind !== "video") return { error: "Type d'appel invalide." };
  const { supabase, familyId, members, userId, profile } = await getFamilyContext();
  if (calleeId === userId || !members.some((m) => m.id === calleeId)) {
    return { error: "Ce membre ne fait pas partie de votre famille." };
  }

  const { data, error } = await supabase
    .from("calls")
    .insert({ family_id: familyId, caller_id: userId, callee_id: calleeId, kind })
    .select("id")
    .single();
  if (error || !data) return { error: "Impossible de lancer l'appel." };

  after(() =>
    sendPush([calleeId], {
      title: kind === "video" ? "📹 Appel vidéo" : "📞 Appel audio",
      body: `${profile.display_name} vous appelle`,
      url: `/appels?appel=${data.id}`,
      tag: `call-${data.id}`,
      call: true,
    }),
  );
  return { callId: data.id };
}

/** Met fin à l'appel (statut final) et notifie un appel manqué si besoin. */
export async function finishCall(callId: string, status: "ended" | "missed" | "declined" | "cancelled") {
  const { supabase, profile } = await getFamilyContext();
  const { data: call } = await supabase
    .from("calls")
    .select("id, status, caller_id, callee_id, kind")
    .eq("id", callId)
    .single();
  if (!call || !["ringing", "active"].includes(call.status)) return;

  await supabase.from("calls").update({ status, ended_at: new Date().toISOString() }).eq("id", callId);
  if (status === "missed" && call.callee_id) {
    after(() =>
      sendPush([call.callee_id!], {
        title: "Appel manqué",
        body: `${profile.display_name} a essayé de vous appeler`,
        url: "/appels",
        tag: `call-${callId}`,
      }),
    );
  }
  revalidatePath("/appels");
}
