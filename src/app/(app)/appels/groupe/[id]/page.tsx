import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFamilyContext } from "@/lib/data";
import { sweepGroupCalls } from "@/lib/group-calls";
import { GroupCallRoom } from "@/components/group-calls/group-call-room";

export const metadata: Metadata = { title: "Réunion familiale" };

export default async function GroupCallPage(props: PageProps<"/appels/groupe/[id]">) {
  const { id } = await props.params;
  const search = await props.searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, members, userId, profile } = await getFamilyContext();
  // Ferme les présences abandonnées (téléphone éteint, réseau coupé) avant l'affichage.
  await sweepGroupCalls(supabase);
  const { data: call } = await supabase
    .from("group_calls")
    .select("id, kind, status, created_by, created_at, group_call_attendance(user_id, left_at)")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      kind: "audio" | "video";
      status: string;
      created_by: string | null;
      created_at: string;
      group_call_attendance: { user_id: string | null; left_at: string | null }[];
    }>();
  if (!call) notFound();

  if (call.status !== "active") {
    return (
      <div className="card space-y-4 text-center">
        <p className="text-4xl" aria-hidden>
          📴
        </p>
        <p className="font-medium">Cette réunion est terminée.</p>
        <Link href="/appels" className="btn-primary inline-flex">
          Retour aux appels
        </Link>
      </div>
    );
  }

  const present = [
    ...new Set(
      call.group_call_attendance
        .filter((a) => !a.left_at && a.user_id && a.user_id !== userId)
        .map((a) => a.user_id!),
    ),
  ];

  return (
    <GroupCallRoom
      key={call.id}
      callId={call.id}
      kind={call.kind}
      canEnd={call.created_by === userId || profile.role === "admin"}
      hostId={call.created_by}
      startedAt={Date.parse(call.created_at)}
      userId={userId}
      members={members.map((m) => ({ id: m.id, name: m.display_name }))}
      presentIds={present}
      autoJoin={search.go === "1"}
    />
  );
}
