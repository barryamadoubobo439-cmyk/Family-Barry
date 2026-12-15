"use client";

import { useCalls, type CallKind } from "./call-provider";

export function CallButtons({ peerId, peerName }: { peerId: string; peerName: string }) {
  const { startCall, busy } = useCalls();
  const start = (kind: CallKind) => void startCall(peerId, kind);
  return (
    <div className="flex gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => start("audio")}
        aria-label={`Appel audio avec ${peerName}`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-xl transition hover:bg-emerald-200 disabled:opacity-50"
      >
        📞
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => start("video")}
        aria-label={`Appel vidéo avec ${peerName}`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-sky-100 text-xl transition hover:bg-sky-200 disabled:opacity-50"
      >
        📹
      </button>
    </div>
  );
}
