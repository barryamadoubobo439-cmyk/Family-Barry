"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { startGroupCall } from "@/app/(app)/appels/group-actions";
import { keepMeetingRinging } from "./meeting-ring";

type Member = { id: string; display_name: string };

export function GroupCallLauncher({
  members,
  maxAudio,
  maxVideo,
}: {
  members: Member[];
  maxAudio: number;
  maxVideo: number;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const total = selected.length + 1;
  const allSelected = selected.length === members.length;

  const launch = (kind: "audio" | "video") => {
    setError(null);
    startTransition(async () => {
      const result = await startGroupCall(kind, selected);
      if ("error" in result) setError(result.error);
      else {
        keepMeetingRinging(result.callId);
        router.push(`/appels/groupe/${result.callId}?go=1`);
      }
    });
  };

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-stone-600">
          Choisissez les personnes à inviter ({total} participant{total > 1 ? "s" : ""} avec vous). Leur téléphone sonnera ;
          les autres membres pourront aussi rejoindre la réunion.
        </p>
        <button
          type="button"
          className="text-sm font-medium text-brand-700 hover:underline"
          onClick={() => setSelected(allSelected ? [] : members.map((m) => m.id))}
        >
          {allSelected ? "Aucun" : "Tout le monde"}
        </button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {members.map((m) => (
          <li key={m.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-stone-200 px-3 py-2 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand-600"
                checked={selected.includes(m.id)}
                onChange={() => toggle(m.id)}
              />
              <Avatar id={m.id} name={m.display_name} size="sm" />
              <span className="truncate font-medium">{m.display_name}</span>
            </label>
          </li>
        ))}
      </ul>

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          className="btn-primary"
          disabled={pending || selected.length === 0 || total > maxVideo}
          onClick={() => launch("video")}
        >
          <Icon name="video" className="h-5 w-5" /> Réunion vidéo
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending || selected.length === 0 || total > maxAudio}
          onClick={() => launch("audio")}
        >
          <Icon name="phone" className="h-5 w-5" /> Réunion audio
        </button>
      </div>
      <p className="text-xs text-stone-500">
        {pending ? "Création de la réunion…" : `Vidéo : ${maxVideo} personnes au maximum. Audio : jusqu’à ${maxAudio} personnes. Gratuit, sans limite de minutes.`}
        {total > maxVideo && selected.length > 0 && " Réduisez la sélection pour la vidéo."}
      </p>
    </div>
  );
}
