import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { CallButtons } from "@/components/calls/call-buttons";
import { PushToggle } from "@/components/push-toggle";
import { AutoRefresh } from "@/components/auto-refresh";
import { getFamilyContext } from "@/lib/data";
import { formatDateTime, getTimeZone } from "@/lib/time";

export const metadata: Metadata = { title: "Appels" };

type CallRow = {
  id: string;
  caller_id: string | null;
  callee_id: string | null;
  kind: "audio" | "video";
  status: string;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
};

function duration(call: CallRow) {
  if (!call.answered_at || !call.ended_at) return null;
  const s = Math.max(0, Math.round((+new Date(call.ended_at) - +new Date(call.answered_at)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;
}

export default async function CallsPage() {
  const { supabase, members, userId } = await getFamilyContext();
  const tz = await getTimeZone();
  const others = members.filter((m) => m.id !== userId);
  const { data } = await supabase
    .from("calls")
    .select("id, caller_id, callee_id, kind, status, created_at, answered_at, ended_at")
    .order("created_at", { ascending: false })
    .limit(30)
    .returns<CallRow[]>();
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={30} />
      <h1 className="page-title">Appels</h1>

      <PushToggle compact />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Appeler</h2>
        {others.length === 0 ? (
          <p className="card text-stone-500">
            Invitez d’abord un proche depuis la page Famille pour pouvoir l’appeler.
          </p>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {others.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar id={m.id} name={m.display_name} />
                <span className="min-w-0 flex-1 truncate font-medium">{m.display_name}</span>
                <CallButtons peerId={m.id} peerName={m.display_name} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Historique</h2>
        {!data?.length ? (
          <p className="card text-center text-stone-500">Aucun appel pour l’instant.</p>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {data.map((call) => {
              const outgoing = call.caller_id === userId;
              const peerId = outgoing ? call.callee_id : call.caller_id;
              const peerName = (peerId && names.get(peerId)) ?? "Ancien membre";
              const missed = !outgoing && ["missed", "cancelled"].includes(call.status);
              let label = duration(call) ?? (outgoing ? "Appel sortant" : "Appel entrant");
              if (call.status === "declined") label = outgoing ? "Refusé ou occupé" : "Refusé par vous";
              if (call.status === "missed") label = outgoing ? "Sans réponse" : "Appel manqué";
              if (call.status === "cancelled") label = outgoing ? "Annulé" : "Appel manqué";
              return (
                <li key={call.id} className="flex items-center gap-3 px-4 py-3">
                  <span aria-hidden className="text-lg">
                    {call.kind === "video" ? "📹" : "📞"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-medium ${missed ? "text-red-600" : ""}`}>
                      {outgoing ? "↗" : "↙"} {peerName}
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatDateTime(call.created_at, tz)} · {label}
                    </p>
                  </div>
                  {peerId && names.has(peerId) && <CallButtons peerId={peerId} peerName={peerName} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
