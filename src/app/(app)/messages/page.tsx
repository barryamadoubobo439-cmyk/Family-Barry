import type { Metadata } from "next";
import { ChatRoom, type ChatMessage } from "@/components/chat/chat-room";
import { getFamilyContext } from "@/lib/data";
import { getTimeZone } from "@/lib/time";

export const metadata: Metadata = { title: "Messages" };

type Row = {
  id: string;
  author_id: string | null;
  body: string | null;
  audio_path: string | null;
  audio_duration_ms: number | null;
  audio_peaks: number[] | null;
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  file_mime: string | null;
  created_at: string;
};

async function signAll(
  supabase: Awaited<ReturnType<typeof getFamilyContext>>["supabase"],
  bucket: string,
  paths: string[],
) {
  const urls = new Map<string, string>();
  if (!paths.length) return urls;
  // Liens temporaires (1 h) : les fichiers restent privés.
  const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
  for (const item of data ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  return urls;
}

export default async function MessagesPage() {
  const { supabase, familyId, members, userId } = await getFamilyContext();
  const tz = await getTimeZone();
  const { data } = await supabase
    .from("messages")
    .select("id, author_id, body, audio_path, audio_duration_ms, audio_peaks, image_path, image_width, image_height, file_path, file_name, file_size, file_mime, created_at")
    .eq("family_id", familyId)
    .order("created_at", { ascending: false })
    .limit(150)
    .returns<Row[]>();
  const rows = (data ?? []).reverse();

  const [audioUrls, imageUrls, fileUrls] = await Promise.all([
    signAll(supabase, "voice-messages", rows.map((m) => m.audio_path).filter((p): p is string => Boolean(p))),
    signAll(supabase, "message-photos", rows.map((m) => m.image_path).filter((p): p is string => Boolean(p))),
    signAll(supabase, "message-files", rows.map((m) => m.file_path).filter((p): p is string => Boolean(p))),
  ]);

  const messages: ChatMessage[] = rows.map((m) => ({
    id: m.id,
    authorId: m.author_id,
    body: m.body,
    createdAt: m.created_at,
    audio: m.audio_path
      ? {
          path: m.audio_path,
          url: audioUrls.get(m.audio_path) ?? null,
          durationMs: m.audio_duration_ms ?? 0,
          peaks: m.audio_peaks?.length ? m.audio_peaks : null,
        }
      : null,
    image: m.image_path
      ? {
          path: m.image_path,
          url: imageUrls.get(m.image_path) ?? null,
          width: m.image_width ?? 4,
          height: m.image_height ?? 3,
        }
      : null,
    file: m.file_path
      ? {
          path: m.file_path,
          url: fileUrls.get(m.file_path) ?? null,
          name: m.file_name ?? "fichier",
          size: m.file_size ?? 0,
          mime: m.file_mime ?? "",
        }
      : null,
  }));

  return (
    <ChatRoom
      familyId={familyId}
      userId={userId}
      tz={tz}
      members={members.map((m) => ({ id: m.id, display_name: m.display_name }))}
      messages={messages}
    />
  );
}
