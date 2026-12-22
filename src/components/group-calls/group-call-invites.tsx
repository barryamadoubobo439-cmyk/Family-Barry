"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/client";
import { Ringer } from "@/components/calls/ringer";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { HangUp } from "./meeting-icons";

type Invite = { callId: string; kind: "audio" | "video"; from: string; fromId: string | null };

/** Délai pendant lequel une invitation sonne. */
const RING_MS = 45_000;

/**
 * Sonnerie des invitations aux appels de groupe, sur toutes les pages.
 * L'invité peut rejoindre ou ignorer ; l'appel reste ouvert tant que d'autres y sont.
 */
export function GroupCallInvites({ userId, names }: { userId: string; names: Record<string, string> }) {
  const router = useRouter();
  const pathname = usePathname();
  const [invite, setInvite] = useState<Invite | null>(null);

  useEffect(() => {
    const supabase = getBrowserClient();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    /** Fait sonner une invitation récente (à la création ou pendant une réunion en cours). */
    const show = async (callId: string, invitedAt: string, invitedBy: string | null) => {
      if (Date.now() - +new Date(invitedAt) > RING_MS) return;
      if (invitedBy === userId) return;
      const { data: call } = await supabase
        .from("group_calls")
        .select("id, kind, status, created_by")
        .eq("id", callId)
        .maybeSingle<{ id: string; kind: "audio" | "video"; status: string; created_by: string | null }>();
      if (cancelled || !call || call.status !== "active") return;
      const fromId = invitedBy ?? call.created_by;
      if (fromId === userId) return;
      setInvite({ callId, kind: call.kind, from: (fromId && names[fromId]) || "Un proche", fromId });
      clearTimeout(timer);
      timer = setTimeout(() => setInvite((i) => (i?.callId === callId ? null : i)), RING_MS);
    };

    const channel = supabase
      .channel(`group-invites:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "group_call_invites", filter: `user_id=eq.${userId}` },
        ({ new: row }) => {
          const r = row as { call_id: string; created_at: string; invited_by: string | null };
          void show(r.call_id, r.created_at, r.invited_by ?? null);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "group_calls" },
        ({ new: row }) => {
          const r = row as { id: string; status: string };
          if (r.status !== "active") setInvite((i) => (i?.callId === r.id ? null : i));
        },
      );

    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel.subscribe();
      // Invitation reçue juste avant l'ouverture de l'application.
      const { data } = await supabase
        .from("group_call_invites")
        .select("call_id, created_at, invited_by")
        .eq("user_id", userId)
        .gt("created_at", new Date(Date.now() - RING_MS).toISOString())
        .order("created_at", { ascending: false })
        .limit(1);
      const last = data?.[0] as { call_id: string; created_at: string; invited_by: string | null } | undefined;
      if (last) void show(last.call_id, last.created_at, last.invited_by);
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, names]);

  // Déjà dans l'appel : pas de sonnerie.
  const visible = invite && pathname !== `/appels/groupe/${invite.callId}` ? invite : null;
  if (!visible) return null;

  const video = visible.kind === "video";
  return (
    <div
      role="alertdialog"
      aria-label="Invitation à une réunion familiale"
      className="fb-night fixed inset-0 z-[60] flex flex-col bg-stone-900 text-white"
    >
      <Ringer mode="incoming" />
      <div className="flex flex-1 flex-col items-center justify-center px-6 pt-[max(4rem,env(safe-area-inset-top))] text-center">
        <p className="flex items-center gap-2 text-sm font-medium text-white/70">
          <Icon name={video ? "video" : "phone"} className="h-4 w-4" />
          {video ? "Réunion vidéo · Family Barry" : "Réunion audio · Family Barry"}
        </p>
        <div className="mt-6 animate-pulse">
          <Avatar id={visible.fromId ?? "x"} name={visible.from} size="2xl" className="shadow-2xl ring-4 ring-white/20" />
        </div>
        <h2 className="mt-4 text-2xl font-semibold">{visible.from}</h2>
        <p className="mt-1 text-white/80">vous invite à rejoindre la réunion…</p>
      </div>
      <div className="flex justify-around px-6 pt-6 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            aria-label="Ignorer"
            className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700"
            onClick={() => setInvite(null)}
          >
            <HangUp className="h-7 w-7" />
          </button>
          <span className="text-xs text-white/80">Ignorer</span>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            aria-label="Rejoindre"
            className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white hover:bg-emerald-600"
            onClick={() => {
              setInvite(null);
              router.push(`/appels/groupe/${visible.callId}?go=1`);
            }}
          >
            <Icon name={video ? "video" : "phone"} className="h-7 w-7" />
          </button>
          <span className="text-xs text-white/80">Rejoindre</span>
        </div>
      </div>
    </div>
  );
}
