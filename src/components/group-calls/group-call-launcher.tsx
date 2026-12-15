"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { startGroupCall } from "@/app/(app)/appels/group-actions";

type Member = { id: string; display_name: string };

export function GroupCallLauncher({
  members,
  maxAudio,
  maxVideo,
  blocked,
}: {
  members: Member[];
  maxAudio: number;
  maxVideo: number;
  /** Types d'appels suspendus (quota atteint). */
  blocked: { audio: boolean; video: boolean };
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
      else router.push(`/appels/groupe/${result.callId}`);
    });
  };

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-stone-600">
          Choisissez les personnes à appeler ({total} participant{total > 1 ? "s" : ""} avec vous).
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
          disabled={pending || selected.length === 0 || total > maxAudio || blocked.audio}
          onClick={() => launch("audio")}
        >
          📞 Appel audio de groupe
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending || selected.length === 0 || total > maxVideo || blocked.video}
          onClick={() => launch("video")}
        >
          📹 Vidéo de groupe
        </button>
      </div>
      <p className="text-xs text-stone-500">
        Audio : jusqu’à {maxAudio} personnes. Vidéo : {maxVideo} personnes au maximum.
        {total > maxVideo && selected.length > 0 && !blocked.video && " Réduisez la sélection pour la vidéo."}
        {blocked.audio && " Appels audio de groupe suspendus ce mois-ci (quota)."}
        {blocked.video && " Appels vidéo de groupe suspendus ce mois-ci (quota)."}
      </p>
    </div>
  );
}
