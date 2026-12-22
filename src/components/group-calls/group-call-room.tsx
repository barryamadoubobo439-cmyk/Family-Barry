"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { getBrowserClient } from "@/lib/supabase/client";
import { inviteToGroupCall } from "@/app/(app)/appels/group-actions";
import { keepMeetingRinging } from "./meeting-ring";
import {
  AUDIO_CONSTRAINTS,
  MeshMeeting,
  videoConstraints,
  type MeetingKind,
  type Participant,
} from "./mesh";
import { CamOff, CamOn, FlipCam, HangUp, MicOff, MicOn, People, PeopleAdd, Speaker } from "./meeting-icons";

type Phase = "lobby" | "joining" | "joined" | "ended" | "error";
type Member = { id: string; name: string };
type Sheet = null | "invite" | "people" | "leave";

const HEARTBEAT_MS = 20_000;
const SPEAKING = 0.035;

function Timer({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (
    <span className="tabular-nums">
      {h > 0 ? `${h}:${String(m).padStart(2, "0")}` : m}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}

/** Élément vidéo lié à un flux (sans le réattacher à chaque rendu). */
function Video({
  stream,
  mirror,
  fit = "cover",
  userId,
}: {
  stream: MediaStream | null;
  mirror?: boolean;
  fit?: "cover" | "contain";
  userId: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    void el.play().catch(() => {});
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      data-video-of={userId}
      className={`h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"} ${mirror ? "-scale-x-100" : ""}`}
    />
  );
}

/** Son d'un participant distant : un élément audio par personne, indépendant de l'affichage. */
function RemoteAudio({ stream, userId, onBlocked }: { stream: MediaStream | null; userId: string; onBlocked: () => void }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !stream) return;
    const audioOnly = new MediaStream(stream.getAudioTracks());
    el.srcObject = audioOnly;
    // Seul un vrai blocage de lecture automatique (iPhone, navigateur strict) demande un toucher ;
    // une lecture simplement interrompue par un nouveau flux n'est pas une erreur.
    el.play().catch((e: unknown) => {
      if ((e as { name?: string })?.name === "NotAllowedError") onBlocked();
    });
  }, [stream, onBlocked]);
  return <audio ref={ref} autoPlay playsInline data-audio-of={userId} className="hidden" />;
}

function stateLabel(p: Participant) {
  if (p.self) return null;
  if (p.state === "connecting") return "Connexion…";
  if (p.state === "reconnecting") return "Reconnexion…";
  if (p.state === "failed") return "Connexion impossible";
  if (p.weak) return "Connexion faible";
  return null;
}

function Tile({
  p,
  name,
  kind,
  compact,
  onPin,
  pinned,
}: {
  p: Participant;
  name: string;
  kind: MeetingKind;
  compact?: boolean;
  onPin?: () => void;
  pinned?: boolean;
}) {
  const speaking = p.mic && p.level > SPEAKING;
  const hasVideo = kind === "video" && p.cam && (p.self || (p.stream?.getVideoTracks().length ?? 0) > 0);
  const label = stateLabel(p);
  return (
    <div
      data-tile={p.self ? "self" : "remote"}
      data-user={p.userId}
      data-mic={p.mic ? "on" : "off"}
      data-cam={p.cam ? "on" : "off"}
      data-state={p.state}
      data-speaking={speaking ? "1" : "0"}
      onClick={onPin}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl bg-stone-800 transition-shadow ${
        speaking ? "shadow-[0_0_0_3px_rgb(52_211_153)]" : pinned ? "shadow-[0_0_0_2px_rgb(255_255_255/0.5)]" : ""
      } ${onPin ? "cursor-pointer" : ""}`}
    >
      {hasVideo ? (
        <Video stream={p.stream} mirror={p.self} userId={p.userId} />
      ) : (
        <div className="flex flex-col items-center gap-2">
          <span className={`rounded-full p-1 ${speaking ? "ring-4 ring-emerald-400" : ""}`}>
            <Avatar id={p.userId} name={name} size={compact ? "md" : "xl"} />
          </span>
        </div>
      )}
      {label && (
        <span className="absolute inset-x-0 top-2 mx-auto w-fit rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] text-amber-200">
          {label}
        </span>
      )}
      <span className="absolute bottom-1.5 left-1.5 flex max-w-[90%] items-center gap-1 rounded-full bg-black/55 py-0.5 pr-2 pl-1.5 text-xs">
        {p.mic ? (
          <MicOn className={`h-3.5 w-3.5 shrink-0 ${speaking ? "text-emerald-300" : "text-white/80"}`} />
        ) : (
          <MicOff className="h-3.5 w-3.5 shrink-0 text-red-400" />
        )}
        <span className="truncate">{p.self ? "Vous" : name}</span>
      </span>
    </div>
  );
}

function RoundButton({
  label,
  active = true,
  danger,
  onClick,
  disabled,
  children,
  testId,
  caption,
}: {
  label: string;
  caption?: string;
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        aria-label={label}
        aria-pressed={danger ? undefined : !active}
        data-testid={testId}
        onClick={onClick}
        disabled={disabled}
        className={`flex h-13 w-13 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40 ${
          danger ? "bg-red-600 hover:bg-red-700" : active ? "bg-white/15 hover:bg-white/25" : "bg-white text-stone-900"
        }`}
      >
        {children}
      </button>
      <span className="text-[10px] text-white/70">{caption ?? label}</span>
    </div>
  );
}

function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex items-end justify-center bg-black/50" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80%] w-full max-w-md overflow-y-auto rounded-t-3xl bg-stone-800 p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] sm:mb-6 sm:rounded-3xl"
      >
        <p className="mb-3 text-center font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

/** Ouvre micro et caméra, avec repli (audio seul, puis écoute seule). */
async function openMedia(kind: MeetingKind, wantCam: boolean): Promise<{ stream: MediaStream; warning: string | null }> {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) {
    return { stream: new MediaStream(), warning: "Ce navigateur ne permet pas d’utiliser le micro. Vous pouvez seulement écouter." };
  }
  if (kind === "video" && wantCam) {
    try {
      return {
        stream: await md.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: videoConstraints("user") }),
        warning: null,
      };
    } catch {
      /* on réessaie sans caméra */
    }
  }
  try {
    const stream = await md.getUserMedia({ audio: AUDIO_CONSTRAINTS });
    return {
      stream,
      warning: kind === "video" && wantCam ? "Caméra indisponible ou refusée : les autres vous entendent mais ne vous voient pas." : null,
    };
  } catch {
    return {
      stream: new MediaStream(),
      warning: "Micro refusé : les autres ne vous entendent pas. Autorisez le micro dans les réglages du navigateur.",
    };
  }
}

export function GroupCallRoom({
  callId,
  kind,
  canEnd,
  hostId,
  startedAt,
  userId,
  members,
  presentIds,
  autoJoin,
}: {
  callId: string;
  kind: MeetingKind;
  canEnd: boolean;
  hostId: string | null;
  startedAt: number;
  userId: string;
  members: Member[];
  presentIds: string[];
  autoJoin: boolean;
}) {
  const router = useRouter();
  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m.name])), [members]);
  const nameOf = useCallback((id: string) => names[id] ?? "Membre de la famille", [names]);

  const [phase, setPhase] = useState<Phase>(autoJoin ? "joining" : "lobby");
  const [message, setMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [wantMic, setWantMic] = useState(true);
  const [wantCam, setWantCam] = useState(kind === "video");
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [meeting, setMeeting] = useState<MeshMeeting | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [inviteSel, setInviteSel] = useState<string[]>([]);
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);
  const [endedForAll, setEndedForAll] = useState(false);

  const meetingRef = useRef<MeshMeeting | null>(null);
  const attendanceRef = useRef<string | null>(null);
  const leftRef = useRef(false);
  const previewRef = useRef<MediaStream | null>(null);
  const joiningRef = useRef(false);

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

  const onBlocked = useCallback(() => setNeedsUnlock(true), []);

  /* ------------------------------------------------------------ salle d'attente */

  useEffect(() => {
    if (phase !== "lobby") return;
    let cancelled = false;
    void openMedia(kind, wantCam).then(({ stream, warning: w }) => {
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      previewRef.current?.getTracks().forEach((t) => t.stop());
      previewRef.current = stream;
      setPreview(stream);
      setWarning(w);
    });
    return () => {
      cancelled = true;
    };
    // La caméra se rouvre si on la réactive dans la salle d'attente.
  }, [phase, kind, wantCam]);

  useEffect(() => {
    preview?.getAudioTracks().forEach((t) => (t.enabled = wantMic));
  }, [preview, wantMic]);

  /* ------------------------------------------------------------ quitter */

  const leave = useCallback(
    async (text: string | null, endForAll = false) => {
      if (leftRef.current) return;
      const meeting = meetingRef.current;
      const attendanceId = attendanceRef.current;
      if (endForAll) {
        setBusy(true);
        await meeting?.announceEnd().catch(() => {});
        const response = await post("end").catch(() => null);
        setBusy(false);
        if (!response?.ok) {
          const data = (await response?.json().catch(() => null)) as { error?: string } | null;
          setWarning(data?.error ?? "Impossible de terminer la réunion. Réessayez.");
          return;
        }
        setEndedForAll(true);
      }
      leftRef.current = true;
      meetingRef.current = null;
      attendanceRef.current = null;
      await meeting?.close();
      previewRef.current?.getTracks().forEach((t) => t.stop());
      if (!endForAll && attendanceId) await post("leave", { attendanceId }).catch(() => {});
      setSheet(null);
      setMessage(text);
      setPhase("ended");
    },
    [post],
  );

  /* ------------------------------------------------------------ rejoindre */

  const join = useCallback(async () => {
    if (joiningRef.current) return;
    joiningRef.current = true;
    setPhase("joining");
    leftRef.current = false;
    try {
      let stream = previewRef.current;
      if (!stream) {
        const media = await openMedia(kind, wantCam);
        stream = media.stream;
        setWarning(media.warning);
      }
      previewRef.current = null;
      setPreview(null);

      const [joinResponse, iceResponse] = await Promise.all([
        post("join").catch(() => null),
        fetch("/api/ice", { cache: "no-store" }).catch(() => null),
      ]);
      const data = (await joinResponse?.json().catch(() => null)) as { attendanceId?: string; error?: string } | null;
      if (!joinResponse?.ok || !data?.attendanceId) {
        stream.getTracks().forEach((t) => t.stop());
        setMessage(data?.error ?? "Impossible de rejoindre la réunion. Vérifiez votre connexion.");
        setPhase("error");
        return;
      }
      attendanceRef.current = data.attendanceId;
      const ice = (await iceResponse?.json().catch(() => null)) as { iceServers?: RTCIceServer[] } | null;

      const meeting = new MeshMeeting({
        supabase: getBrowserClient(),
        callId,
        kind,
        peerId: data.attendanceId,
        userId,
        iceServers: ice?.iceServers ?? [{ urls: "stun:stun.cloudflare.com:3478" }],
        local: stream,
        mic: wantMic && stream.getAudioTracks().length > 0,
        cam: kind === "video" && stream.getVideoTracks().length > 0,
        onEndedSignal: () => {
          // Vérifie auprès du serveur avant de fermer (le message vient d'un autre membre) ;
          // plusieurs essais, car l'annonce part juste avant l'enregistrement de la fin.
          const check = async (attempt: number) => {
            const id = attendanceRef.current;
            if (!id || leftRef.current) return;
            const response = await post("heartbeat", { attendanceId: id }).catch(() => null);
            const d = (await response?.json().catch(() => null)) as { status?: string } | null;
            if (d?.status === "ended") void leave("L’organisateur a terminé la réunion.");
            else if (attempt < 4) setTimeout(() => void check(attempt + 1), 1500 * (attempt + 1));
          };
          setTimeout(() => void check(0), 800);
        },
      });
      meetingRef.current = meeting;
      meeting.subscribe(() => setParticipants(meeting.participants()));
      setMeeting(meeting);
      setParticipants(meeting.participants());
      await meeting.start();
      if (leftRef.current) return;
      setPhase("joined");
    } catch (e) {
      console.error(e);
      const meeting = meetingRef.current;
      meetingRef.current = null;
      await meeting?.close();
      const attendanceId = attendanceRef.current;
      attendanceRef.current = null;
      if (attendanceId) void post("leave", { attendanceId }).catch(() => {});
      setMessage("La connexion à la réunion a échoué. Vérifiez votre réseau puis réessayez.");
      setPhase("error");
    } finally {
      joiningRef.current = false;
    }
  }, [callId, kind, leave, post, userId, wantCam, wantMic]);

  // Arrivée directe (bouton « Rejoindre ») : pas de salle d'attente.
  useEffect(() => {
    if (!autoJoin) return;
    const t = setTimeout(() => void join(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Démontage (navigation dans l'application) : on quitte proprement.
  useEffect(
    () => () => {
      previewRef.current?.getTracks().forEach((t) => t.stop());
      const meeting = meetingRef.current;
      const attendanceId = attendanceRef.current;
      meetingRef.current = null;
      attendanceRef.current = null;
      if (!leftRef.current && attendanceId) {
        leftRef.current = true;
        void meeting?.close();
        navigator.sendBeacon(
          `/api/group-calls/${callId}/leave`,
          new Blob([JSON.stringify({ attendanceId })], { type: "application/json" }),
        );
      }
    },
    [callId],
  );

  /* ------------------------------------------------------------ pendant la réunion */

  // Signe de vie (et détection de la fin de la réunion).
  useEffect(() => {
    if (phase !== "joined") return;
    const beat = async () => {
      const attendanceId = attendanceRef.current;
      if (!attendanceId) return;
      const response = await post("heartbeat", { attendanceId }).catch(() => null);
      if (!response?.ok) return;
      const data = (await response.json().catch(() => null)) as { status?: string; attendanceId?: string } | null;
      if (data?.status === "ended") void leave("La réunion est terminée.");
      else if (data?.attendanceId) attendanceRef.current = data.attendanceId;
    };
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [phase, post, leave]);

  // Fermeture de l'onglet ou de l'application.
  useEffect(() => {
    const onHide = (e: PageTransitionEvent) => {
      const attendanceId = attendanceRef.current;
      if (!attendanceId || leftRef.current || e.persisted) return;
      leftRef.current = true;
      navigator.sendBeacon(
        `/api/group-calls/${callId}/leave`,
        new Blob([JSON.stringify({ attendanceId })], { type: "application/json" }),
      );
    };
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [callId]);

  // Écran allumé + état du réseau.
  useEffect(() => {
    if (phase !== "joined") return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    const acquire = () => nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    const onVisible = () => document.visibilityState === "visible" && void acquire();
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      void lock?.release().catch(() => {});
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [phase]);

  const remotes = participants.filter((p) => !p.self);
  const self = participants.find((p) => p.self);
  const presentUsers = new Set(participants.map((p) => p.userId));
  const invitable = members.filter((m) => m.id !== userId && !presentUsers.has(m.id));

  const toggleMic = () => {
    meeting?.resumeAudio();
    if (meeting) meeting.setMic(!meeting.micOn);
  };
  const toggleCam = async () => {
    if (!meeting) return;
    setBusy(true);
    try {
      await meeting.setCam(!meeting.camOn, facing);
    } catch {
      setWarning("Impossible d’activer la caméra. Vérifiez l’autorisation dans les réglages.");
    } finally {
      setBusy(false);
    }
  };
  const flip = async () => {
    if (!meeting) return;
    const next = facing === "user" ? "environment" : "user";
    setBusy(true);
    try {
      await meeting.switchCamera(next);
      setFacing(next);
    } catch {
      setWarning("Impossible de changer de caméra.");
    } finally {
      setBusy(false);
    }
  };
  const unlockAudio = () => {
    meeting?.resumeAudio();
    document.querySelectorAll<HTMLAudioElement>("audio[data-audio-of]").forEach((el) => void el.play().catch(() => {}));
    setNeedsUnlock(false);
  };
  const sendInvites = async () => {
    if (inviteSel.length === 0) return;
    setBusy(true);
    const result = await inviteToGroupCall(callId, inviteSel).catch(() => ({ error: "Réseau indisponible." }));
    setBusy(false);
    if ("error" in result && result.error) setInviteMsg(result.error);
    else {
      keepMeetingRinging(callId);
      setInviteMsg(
        inviteSel.length > 1 ? `${inviteSel.length} invitations envoyées.` : `Invitation envoyée à ${nameOf(inviteSel[0])}.`,
      );
      setInviteSel([]);
    }
  };

  /* ------------------------------------------------------------ écrans de fin */

  if (phase === "ended" || phase === "error") {
    return (
      <div className="card space-y-4 text-center" data-meeting-phase={phase}>
        <p className="text-4xl" aria-hidden>
          {phase === "error" ? "⚠️" : endedForAll ? "✅" : "👋"}
        </p>
        <p className="font-medium" role="status">
          {endedForAll ? "La réunion est terminée pour tout le monde." : (message ?? "Vous avez quitté la réunion.")}
        </p>
        <div className="flex flex-col items-center gap-2">
          {!endedForAll && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                router.replace(`/appels/groupe/${callId}?go=1&t=${Date.now()}`);
                router.refresh();
              }}
            >
              Rejoindre à nouveau
            </button>
          )}
          <Link href="/appels" className={endedForAll ? "btn-primary inline-flex" : "text-sm text-brand-700 underline"}>
            Retour aux appels
          </Link>
        </div>
      </div>
    );
  }

  const title = kind === "video" ? "Réunion vidéo" : "Réunion audio";

  /* ------------------------------------------------------------ salle d'attente */

  if (phase === "lobby" || phase === "joining") {
    const previewHasVideo = kind === "video" && wantCam && (preview?.getVideoTracks().length ?? 0) > 0;
    return (
      <div className="fb-night fixed inset-0 z-50 flex flex-col bg-stone-950 text-white" data-meeting-phase={phase}>
        <header className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-3">
          <Link href="/appels" className="text-sm text-white/70">
            ← Retour
          </Link>
          <p className="font-semibold">{title}</p>
          <span className="w-12" />
        </header>
        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-6">
          <div className="relative aspect-[3/4] w-full max-w-xs overflow-hidden rounded-3xl bg-stone-800 sm:aspect-video sm:max-w-md">
            {previewHasVideo ? (
              <Video stream={preview} mirror userId={userId} />
            ) : (
              <div className="flex h-full items-center justify-center">
                <Avatar id={userId} name={nameOf(userId)} size="2xl" />
              </div>
            )}
            {phase === "joining" && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm">
                Connexion à la réunion…
              </div>
            )}
          </div>
          {phase === "lobby" && (
            <div className="flex gap-4">
              <RoundButton
                label={wantMic ? "Couper le micro" : "Activer le micro"}
                active={wantMic}
                onClick={() => setWantMic((v) => !v)}
                caption="Micro"
              >
                {wantMic ? <MicOn className="h-6 w-6" /> : <MicOff className="h-6 w-6" />}
              </RoundButton>
              {kind === "video" && (
                <RoundButton
                  label={wantCam ? "Couper la caméra" : "Activer la caméra"}
                  active={wantCam}
                  onClick={() => setWantCam((v) => !v)}
                  caption="Caméra"
                >
                  {wantCam ? <CamOn className="h-6 w-6" /> : <CamOff className="h-6 w-6" />}
                </RoundButton>
              )}
            </div>
          )}
          <p className="text-center text-sm text-white/70">
            {presentIds.length === 0
              ? "Personne n’est encore dans la réunion."
              : `Déjà dans la réunion : ${presentIds.map(nameOf).join(", ")}`}
          </p>
          {warning && (
            <p className="max-w-sm rounded-xl bg-amber-500/20 px-3 py-2 text-center text-xs text-amber-100" role="alert">
              {warning}
            </p>
          )}
          {phase === "lobby" && (
            <button
              type="button"
              onClick={() => void join()}
              className="w-full max-w-xs rounded-full bg-emerald-600 py-3.5 font-semibold hover:bg-emerald-500"
            >
              Participer à la réunion
            </button>
          )}
        </main>
      </div>
    );
  }

  /* ------------------------------------------------------------ réunion */

  const count = participants.length;
  const pinnedRemote = pinned ? remotes.find((r) => r.peerId === pinned) : undefined;

  let stage: React.ReactNode;
  if (kind === "audio") {
    stage = (
      <ul className="grid h-full content-center gap-x-4 gap-y-6 py-4 [grid-template-columns:repeat(auto-fill,minmax(6.5rem,1fr))]" aria-label="Participants">
        {participants.map((p) => {
          const speaking = p.mic && p.level > SPEAKING;
          const label = stateLabel(p);
          return (
            <li
              key={p.peerId}
              data-tile={p.self ? "self" : "remote"}
              data-user={p.userId}
              data-mic={p.mic ? "on" : "off"}
              data-state={p.state}
              data-speaking={speaking ? "1" : "0"}
              className="flex flex-col items-center gap-2 text-center"
            >
              <span className={`relative rounded-full p-1 transition ${speaking ? "ring-4 ring-emerald-400" : "ring-0"}`}>
                <Avatar id={p.userId} name={nameOf(p.userId)} size="xl" />
                {!p.mic && (
                  <span className="absolute right-0 bottom-0 rounded-full bg-red-600 p-1">
                    <MicOff className="h-3.5 w-3.5" />
                  </span>
                )}
              </span>
              <span className="w-full truncate text-sm">{p.self ? "Vous" : nameOf(p.userId)}</span>
              {label && <span className="text-[11px] text-amber-200">{label}</span>}
            </li>
          );
        })}
      </ul>
    );
  } else if (count <= 1 && self) {
    stage = (
      <div className="relative h-full">
        <Tile p={self} name={nameOf(userId)} kind={kind} />
        <div className="absolute inset-x-4 top-4 rounded-2xl bg-black/60 p-4 text-center text-sm">
          <p className="font-medium">En attente des autres participants…</p>
          <p className="mt-1 text-white/70">Les membres invités reçoivent une notification.</p>
        </div>
      </div>
    );
  } else if ((count === 2 || pinnedRemote) && self) {
    const main = pinnedRemote ?? remotes[0];
    const others = participants.filter((p) => p.peerId !== main.peerId);
    stage = (
      <div className="relative h-full">
        <Tile
          p={main}
          name={nameOf(main.userId)}
          kind={kind}
          pinned={!!pinnedRemote}
          onPin={pinnedRemote ? () => setPinned(null) : undefined}
        />
        <div className="absolute top-3 right-3 flex max-w-[60%] flex-col gap-2 overflow-y-auto">
          {others.map((p) => (
            <div key={p.peerId} className="aspect-[3/4] w-24 sm:w-32">
              <Tile
                p={p}
                name={nameOf(p.userId)}
                kind={kind}
                compact
                onPin={p.self ? undefined : () => setPinned(p.peerId)}
              />
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    const cols = count <= 4 ? 2 : count <= 6 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    stage = (
      <div
        className="grid h-full gap-2"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
      >
        {participants.map((p) => (
          <Tile
            key={p.peerId}
            p={p}
            name={nameOf(p.userId)}
            kind={kind}
            compact={count > 4}
            onPin={p.self ? undefined : () => setPinned(p.peerId)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="fb-night fixed inset-0 z-50 flex flex-col bg-stone-950 text-white" data-meeting-phase="joined" data-count={count}>
      {remotes.map((r) => (
        <RemoteAudio key={r.peerId} stream={r.stream} userId={r.userId} onBlocked={onBlocked} />
      ))}

      <header className="flex items-center justify-between gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold">
            <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden />
            <span className="truncate">{title}</span>
          </p>
          <p className="text-xs text-white/60" role="status">
            <Timer startedAt={startedAt} />
            {hostId && ` · organisée par ${hostId === userId ? "vous" : nameOf(hostId)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSheet("people")}
          data-testid="participants-button"
          className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
        >
          <People className="h-4 w-4" />
          <span data-testid="participant-count">{count}</span>
        </button>
      </header>

      {(warning || offline) && (
        <p className="mx-4 mb-2 rounded-xl bg-amber-500/20 px-3 py-2 text-xs text-amber-100" role="alert">
          {offline ? "Connexion Internet perdue. Reconnexion automatique dès le retour du réseau…" : warning}
        </p>
      )}
      {needsUnlock && (
        <button
          type="button"
          onClick={unlockAudio}
          className="mx-4 mb-2 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-medium"
        >
          <Speaker className="h-4 w-4" /> Activer le son de la réunion
        </button>
      )}

      <main className="min-h-0 flex-1 px-2">{stage}</main>

      <footer className="flex items-start justify-center gap-3 px-3 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)] sm:gap-5">
        <RoundButton
          label={self?.mic ? "Couper le micro" : "Activer le micro"}
          active={!!self?.mic}
          onClick={toggleMic}
          testId="toggle-mic"
          caption="Micro"
        >
          {self?.mic ? <MicOn className="h-6 w-6" /> : <MicOff className="h-6 w-6" />}
        </RoundButton>
        {kind === "video" && (
          <RoundButton
            label={self?.cam ? "Couper la caméra" : "Activer la caméra"}
            active={!!self?.cam}
            onClick={() => void toggleCam()}
            disabled={busy}
            testId="toggle-cam"
            caption="Caméra"
          >
            {self?.cam ? <CamOn className="h-6 w-6" /> : <CamOff className="h-6 w-6" />}
          </RoundButton>
        )}
        {kind === "video" && (
          <RoundButton label="Retourner" onClick={() => void flip()} disabled={busy || !self?.cam} testId="flip-cam">
            <FlipCam className="h-6 w-6" />
          </RoundButton>
        )}
        <RoundButton
          label="Inviter"
          onClick={() => {
            setInviteMsg(null);
            setSheet("invite");
          }}
          testId="invite"
        >
          <PeopleAdd className="h-6 w-6" />
        </RoundButton>
        <RoundButton label="Quitter" danger onClick={() => setSheet("leave")} testId="leave">
          <HangUp className="h-7 w-7" />
        </RoundButton>
      </footer>

      {sheet === "leave" && (
        <BottomSheet title="Quitter la réunion ?" onClose={() => setSheet(null)}>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              data-testid="confirm-leave"
              onClick={() => void leave(null)}
              className="rounded-full bg-red-600 py-3 font-semibold hover:bg-red-700"
            >
              Quitter la réunion
            </button>
            {canEnd && (
              <button
                type="button"
                data-testid="end-for-all"
                disabled={busy}
                onClick={() => void leave(null, true)}
                className="rounded-full bg-white/10 py-3 font-semibold text-red-300 hover:bg-white/20"
              >
                Terminer pour tout le monde
              </button>
            )}
            <button type="button" onClick={() => setSheet(null)} className="py-2 text-sm text-white/70">
              Annuler
            </button>
          </div>
        </BottomSheet>
      )}

      {sheet === "people" && (
        <BottomSheet title={`Participants (${count})`} onClose={() => setSheet(null)}>
          <ul className="space-y-2">
            {participants.map((p) => (
              <li key={p.peerId} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
                <Avatar id={p.userId} name={nameOf(p.userId)} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {p.self ? `${nameOf(p.userId)} (vous)` : nameOf(p.userId)}
                  {p.userId === hostId && <span className="ml-1 text-xs text-white/50">· organisateur</span>}
                </span>
                {stateLabel(p) && <span className="text-[11px] text-amber-200">{stateLabel(p)}</span>}
                {p.mic ? <MicOn className="h-4 w-4 text-white/70" /> : <MicOff className="h-4 w-4 text-red-400" />}
                {kind === "video" &&
                  (p.cam ? <CamOn className="h-4 w-4 text-white/70" /> : <CamOff className="h-4 w-4 text-red-400" />)}
              </li>
            ))}
          </ul>
          {invitable.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setInviteMsg(null);
                setSheet("invite");
              }}
              className="mt-4 w-full rounded-full bg-white/10 py-2.5 text-sm hover:bg-white/20"
            >
              Inviter d’autres membres
            </button>
          )}
        </BottomSheet>
      )}

      {sheet === "invite" && (
        <BottomSheet title="Inviter dans la réunion" onClose={() => setSheet(null)}>
          {invitable.length === 0 ? (
            <p className="text-center text-sm text-white/70">Tous les membres de la famille sont déjà dans la réunion.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {invitable.map((m) => {
                  const checked = inviteSel.includes(m.id);
                  return (
                    <li key={m.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-emerald-500"
                          checked={checked}
                          data-invite={m.id}
                          onChange={() =>
                            setInviteSel((s) => (checked ? s.filter((x) => x !== m.id) : [...s, m.id]))
                          }
                        />
                        <Avatar id={m.id} name={m.name} size="sm" />
                        <span className="truncate text-sm">{m.name}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                disabled={busy || inviteSel.length === 0}
                onClick={() => void sendInvites()}
                data-testid="send-invites"
                className="mt-4 w-full rounded-full bg-emerald-600 py-3 font-semibold hover:bg-emerald-500 disabled:opacity-40"
              >
                {busy ? "Envoi…" : "Faire sonner leur téléphone"}
              </button>
            </>
          )}
          {inviteMsg && (
            <p className="mt-3 text-center text-sm text-emerald-300" role="status">
              {inviteMsg}
            </p>
          )}
        </BottomSheet>
      )}
    </div>
  );
}
