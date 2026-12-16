"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/client";
import { Ringer } from "@/components/calls/ringer";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";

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

  return (
    <div
      role="alertdialog"
      aria-label="Invitation à une réunion familiale"
      className="fb-night fixed inset-x-3 top-3 z-[60] mx-auto max-w-md rounded-2xl bg-stone-900 p-4 text-white shadow-2xl"
    >
      <Ringer mode="incoming" />
      <div className="flex items-center gap-3">
        <Avatar id={visible.fromId ?? "x"} name={visible.from} size="lg" className="animate-pulse ring-2 ring-white/30" />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold">
            <Icon name={visible.kind === "video" ? "video" : "phone"} className="h-4 w-4" />
            {visible.kind === "video" ? "Réunion vidéo familiale" : "Réunion audio familiale"}
          </p>
          <p className="text-sm text-stone-300">{visible.from} vous invite à rejoindre la réunion.</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="rounded-xl bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25"
          onClick={() => setInvite(null)}
        >
          Ignorer
        </button>
        <button
          type="button"
          className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold hover:bg-emerald-700"
          onClick={() => {
            setInvite(null);
            router.push(`/appels/groupe/${visible.callId}?go=1`);
          }}
        >
          Rejoindre
        </button>
      </div>
    </div>
  );
}
