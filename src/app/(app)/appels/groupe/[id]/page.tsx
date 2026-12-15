import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFamilyContext } from "@/lib/data";
import { GroupCallRoom } from "@/components/group-calls/group-call-room";

export const metadata: Metadata = { title: "Appel de groupe" };

export default async function GroupCallPage(props: PageProps<"/appels/groupe/[id]">) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, members, userId, profile } = await getFamilyContext();
  const { data: call } = await supabase
    .from("group_calls")
    .select("id, kind, status, created_by")
    .eq("id", id)
    .maybeSingle<{ id: string; kind: "audio" | "video"; status: string; created_by: string | null }>();
  if (!call) notFound();

  if (call.status !== "active") {
    return (
      <div className="card space-y-4 text-center">
        <p className="text-4xl" aria-hidden>
          📴
        </p>
        <p className="font-medium">Cet appel de groupe est terminé.</p>
        <Link href="/appels" className="btn-primary inline-flex">
          Retour aux appels
        </Link>
      </div>
    );
  }

  const names = Object.fromEntries(members.map((m) => [m.id, m.display_name]));
  return (
    <GroupCallRoom
      callId={call.id}
      kind={call.kind}
      canEnd={call.created_by === userId || profile.role === "admin"}
      names={names}
    />
  );
}
