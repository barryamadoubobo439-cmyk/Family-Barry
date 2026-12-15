import type { Metadata } from "next";
import { Avatar } from "@/components/avatar";
import { CallButtons } from "@/components/calls/call-buttons";
import { PushToggle } from "@/components/push-toggle";
import { AutoRefresh } from "@/components/auto-refresh";
import { getFamilyContext } from "@/lib/data";
import Link from "next/link";
import { GroupCallLauncher } from "@/components/group-calls/group-call-launcher";
import { formatDateTime, getTimeZone } from "@/lib/time";
import { rtkEnabled } from "@/lib/realtimekit";
import { getQuotaStatus, quotaSettings } from "@/lib/rtk-quota";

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

/** Minutes-participants d'un appel de groupe (ce que Cloudflare décompte). */
function participantMinutes(call: GroupCallRow) {
  const now = Date.now();
  const secs = call.group_call_attendance.reduce(
    (sum, a) => sum + Math.max(0, ((a.left_at ? +new Date(a.left_at) : now) - +new Date(a.joined_at)) / 1000),
    0,
  );
  return secs / 60;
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

  const groupEnabled = rtkEnabled();
  const settings = quotaSettings();
  const [{ data: groupCalls }, quota] = await Promise.all([
    supabase
      .from("group_calls")
      .select(
        "id, kind, status, created_by, created_at, ended_at, group_call_invites(user_id), group_call_attendance(user_id, joined_at, left_at)",
      )
      .order("created_at", { ascending: false })
      .limit(15)
      .returns<GroupCallRow[]>(),
    groupEnabled ? getQuotaStatus(supabase).catch(() => null) : Promise.resolve(null),
  ]);
  const activeGroup = (groupCalls ?? []).filter(
    (c) => c.status === "active" && (c.created_by === userId || c.group_call_invites.some((i) => i.user_id === userId)),
  );

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={30} />
      <h1 className="page-title">Appels</h1>

      <PushToggle compact />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">
          Appeler une personne
        </h2>
        {others.length === 0 ? (
          <p className="card text-stone-500">
            Invitez d’abord un proche depuis la page Famille pour pouvoir l’appeler.
          </p>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {others.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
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
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">En cours</h2>
          <ul className="space-y-2">
            {activeGroup.map((c) => {
              const present = new Set(c.group_call_attendance.filter((a) => !a.left_at).map((a) => a.user_id));
              return (
                <li key={c.id} className="card flex items-center gap-3">
                  <KindAvatar id={c.created_by} name={(c.created_by && names.get(c.created_by)) || "?"} kind={c.kind} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {c.kind === "video" ? "Vidéo" : "Audio"} de groupe ·{" "}
                      {(c.created_by && names.get(c.created_by)) ?? "Un proche"}
                    </p>
                    <p className="text-xs text-stone-500">
                      {present.size} personne{present.size > 1 ? "s" : ""} connectée{present.size > 1 ? "s" : ""}
                    </p>
                  </div>
                  <Link href={`/appels/groupe/${c.id}`} className="btn-primary">
                    Rejoindre
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Appel de groupe</h2>
        {!groupEnabled ? (
          <p className="card text-sm text-stone-500">
            Les appels de groupe seront disponibles dès que Cloudflare RealtimeKit sera configuré par
            l’administrateur.
          </p>
        ) : others.length < 2 ? (
          <p className="card text-sm text-stone-500">
            Il faut au moins trois membres dans la famille pour un appel de groupe. Pour appeler une seule
            personne, utilisez les boutons ci-dessus.
          </p>
        ) : (
          <GroupCallLauncher
            members={others.map((m) => ({ id: m.id, display_name: m.display_name }))}
            maxAudio={settings.maxParticipants.audio}
            maxVideo={settings.maxParticipants.video}
            blocked={{
              audio: quota?.pools.audio.level === "blocked",
              video: quota?.pools.video.level === "blocked",
            }}
          />
        )}
      </section>

      {(groupCalls ?? []).some((c) => c.status !== "active") && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">
            Appels de groupe récents
          </h2>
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
                        Groupe · {(c.created_by && names.get(c.created_by)) ?? "Ancien membre"}
                      </p>
                      <p className="text-xs text-stone-500">
                        {formatDateTime(c.created_at, tz)} · {people} participant{people > 1 ? "s" : ""} ·{" "}
                        {Math.ceil(participantMinutes(c))} min-participants
                      </p>
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      )}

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
                  <KindAvatar id={peerId} name={peerName} kind={call.kind} />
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

/** Photo du membre avec un petit badge du type d'appel (audio ou vidéo). */
function KindAvatar({ id, name, kind }: { id: string | null; name: string; kind: string }) {
  return (
    <span className="relative shrink-0">
      <Avatar id={id ?? "x"} name={name} />
      <span
        aria-hidden
        className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[11px] shadow ring-1 ring-stone-200"
      >
        {kind === "video" ? "📹" : "📞"}
      </span>
    </span>
  );
}
