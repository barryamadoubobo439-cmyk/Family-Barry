"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type RealtimeKitClient from "@cloudflare/realtimekit";
import type { RTKParticipant } from "@cloudflare/realtimekit";
import { Avatar } from "@/components/avatar";

type Kind = "audio" | "video";
type Phase = "connecting" | "joined" | "ended" | "error";
type Tile = {
  key: string;
  userId: string;
  name: string;
  self: boolean;
  audio: boolean;
  video: boolean;
  participant: RTKParticipant | null;
};

const HEARTBEAT_MS = 20_000;

function Timer({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <span className="tabular-nums">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}

/** Vidéo d'un participant : l'élément est confié au SDK RealtimeKit. */
function VideoTile({ meeting, tile }: { meeting: RealtimeKitClient; tile: Tile }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !tile.video) return;
    const owner = tile.self ? meeting.self : tile.participant;
    owner?.registerVideoElement(el);
    return () => owner?.deregisterVideoElement(el);
  }, [meeting, tile.self, tile.participant, tile.video]);

  return (
    <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-2xl bg-stone-800 sm:aspect-video">
      {tile.video ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${tile.self ? "-scale-x-100" : ""}`}
        />
      ) : (
        <Avatar id={tile.userId} name={tile.name} size="xl" />
      )}
      <span className="absolute bottom-2 left-2 flex max-w-[85%] items-center gap-1.5 rounded-full bg-black/50 py-0.5 pr-2 pl-0.5 text-xs">
        <Avatar id={tile.userId} name={tile.name} size="xs" />
        <span className="truncate">
          {tile.audio ? "" : "🔇 "}
          {tile.self ? "Vous" : tile.name}
        </span>
      </span>
    </div>
  );
}

export function GroupCallRoom({
  callId,
  kind,
  canEnd,
  names,
}: {
  callId: string;
  kind: Kind;
  canEnd: boolean;
  names: Record<string, string>;
}) {
  const [phase, setPhase] = useState<Phase>("connecting");
  const [message, setMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(kind === "video");
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [meeting, setMeeting] = useState<RealtimeKitClient | null>(null);

  const meetingRef = useRef<RealtimeKitClient | null>(null);
  const attendanceRef = useRef<string | null>(null);
  const leftRef = useRef(false);

  const userIdOf = (customId: string | undefined) => customId?.split(":")[0] ?? "";

  const refresh = useCallback(() => {
    const m = meetingRef.current;
    if (!m) return;
    const selfId = userIdOf(m.self.customParticipantId);
    const list: Tile[] = [
      {
        key: "self",
        userId: selfId,
        name: m.self.name,
        self: true,
        audio: m.self.audioEnabled,
        video: m.self.videoEnabled,
        participant: null,
      },
    ];
    for (const p of Array.from(m.participants.joined.values())) {
      const uid = userIdOf(p.customParticipantId);
      list.push({
        key: p.id,
        userId: uid,
        name: names[uid] ?? p.name,
        self: false,
        audio: p.audioEnabled,
        video: p.videoEnabled,
        participant: p,
      });
    }
    setTiles(list);
    setMicOn(m.self.audioEnabled);
    setCamOn(m.self.videoEnabled);
  }, [names]);

  const post = useCallback(
    (action: string, body?: unknown) =>
      fetch(`/api/group-calls/${callId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      }),
    [callId],
  );

  /** Quitte la réunion et prévient le serveur (qui arrête le compteur). */
  const leave = useCallback(
    async (text: string | null, endForAll = false) => {
      if (leftRef.current) return;
      leftRef.current = true;
      setPhase("ended");
      setMessage(text);
      const m = meetingRef.current;
      meetingRef.current = null;
      try {
        await m?.leave();
      } catch {
        /* déjà déconnecté */
      }
      const attendanceId = attendanceRef.current;
      if (endForAll) await post("end").catch(() => {});
      else if (attendanceId) await post("leave", { attendanceId }).catch(() => {});
    },
    [post],
  );

  // Connexion à la réunion.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const response = await post("join").catch(() => null);
      const data = (await response?.json().catch(() => null)) as
        | { token?: string; attendanceId?: string; error?: string }
        | null;
      if (cancelled) {
        if (data?.attendanceId) void post("leave", { attendanceId: data.attendanceId });
        return;
      }
      if (!response?.ok || !data?.token || !data.attendanceId) {
        setPhase("error");
        setMessage(data?.error ?? "Impossible de rejoindre l’appel. Vérifiez votre connexion.");
        return;
      }
      attendanceRef.current = data.attendanceId;
      try {
        const { default: RealtimeKitClient } = await import("@cloudflare/realtimekit");
        const m = await RealtimeKitClient.init({
          authToken: data.token,
          defaults: { audio: true, video: kind === "video" },
        });
        if (cancelled) {
          void post("leave", { attendanceId: data.attendanceId });
          return;
        }
        meetingRef.current = m;
        setMeeting(m);

        const onChange = () => refresh();
        m.participants.joined.on("participantJoined", onChange);
        m.participants.joined.on("participantLeft", onChange);
        m.participants.joined.on("audioUpdate", onChange);
        m.participants.joined.on("videoUpdate", onChange);
        m.self.on("audioUpdate", onChange);
        m.self.on("videoUpdate", onChange);
        m.participants.on("activeSpeaker", ({ peerId }) => setSpeaker(peerId));
        m.self.on("autoplayError", () => setNeedsAudioUnlock(true));
        m.self.on("mediaPermissionError", ({ kind: device }) =>
          setWarning(
            device === "video"
              ? "Accès à la caméra refusé : les autres ne vous voient pas."
              : "Accès au micro refusé : les autres ne vous entendent pas. Autorisez-le dans les réglages du navigateur.",
          ),
        );
        m.self.on("roomLeft", ({ state }) => {
          if (leftRef.current) return;
          const text =
            state === "kicked" || state === "ended"
              ? "L’appel est terminé."
              : state === "disconnected" || state === "failed"
                ? "La connexion a été perdue."
                : null;
          void leave(text);
        });

        await m.join();
        if (cancelled) return;
        setPhase("joined");
        setStartedAt(Date.now());
        refresh();
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setPhase("error");
          setMessage("La connexion à l’appel a échoué. Vérifiez votre réseau puis réessayez.");
          void post("leave", { attendanceId: data.attendanceId });
        }
      }
    })();
    return () => {
      cancelled = true;
      // Démontage (navigation) : on quitte sans toucher à l'affichage.
      const m = meetingRef.current;
      const attendanceId = attendanceRef.current;
      meetingRef.current = null;
      attendanceRef.current = null;
      if (!leftRef.current && attendanceId) {
        void m?.leave().catch(() => {});
        void post("leave", { attendanceId }).catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Signe de vie : le serveur compte la consommation et peut couper l'appel (quota).
  useEffect(() => {
    if (phase !== "joined") return;
    const beat = async () => {
      const attendanceId = attendanceRef.current;
      if (!attendanceId) return;
      const response = await post("heartbeat", { attendanceId }).catch(() => null);
      if (!response?.ok) return;
      const data = (await response.json()) as {
        status: string;
        message?: string;
        quota?: { level: string; remainingMinutes: number } | null;
      };
      if (data.status === "ended") void leave("L’appel est terminé.");
      else if (data.status === "quota") void leave(data.message ?? "Quota atteint.");
      else if (data.quota?.level === "warning")
        setWarning(
          `Quota d’appels de groupe bientôt atteint : environ ${data.quota.remainingMinutes.toLocaleString("fr-FR")} minutes-participants restantes ce mois-ci.`,
        );
    };
    void beat();
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [phase, post, leave]);

  // Fermeture de l'onglet : départ envoyé même si la page disparaît.
  useEffect(() => {
    const onHide = () => {
      const attendanceId = attendanceRef.current;
      if (!attendanceId || leftRef.current) return;
      leftRef.current = true;
      navigator.sendBeacon(
        `/api/group-calls/${callId}/leave`,
        new Blob([JSON.stringify({ attendanceId })], { type: "application/json" }),
      );
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [callId]);

  // Écran allumé pendant l'appel.
  useEffect(() => {
    if (phase !== "joined") return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    return () => void lock?.release().catch(() => {});
  }, [phase]);

  const toggleMic = async () => {
    const m = meetingRef.current;
    if (!m) return;
    if (m.self.audioEnabled) await m.self.disableAudio();
    else await m.self.enableAudio().catch(() => setWarning("Impossible d’activer le micro."));
    refresh();
  };
  const toggleCam = async () => {
    const m = meetingRef.current;
    if (!m) return;
    if (m.self.videoEnabled) await m.self.disableVideo();
    else await m.self.enableVideo().catch(() => setWarning("Impossible d’activer la caméra."));
    refresh();
  };

  if (phase === "ended" || phase === "error") {
    return (
      <div className="card space-y-4 text-center">
        <p className="text-4xl" aria-hidden>
          {phase === "error" ? "⚠️" : "👋"}
        </p>
        <p className="font-medium" role="status">
          {message ?? "Vous avez quitté l’appel."}
        </p>
        <Link href="/appels" className="btn-primary inline-flex">
          Retour aux appels
        </Link>
      </div>
    );
  }

  const count = tiles.length;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-stone-900 text-white">
      <header className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-3">
        <div>
          <p className="font-semibold">{kind === "video" ? "📹 Vidéo de groupe" : "📞 Audio de groupe"}</p>
          <p className="text-xs text-stone-300" role="status">
            {phase === "connecting" ? (
              "Connexion…"
            ) : (
              <>
                {count} participant{count > 1 ? "s" : ""} · {startedAt && <Timer startedAt={startedAt} />}
              </>
            )}
          </p>
        </div>
        {canEnd && phase === "joined" && (
          <button
            type="button"
            onClick={() => void leave("Vous avez terminé l’appel pour tout le monde.", true)}
            className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/25"
          >
            Terminer pour tous
          </button>
        )}
      </header>

      {warning && (
        <p className="mx-4 mb-2 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-100" role="alert">
          {warning}
        </p>
      )}
      {needsAudioUnlock && (
        <button
          type="button"
          onClick={() => {
            void meetingRef.current?.self.playAudio();
            setNeedsAudioUnlock(false);
          }}
          className="mx-4 mb-2 rounded-xl bg-brand-600 px-3 py-2 text-sm font-medium"
        >
          🔊 Activer le son
        </button>
      )}

      <main className="min-h-0 flex-1 overflow-y-auto px-4">
        {phase === "connecting" ? (
          <div className="flex h-full items-center justify-center text-stone-300">Connexion à l’appel…</div>
        ) : kind === "video" && meeting ? (
          <div className={`grid gap-2 ${count <= 1 ? "grid-cols-1" : "grid-cols-2"}`}>
            {tiles.map((t) => (
              <VideoTile key={t.key} meeting={meeting} tile={t} />
            ))}
          </div>
        ) : (
          <ul className="grid grid-cols-3 gap-4 py-4 sm:grid-cols-4" aria-label="Participants">
            {tiles.map((t) => (
              <li key={t.key} className="flex flex-col items-center gap-2 text-center">
                <span
                  className={`rounded-full p-1 transition ${
                    !t.self && t.participant?.id === speaker && t.audio ? "ring-4 ring-emerald-400" : "ring-0"
                  }`}
                >
                  <Avatar id={t.userId} name={t.name} size="lg" />
                </span>
                <span className="w-full truncate text-xs">
                  {t.audio ? "" : "🔇 "}
                  {t.self ? "Vous" : t.name}
                </span>
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="flex items-center justify-center gap-5 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <button
          type="button"
          aria-label={micOn ? "Couper le micro" : "Activer le micro"}
          aria-pressed={!micOn}
          onClick={() => void toggleMic()}
          disabled={phase !== "joined"}
          className={`flex h-14 w-14 items-center justify-center rounded-full text-2xl ${micOn ? "bg-white/15" : "bg-white text-stone-900"}`}
        >
          {micOn ? "🎙️" : "🔇"}
        </button>
        {kind === "video" && (
          <button
            type="button"
            aria-label={camOn ? "Couper la caméra" : "Activer la caméra"}
            aria-pressed={!camOn}
            onClick={() => void toggleCam()}
            disabled={phase !== "joined"}
            className={`flex h-14 w-14 items-center justify-center rounded-full text-2xl ${camOn ? "bg-white/15" : "bg-white text-stone-900"}`}
          >
            {camOn ? "📷" : "🚫"}
          </button>
        )}
        <button
          type="button"
          aria-label="Quitter l’appel"
          onClick={() => void leave(null)}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-2xl hover:bg-red-700"
        >
          ✖
        </button>
      </footer>
    </div>
  );
}
