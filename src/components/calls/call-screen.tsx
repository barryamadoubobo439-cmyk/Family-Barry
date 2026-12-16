"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import type { CallKind, Phase } from "./call-provider";
import { CamOff, CamOn, FlipCam, HangUp, MicOff, MicOn } from "@/components/group-calls/meeting-icons";
import { Icon } from "@/components/icons";

function useAttach(stream: MediaStream | null) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play().catch(() => {});
  }, [stream]);
  return ref;
}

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

function RoundButton({
  label,
  onClick,
  color = "bg-white/15 hover:bg-white/25",
  active = true,
  children,
}: {
  label: string;
  onClick: () => void;
  color?: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={active ? undefined : true}
        className={`flex h-16 w-16 items-center justify-center rounded-full text-2xl text-white transition ${
          active ? color : "bg-white text-stone-900"
        }`}
      >
        {children}
      </button>
      <span className="text-xs text-white/80">{label}</span>
    </div>
  );
}

export function CallScreen(props: {
  phase: Phase;
  kind: CallKind;
  role: "caller" | "callee";
  peerId: string;
  peerName: string;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startedAt: number | null;
  reconnecting: boolean;
  endMessage: string;
  /** Information affichée pendant la sonnerie (destinataire sans notifications…). */
  notice?: string;
  micOn: boolean;
  camOn: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onHangUp: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onFlip: () => void;
}) {
  const { phase, kind, peerName } = props;
  const remoteRef = useAttach(props.remoteStream);
  const localRef = useAttach(props.localStream);
  const isVideo = kind === "video";
  const showRemoteVideo =
    isVideo && (phase === "active" || phase === "connecting") && props.remoteStream?.getVideoTracks().length;

  let status = "";
  if (phase === "incoming") status = isVideo ? "Appel vidéo entrant…" : "Appel audio entrant…";
  if (phase === "outgoing") status = "Ça sonne…";
  if (phase === "connecting") status = "Connexion…";
  if (phase === "ended") status = props.endMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Appel avec ${peerName}`}
      className="fb-night fixed inset-0 z-50 flex flex-col bg-stone-900 text-white"
    >
      {/* Vidéo de l'autre personne (ou son audio) */}
      {isVideo ? (
        <video
          ref={remoteRef}
          autoPlay
          playsInline
          className={`absolute inset-0 h-full w-full object-cover ${showRemoteVideo ? "" : "invisible"}`}
        />
      ) : (
        <audio ref={remoteRef} autoPlay />
      )}

      {/* Miniature de sa propre caméra */}
      {isVideo && props.localStream && phase !== "ended" && (
        <video
          ref={localRef}
          autoPlay
          playsInline
          muted
          className={`absolute top-4 right-4 z-10 h-40 w-28 rounded-2xl border-2 border-white/30 bg-black object-cover shadow-lg sm:h-48 sm:w-36 ${
            props.camOn ? "" : "opacity-0"
          } -scale-x-100`}
        />
      )}

      <div
        className={`relative z-10 flex flex-1 flex-col items-center px-6 pt-[max(4rem,env(safe-area-inset-top))] text-center ${
          showRemoteVideo ? "justify-start bg-gradient-to-b from-black/60 to-transparent pb-8" : "justify-center"
        }`}
      >
        {!showRemoteVideo && (
          <div className={phase === "incoming" || phase === "outgoing" ? "animate-pulse" : ""}>
            <Avatar id={props.peerId} name={peerName} size="2xl" className="shadow-2xl ring-4 ring-white/20" />
          </div>
        )}
        <h2 className="mt-4 flex items-center gap-2 text-2xl font-semibold">
          {showRemoteVideo && <Avatar id={props.peerId} name={peerName} size="sm" />}
          {peerName}
        </h2>
        <p className="mt-1 text-white/80">
          {phase === "active" && props.startedAt ? (
            props.reconnecting ? (
              "Reconnexion…"
            ) : (
              <Timer startedAt={props.startedAt} />
            )
          ) : (
            status
          )}
        </p>
        {props.notice && phase === "outgoing" && (
          <p role="status" className="mt-4 max-w-sm rounded-xl bg-amber-500/20 px-4 py-2 text-sm text-amber-100">
            {props.notice}
          </p>
        )}
      </div>

      <div className="relative z-10 bg-gradient-to-t from-black/70 to-transparent px-6 pt-10 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        {phase === "incoming" && (
          <div className="flex justify-around">
            <RoundButton label="Refuser" onClick={props.onDecline} color="bg-red-600 hover:bg-red-700">
              <HangUp className="h-7 w-7" />
            </RoundButton>
            <RoundButton label="Décrocher" onClick={props.onAccept} color="bg-emerald-500 hover:bg-emerald-600">
              <Icon name={isVideo ? "video" : "phone"} className="h-7 w-7" />
            </RoundButton>
          </div>
        )}

        {(phase === "outgoing" || phase === "connecting" || phase === "active") && (
          <div className="flex flex-wrap justify-center gap-6">
            <RoundButton label={props.micOn ? "Micro" : "Muet"} onClick={props.onToggleMic} active={props.micOn}>
              {props.micOn ? <MicOn className="h-6 w-6" /> : <MicOff className="h-6 w-6" />}
            </RoundButton>
            {isVideo && (
              <>
                <RoundButton label="Caméra" onClick={props.onToggleCam} active={props.camOn}>
                  {props.camOn ? <CamOn className="h-6 w-6" /> : <CamOff className="h-6 w-6" />}
                </RoundButton>
                <RoundButton label="Retourner" onClick={props.onFlip}>
                  <FlipCam className="h-6 w-6" />
                </RoundButton>
              </>
            )}
            <RoundButton
              label={phase === "outgoing" ? "Annuler" : "Raccrocher"}
              onClick={props.onHangUp}
              color="bg-red-600 hover:bg-red-700"
            >
              <HangUp className="h-7 w-7" />
            </RoundButton>
          </div>
        )}
      </div>
    </div>
  );
}
