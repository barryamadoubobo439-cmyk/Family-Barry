"use client";

import { useRef, useState } from "react";

function fmt(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Lecteur de message vocal (gros bouton adapté au tactile). */
export function VoicePlayer({ src, durationMs, mine }: { src: string | null; durationMs: number; mine: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <span className="text-sm italic opacity-80">🎙️ Message vocal indisponible</span>;
  }

  return (
    <div className="flex w-56 max-w-full items-center gap-3">
      <button
        type="button"
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (el.paused) void el.play().catch(() => setFailed(true));
          else el.pause();
        }}
        aria-label={playing ? "Pause" : "Écouter le message vocal"}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg ${
          mine ? "bg-white/20 text-white" : "bg-brand-100 text-brand-900"
        }`}
      >
        {playing ? "⏸" : "▶"}
      </button>
      <div className="flex-1">
        <div className={`h-1.5 rounded-full ${mine ? "bg-white/30" : "bg-stone-200"}`}>
          <div
            className={`h-1.5 rounded-full ${mine ? "bg-white" : "bg-brand-500"}`}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
        <span className="mt-1 block text-xs tabular-nums opacity-80">{fmt(durationMs)}</span>
      </div>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationMs / 1000;
          setProgress(Math.min(1, el.currentTime / total));
        }}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
