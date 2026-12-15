import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { Avatar } from "@/components/avatar";
import { ActionForm, SubmitButton } from "@/components/form";
import { VoicePlayer } from "@/components/voice-player";
import { VoiceRecorder } from "@/components/voice-recorder";
import { getFamilyContext } from "@/lib/data";
import { formatDateTime, getTimeZone } from "@/lib/time";
import { deleteMessage, postMessage } from "./actions";

export const metadata: Metadata = { title: "Messages" };

type Message = {
  id: string;
  author_id: string | null;
  body: string | null;
  audio_path: string | null;
  audio_duration_ms: number | null;
  created_at: string;
};

export default async function MessagesPage() {
  const { supabase, familyId, members, userId } = await getFamilyContext();
  const tz = await getTimeZone();
  const { data } = await supabase
    .from("messages")
    .select("id, author_id, body, audio_path, audio_duration_ms, created_at")
    .eq("family_id", familyId)
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<Message[]>();
  const messages = (data ?? []).reverse();
  const byId = new Map(members.map((m) => [m.id, m]));

  // Liens d'écoute temporaires (1 h) : les fichiers audio restent privés.
  const audioPaths = messages.map((m) => m.audio_path).filter((p): p is string => Boolean(p));
  const audioUrls = new Map<string, string>();
  if (audioPaths.length) {
    const { data: signed } = await supabase.storage.from("voice-messages").createSignedUrls(audioPaths, 3600);
    for (const item of signed ?? []) if (item.path && item.signedUrl) audioUrls.set(item.path, item.signedUrl);
  }

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={10} />
      <h1 className="page-title">Messages</h1>

      {messages.length === 0 ? (
        <p className="card text-center text-stone-500">Aucun message. Lancez la conversation !</p>
      ) : (
        <ol className="space-y-3">
          {messages.map((message) => {
            const author = message.author_id ? byId.get(message.author_id) : undefined;
            const mine = message.author_id === userId;
            return (
              <li key={message.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
                <Avatar id={message.author_id ?? "x"} name={author?.display_name ?? "?"} size="sm" />
                <div className={`group max-w-[80%] ${mine ? "text-right" : ""}`}>
                  <p className="mb-0.5 text-xs text-stone-500">
                    {mine ? "Vous" : (author?.display_name ?? "Ancien membre")} · {formatDateTime(message.created_at, tz)}
                  </p>
                  <div
                    className={`inline-block rounded-2xl px-4 py-2 text-left whitespace-pre-line break-words ${
                      mine ? "rounded-tr-sm bg-brand-600 text-white" : "rounded-tl-sm border border-stone-200 bg-white"
                    }`}
                  >
                    {message.audio_path ? (
                      <VoicePlayer
                        src={audioUrls.get(message.audio_path) ?? null}
                        durationMs={message.audio_duration_ms ?? 0}
                        mine={mine}
                      />
                    ) : (
                      message.body
                    )}
                  </div>
                  {mine && (
                    <form action={deleteMessage}>
                      <input type="hidden" name="id" value={message.id} />
                      <button className="text-xs text-stone-400 hover:text-red-600">Supprimer</button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <ActionForm
        action={postMessage}
        className="sticky bottom-20 flex items-end gap-2 rounded-2xl border border-stone-200 bg-white p-2 shadow-md md:bottom-4"
      >
        <VoiceRecorder familyId={familyId} userId={userId} />
        <label htmlFor="body" className="sr-only">
          Votre message
        </label>
        <textarea
          id="body"
          name="body"
          required
          maxLength={2000}
          rows={1}
          placeholder="Écrire à la famille…"
          className="input min-h-10 flex-1 resize-y border-0 focus:ring-0"
        />
        <SubmitButton pendingText="…">Envoyer</SubmitButton>
      </ActionForm>
    </div>
  );
}
