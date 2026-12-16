import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { CallButtons } from "@/components/calls/call-buttons";
import { PushToggle } from "@/components/push-toggle";
import { AutoRefresh } from "@/components/auto-refresh";
import { getFamilyContext } from "@/lib/data";
import Link from "next/link";
import { GroupCallLauncher } from "@/components/group-calls/group-call-launcher";
import { formatDateTime, getTimeZone } from "@/lib/time";
import { MEETING_LIMITS } from "@/lib/group-calls";
import { Icon } from "@/components/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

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

type GroupCallRow = {
  id: string;
  kind: "audio" | "video";
  status: string;
  created_by: string | null;
  created_at: string;
  ended_at: string | null;
  group_call_invites: { user_id: string }[];
  group_call_attendance: { user_id: string | null; joined_at: string; left_at: string | null }[];
};

/** Durée d'une réunion terminée (de la création à la fin). */
function meetingDuration(call: GroupCallRow) {
  if (!call.ended_at) return null;
  const min = Math.max(0, Math.round((+new Date(call.ended_at) - +new Date(call.created_at)) / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

function duration(call: CallRow) {
  if (!call.answered_at || !call.ended_at) return null;
  const s = Math.max(0, Math.round((+new Date(call.ended_at) - +new Date(call.answered_at)) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;
}

export default async function CallsPage() {
  const { supabase, members, userId } = await getFamilyContext();
  const tz = await getTimeZone();
  const others = members.filter((m) => m.id !== userId);
  // Appels restés « sonne » (appelant parti sans raccrocher) : passés en manqués avant l'affichage.
  await supabase.rpc("expire_stale_calls");
  const ids = others.map((m) => m.id);
  // Joignable application fermée : notifications web ou application Android inscrite.
  const [{ data: pushRows }, { data: nativeRows }] = await Promise.all([
    supabase.rpc("push_targets", { p_user_ids: ids }),
    supabase.rpc("native_targets", { p_user_ids: ids }),
  ]);
  const reachable = new Set(
    [...((pushRows ?? []) as { user_id: string }[]), ...((nativeRows ?? []) as { user_id: string }[])].map((r) => r.user_id),
  );
  const { data } = await supabase
    .from("calls")
    .select("id, caller_id, callee_id, kind, status, created_at, answered_at, ended_at")
    .order("created_at", { ascending: false })
    .limit(30)
    .returns<CallRow[]>();
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  await supabase.rpc("gc_sweep");
  const { data: groupCalls } = await supabase
    .from("group_calls")
    .select(
      "id, kind, status, created_by, created_at, ended_at, group_call_invites(user_id), group_call_attendance(user_id, joined_at, left_at)",
    )
    .order("created_at", { ascending: false })
    .limit(15)
    .returns<GroupCallRow[]>();
  // Toute la famille voit les réunions en cours et peut les rejoindre.
  const activeGroup = (groupCalls ?? []).filter((c) => c.status === "active");

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={30} />
      <PageHeader
        title="Appels et réunions"
        subtitle="Appels audio et vidéo, réunions familiales jusqu’à plusieurs proches."
        icon="phone"
        tone="mint"
      />

      <PushToggle compact />

      <section>
        <h2 className="section-title mb-2">Appeler une personne</h2>
        {others.length === 0 ? (
          <div className="card">
            <EmptyState icon="users" title="Personne à appeler" compact>
              Invitez d’abord un proche depuis la page Famille pour pouvoir l’appeler.
            </EmptyState>
          </div>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {others.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-stone-50">
                <Avatar id={m.id} name={m.display_name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.display_name}</p>
                  {!reachable.has(m.id) && (
                    <p className="text-xs text-amber-700">
                      Notifications non activées : ne sonnera que si l’application est ouverte
                    </p>
                  )}
                </div>
                <CallButtons peerId={m.id} peerName={m.display_name} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {activeGroup.length > 0 && (
        <section>
          <h2 className="section-title mb-2">Réunions en cours</h2>
          <ul className="space-y-2">
            {activeGroup.map((c) => {
              const present = [...new Set(c.group_call_attendance.filter((a) => !a.left_at).map((a) => a.user_id))].filter(
                (id): id is string => Boolean(id),
              );
              const host = (c.created_by && names.get(c.created_by)) ?? "Un proche";
              return (
                <li key={c.id} className="card flex flex-col gap-3 border-emerald-300/70 bg-emerald-50 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        Réunion {c.kind === "video" ? "vidéo" : "audio"} · organisée par {host}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="flex -space-x-2">
                          {present.slice(0, 6).map((id) => (
                            <Avatar key={id} id={id} name={names.get(id) ?? "?"} size="sm" className="ring-2 ring-white" />
                          ))}
                        </span>
                        <span className="text-xs text-stone-600">
                          {present.length === 0
                            ? "En attente des participants"
                            : `${present.length} personne${present.length > 1 ? "s" : ""} dans la réunion`}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Link href={`/appels/groupe/${c.id}`} className="btn-primary bg-none bg-emerald-600 hover:brightness-110">
                    {present.includes(userId) ? "Revenir dans la réunion" : "Rejoindre"}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="section-title mb-2">Nouvelle réunion familiale</h2>
        {others.length === 0 ? (
          <div className="card">
            <EmptyState icon="video" title="Pas encore de réunion possible" compact>
              Invitez d’abord des proches depuis la page Famille pour organiser une réunion.
            </EmptyState>
          </div>
        ) : (
          <GroupCallLauncher
            members={others.map((m) => ({ id: m.id, display_name: m.display_name }))}
            maxAudio={MEETING_LIMITS.audio}
            maxVideo={MEETING_LIMITS.video}
          />
        )}
      </section>

      {(groupCalls ?? []).some((c) => c.status !== "active") && (
        <section>
          <h2 className="section-title mb-2">Réunions récentes</h2>
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {(groupCalls ?? [])
              .filter((c) => c.status !== "active")
              .map((c) => {
                const people = new Set(c.group_call_attendance.map((a) => a.user_id)).size;
                return (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <KindAvatar id={c.created_by} name={(c.created_by && names.get(c.created_by)) || "?"} kind={c.kind} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        Réunion · {(c.created_by && names.get(c.created_by)) ?? "Ancien membre"}
                      </p>
                      <p className="text-xs text-stone-500">
                        {formatDateTime(c.created_at, tz)} · {people} participant{people > 1 ? "s" : ""}
                        {meetingDuration(c) ? ` · ${meetingDuration(c)}` : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="section-title mb-2">Historique</h2>
        {!data?.length ? (
          <div className="card">
            <EmptyState icon="phone" title="Aucun appel pour l’instant">
              Vos appels passés et reçus s’afficheront ici.
            </EmptyState>
          </div>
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
                  <KindAvatar id={peerId} name={peerName} kind={call.kind} />
                  <div className="min-w-0 flex-1">
                    <p className={`flex items-center gap-1 truncate font-medium ${missed ? "text-red-600" : ""}`}>
                      <Icon
                        name="arrow"
                        className={`h-3.5 w-3.5 shrink-0 ${outgoing ? "-rotate-45 text-brand-500" : missed ? "rotate-135" : "rotate-135 text-emerald-600"}`}
                      />
                      <span className="sr-only">{outgoing ? "Appel sortant :" : "Appel entrant :"}</span>
                      {peerName}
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

/** Photo du membre avec un petit badge du type d'appel (audio ou vidéo). */
function KindAvatar({ id, name, kind }: { id: string | null; name: string; kind: string }) {
  return (
    <span className="relative shrink-0">
      <Avatar id={id ?? "x"} name={name} />
      <span
        aria-hidden
        className="bg-aurora absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ring-2 ring-white"
      >
        <Icon name={kind === "video" ? "video" : "phone"} className="h-3 w-3" strokeWidth={2.2} />
      </span>
    </span>
  );
}
