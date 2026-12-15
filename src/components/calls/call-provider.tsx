"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getBrowserClient } from "@/lib/supabase/client";
import { finishCall, ringAgain, startCall as startCallAction } from "@/app/(app)/appels/actions";
import { CallScreen } from "./call-screen";
import { Ringer } from "./ringer";

export type CallKind = "audio" | "video";
export type Phase = "idle" | "outgoing" | "incoming" | "connecting" | "active" | "ended";
type Role = "caller" | "callee";
type CallInfo = { id: string; peerId: string; kind: CallKind; role: Role };
type CallRow = {
  id: string;
  caller_id: string | null;
  callee_id: string | null;
  kind: CallKind;
  status: string;
  created_at: string;
};
type Member = { id: string; display_name: string };

/** Durée de sonnerie avant « pas de réponse ». */
const RING_TIMEOUT_MS = 40_000;
/** Moments où la notification d'appel est renvoyée pour faire sonner à nouveau (ms après le début). */
const RING_AGAIN_AT = [8_000, 16_000, 24_000, 32_000];
/** Délai de tolérance quand la connexion est coupée (changement de réseau, tunnel…). */
const DISCONNECT_GRACE_MS = 10_000;

type CallContextValue = {
  startCall: (peerId: string, kind: CallKind) => Promise<void>;
  busy: boolean;
};
const CallContext = createContext<CallContextValue | null>(null);

export function useCalls() {
  const value = use(CallContext);
  if (!value) throw new Error("useCalls doit être utilisé dans <CallProvider>");
  return value;
}

function mediaErrorMessage(error: unknown, kind: CallKind) {
  const name = (error as { name?: string })?.name;
  const device = kind === "video" ? "au micro et à la caméra" : "au micro";
  if (name === "NotAllowedError" || name === "SecurityError")
    return `Autorisez l’accès ${device} dans les réglages du navigateur pour appeler.`;
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return kind === "video" ? "Aucune caméra ou aucun micro détecté." : "Aucun micro détecté.";
  if (name === "NotReadableError") return "Le micro ou la caméra est déjà utilisé par une autre application.";
  return "Impossible d’accéder au micro ou à la caméra.";
}

async function getMedia(kind: CallKind, facingMode: "user" | "environment" = "user") {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error("unsupported"), { name: "NotSupportedError" });
  }
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video:
      kind === "video"
        ? { facingMode, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }
        : false,
  });
}

async function getIceServers(): Promise<RTCIceServer[]> {
  try {
    const response = await fetch("/api/ice", { cache: "no-store" });
    if (!response.ok) throw new Error();
    return ((await response.json()) as { iceServers: RTCIceServer[] }).iceServers;
  } catch {
    return [{ urls: "stun:stun.cloudflare.com:3478" }];
  }
}

export function CallProvider({
  userId,
  members,
  children,
}: {
  userId: string;
  members: Member[];
  children: ReactNode;
}) {
  const supabase = getBrowserClient();
  const names = useMemo(() => new Map(members.map((m) => [m.id, m.display_name])), [members]);

  const [phase, setPhaseState] = useState<Phase>("idle");
  const [call, setCallState] = useState<CallInfo | null>(null);
  const [endMessage, setEndMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [facing, setFacing] = useState<"user" | "environment">("user");

  // Les gestionnaires temps réel sont enregistrés une seule fois : ils lisent l'état via ces refs.
  const phaseRef = useRef<Phase>("idle");
  const callRef = useRef<CallInfo | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const starting = useRef(false);
  const readyInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const disconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);
  const offerSent = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const acceptRef = useRef<(() => Promise<void>) | null>(null);
  /** Ouverture par le bouton « Décrocher » de la notification. */
  const answerRequested = useRef(
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("repondre") === "1",
  );

  const setPhase = useCallback((value: Phase) => {
    phaseRef.current = value;
    setPhaseState(value);
  }, []);
  const setCall = useCallback((value: CallInfo | null) => {
    callRef.current = value;
    setCallState(value);
  }, []);

  const send = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    void channelRef.current?.send({ type: "broadcast", event, payload });
  }, []);

  /** Libère tout : micro, caméra, connexion, canal, minuteries. */
  const cleanup = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (readyInterval.current) clearInterval(readyInterval.current);
    readyInterval.current = null;
    if (disconnectTimer.current) clearTimeout(disconnectTimer.current);
    disconnectTimer.current = null;
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    if (channelRef.current) void supabase.removeChannel(channelRef.current);
    channelRef.current = null;
    pendingIce.current = [];
    offerSent.current = false;
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setReconnecting(false);
  }, [supabase]);

  /** Termine l'appel côté interface, puis revient à l'état de repos. */
  const endLocally = useCallback(
    (message: string) => {
      const started = startedAtRef.current;
      cleanup();
      if (started) {
        const seconds = Math.round((Date.now() - started) / 1000);
        message = `${message} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      }
      startedAtRef.current = null;
      setStartedAt(null);
      setEndMessage(message);
      setPhase("ended");
      timers.current.push(
        setTimeout(() => {
          if (phaseRef.current === "ended") {
            setPhase("idle");
            setCall(null);
          }
        }, 2500),
      );
    },
    [cleanup, setCall, setPhase],
  );

  const markConnected = useCallback(() => {
    if (disconnectTimer.current) clearTimeout(disconnectTimer.current);
    disconnectTimer.current = null;
    setReconnecting(false);
    if (phaseRef.current !== "active") {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      const now = Date.now();
      startedAtRef.current = now;
      setStartedAt(now);
      setPhase("active");
    }
  }, [setPhase]);

  const hangUp = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    const ph = phaseRef.current;
    if (ph === "outgoing") {
      void finishCall(current.id, "cancelled");
      endLocally("Appel annulé");
    } else if (ph === "connecting" || ph === "active") {
      send("hangup");
      void finishCall(current.id, "ended");
      endLocally("Appel terminé");
    }
  }, [endLocally, send]);

  /** Connexion WebRTC + canal de signalisation privé de l'appel. */
  const connect = useCallback(
    async (info: CallInfo, stream: MediaStream) => {
      const iceServers = await getIceServers();
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        setRemoteStream(event.streams[0] ?? new MediaStream([event.track]));
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) send("ice", { candidate: event.candidate.toJSON() });
      };
      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        const state = pc.connectionState;
        if (state === "connected") markConnected();
        if (state === "disconnected") {
          setReconnecting(true);
          disconnectTimer.current ??= setTimeout(() => {
            void finishCall(info.id, "ended");
            endLocally("Connexion perdue");
          }, DISCONNECT_GRACE_MS);
        }
        if (state === "failed") {
          void finishCall(info.id, "ended");
          endLocally(phaseRef.current === "active" ? "Connexion perdue" : "Connexion impossible");
        }
      };

      const flushIce = async () => {
        for (const candidate of pendingIce.current.splice(0)) {
          await pc.addIceCandidate(candidate).catch(() => {});
        }
      };

      const channel = supabase.channel(`call:${info.id}`, {
        config: { private: true, broadcast: { self: false } },
      });
      channelRef.current = channel;

      channel
        .on("broadcast", { event: "ready" }, async () => {
          // L'appelé est prêt : l'appelant envoie son offre (une seule fois).
          if (info.role !== "caller" || offerSent.current) return;
          offerSent.current = true;
          await pc.setLocalDescription(await pc.createOffer());
          send("offer", { sdp: pc.localDescription?.toJSON() });
        })
        .on("broadcast", { event: "offer" }, async ({ payload }) => {
          if (info.role !== "callee" || pc.remoteDescription) return;
          if (readyInterval.current) clearInterval(readyInterval.current);
          readyInterval.current = null;
          await pc.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
          await flushIce();
          await pc.setLocalDescription(await pc.createAnswer());
          send("answer", { sdp: pc.localDescription?.toJSON() });
        })
        .on("broadcast", { event: "answer" }, async ({ payload }) => {
          if (info.role !== "caller" || pc.signalingState !== "have-local-offer") return;
          await pc.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
          await flushIce();
        })
        .on("broadcast", { event: "ice" }, async ({ payload }) => {
          const candidate = payload.candidate as RTCIceCandidateInit;
          if (pc.remoteDescription) await pc.addIceCandidate(candidate).catch(() => {});
          else pendingIce.current.push(candidate);
        })
        .on("broadcast", { event: "hangup" }, () => {
          if (callRef.current?.id === info.id) endLocally("Appel terminé");
        });

      await supabase.realtime.setAuth();
      await new Promise<void>((resolve, reject) => {
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED") resolve();
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
        });
      });
      return pc;
    },
    [endLocally, markConnected, send, supabase],
  );

  const keepAwake = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
      };
      wakeLock.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {}
  }, []);

  /** Appeler un membre. */
  const placeCall = useCallback(
    async (peerId: string, kind: CallKind) => {
      cleanup();
      setErrorMessage("");
      setMicOn(true);
      setCamOn(true);
      setFacing("user");

      let stream: MediaStream;
      try {
        stream = await getMedia(kind);
      } catch (error) {
        setErrorMessage(mediaErrorMessage(error, kind));
        return;
      }
      localRef.current = stream;
      setLocalStream(stream);

      const result = await startCallAction(peerId, kind);
      if ("error" in result) {
        stream.getTracks().forEach((t) => t.stop());
        localRef.current = null;
        setLocalStream(null);
        setErrorMessage(result.error);
        return;
      }

      const peerName = names.get(peerId) ?? "Ce membre";
      setNotice(
        !result.pushConfigured
          ? `Notifications d’appel indisponibles : ${peerName} ne sera prévenu que si Family Barry est ouvert.`
          : result.calleeDevices === 0
            ? `${peerName} n’a pas activé les notifications : son téléphone ne sonnera que si Family Barry est ouvert.`
            : "",
      );
      const info: CallInfo = { id: result.callId, peerId, kind, role: "caller" };
      setCall(info);
      setPhase("outgoing");
      void keepAwake();
      try {
        await connect(info, stream);
      } catch {
        void finishCall(info.id, "cancelled");
        endLocally("Connexion au serveur impossible");
        return;
      }
      // Une notification ne sonne qu'une fois : on la renvoie pour que le téléphone sonne pendant toute la durée de l'appel.
      for (const delay of RING_AGAIN_AT) {
        timers.current.push(
          setTimeout(() => {
            if (callRef.current?.id === info.id && phaseRef.current === "outgoing") void ringAgain(info.id).catch(() => {});
          }, delay),
        );
      }
      timers.current.push(
        setTimeout(() => {
          if (callRef.current?.id === info.id && phaseRef.current === "outgoing") {
            void finishCall(info.id, "missed");
            endLocally("Pas de réponse");
          }
        }, RING_TIMEOUT_MS),
      );
    },
    [cleanup, connect, endLocally, keepAwake, names, setCall, setPhase],
  );

  /** Appeler un membre (un seul appel à la fois, même en cas de double appui). */
  const startCall = useCallback(
    async (peerId: string, kind: CallKind) => {
      if (phaseRef.current !== "idle" && phaseRef.current !== "ended") return;
      if (starting.current) return;
      starting.current = true;
      try {
        await placeCall(peerId, kind);
      } finally {
        starting.current = false;
      }
    },
    [placeCall],
  );

  /** Décrocher. */
  const accept = useCallback(async () => {
    const info = callRef.current;
    if (!info || phaseRef.current !== "incoming") return;
    setPhase("connecting");
    setErrorMessage("");
    setMicOn(true);
    setCamOn(true);
    setFacing("user");
    timers.current.forEach(clearTimeout);
    timers.current = [];

    let stream: MediaStream;
    try {
      stream = await getMedia(info.kind);
    } catch (error) {
      void finishCall(info.id, "declined");
      setErrorMessage(mediaErrorMessage(error, info.kind));
      endLocally("Appel refusé");
      return;
    }
    localRef.current = stream;
    setLocalStream(stream);
    void keepAwake();

    try {
      await connect(info, stream);
      const { error } = await supabase
        .from("calls")
        .update({ status: "active" })
        .eq("id", info.id)
        .eq("status", "ringing");
      if (error) throw error;
    } catch {
      void finishCall(info.id, "ended");
      endLocally("Connexion impossible");
      return;
    }
    // Prévient l'appelant ; répété au cas où le message se perdrait.
    send("ready");
    let tries = 0;
    readyInterval.current = setInterval(() => {
      if (++tries > 8 || pcRef.current?.remoteDescription) {
        if (readyInterval.current) clearInterval(readyInterval.current);
        readyInterval.current = null;
        return;
      }
      send("ready");
    }, 1500);
    timers.current.push(
      setTimeout(() => {
        if (callRef.current?.id === info.id && phaseRef.current === "connecting") {
          void finishCall(info.id, "ended");
          endLocally("Connexion impossible");
        }
      }, 30_000),
    );
  }, [connect, endLocally, keepAwake, send, setPhase, supabase]);

  useEffect(() => {
    acceptRef.current = accept;
  }, [accept]);

  /** Refuser. */
  const decline = useCallback(() => {
    const info = callRef.current;
    if (!info || phaseRef.current !== "incoming") return;
    void finishCall(info.id, "declined");
    endLocally("Appel refusé");
  }, [endLocally]);

  /** `ageMs` : âge de l'appel calculé par le serveur (les horloges des téléphones peuvent être décalées). */
  const showIncoming = useCallback(
    (row: CallRow, ageMs = 0) => {
      if (!row.caller_id) return;
      const age = Math.max(0, ageMs);
      if (row.status !== "ringing" || age > RING_TIMEOUT_MS) return;
      if (callRef.current?.id === row.id && phaseRef.current !== "ended" && phaseRef.current !== "idle") return;
      if (phaseRef.current !== "idle" && phaseRef.current !== "ended") {
        // Déjà en ligne : l'appelant est informé que la ligne est occupée.
        if (callRef.current?.id !== row.id) void finishCall(row.id, "declined");
        return;
      }
      cleanup();
      setErrorMessage("");
      const info: CallInfo = { id: row.id, peerId: row.caller_id, kind: row.kind, role: "callee" };
      setCall(info);
      setPhase("incoming");
      timers.current.push(
        setTimeout(() => {
          if (callRef.current?.id === info.id && phaseRef.current === "incoming") endLocally("Appel manqué");
        }, RING_TIMEOUT_MS - age),
      );
    },
    [cleanup, endLocally, setCall, setPhase],
  );

  /** Cherche un appel entrant qui sonne (âge calculé par le serveur) et l'affiche. */
  const checkRinging = useCallback(async (): Promise<CallRow | null> => {
    const { data } = await supabase.rpc("my_ringing_call");
    const row = (data as (CallRow & { age_ms: number })[] | null)?.[0];
    if (!row) return null;
    showIncoming(row, row.age_ms);
    return row;
  }, [showIncoming, supabase]);

  // Écoute des appels entrants et des réponses à nos appels (filtrés par la sécurité RLS).
  useEffect(() => {
    let cancelled = false;
    const channel = supabase.channel(`calls:${userId}`);

    const onUpdate = (row: CallRow) => {
      const current = callRef.current;
      if (!current || current.id !== row.id) return;
      const ph = phaseRef.current;
      if (current.role === "caller") {
        if (row.status === "declined" && ph === "outgoing") endLocally("Appel refusé ou ligne occupée");
        if (row.status === "active" && ph === "outgoing") setPhase("connecting");
        if (row.status === "ended" && (ph === "connecting" || ph === "active")) endLocally("Appel terminé");
      } else {
        if (ph === "incoming" && row.status !== "ringing") {
          endLocally(row.status === "active" ? "Répondu sur un autre appareil" : "Appel manqué");
        }
        if (row.status === "ended" && (ph === "connecting" || ph === "active")) endLocally("Appel terminé");
      }
    };

    channel
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "calls", filter: `callee_id=eq.${userId}` },
        ({ new: row }) => showIncoming(row as CallRow),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "calls", filter: `callee_id=eq.${userId}` },
        ({ new: row }) => onUpdate(row as CallRow),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "calls", filter: `caller_id=eq.${userId}` },
        ({ new: row }) => onUpdate(row as CallRow),
      );

    void (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel.subscribe();
      // Ouverture depuis une notification : un appel sonne peut-être déjà.
      const params = new URLSearchParams(window.location.search);
      const fromNotification = params.get("appel");
      const ringing = await checkRinging();
      if (cancelled || !fromNotification) return;
      // Nettoie l'adresse (un rechargement ne doit pas redécrocher).
      params.delete("appel");
      params.delete("repondre");
      const rest = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
      if (ringing?.id === fromNotification) {
        if (answerRequested.current) void acceptRef.current?.();
        answerRequested.current = false;
      } else if (!ringing) {
        setErrorMessage("Cet appel est terminé : l’appelant a raccroché ou personne n’a répondu à temps.");
      }
    })();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [checkRinging, endLocally, setPhase, showIncoming, supabase, userId]);

  // Retour au premier plan : un appel a pu arriver pendant que l'application était en veille.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && (phaseRef.current === "idle" || phaseRef.current === "ended")) {
        void checkRinging();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [checkRinging]);

  // Actions depuis la notification (Décrocher / clic) quand l'application est déjà ouverte.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; callId?: string; answer?: boolean } | null;
      if (msg?.type === "fb-call-push") {
        if (phaseRef.current === "idle" || phaseRef.current === "ended") void checkRinging();
        return;
      }
      if (msg?.type !== "fb-call-action" || !msg.callId) return;
      event.ports?.[0]?.postMessage({ ok: true });
      void (async () => {
        if (callRef.current?.id !== msg.callId || phaseRef.current !== "incoming") {
          const ringing = await checkRinging();
          if (ringing?.id !== msg.callId) {
            if (callRef.current?.id !== msg.callId) {
              setErrorMessage("Cet appel est terminé : l’appelant a raccroché ou personne n’a répondu à temps.");
            }
            return;
          }
        }
        if (msg.answer) void acceptRef.current?.();
      })();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [checkRinging]);

  // Fermeture de l'onglet : on prévient l'autre personne.
  useEffect(() => {
    const onHide = () => {
      if (phaseRef.current === "connecting" || phaseRef.current === "active") send("hangup");
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [send]);

  useEffect(() => cleanup, [cleanup]);

  const toggleMic = useCallback(() => {
    const track = localRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicOn(track.enabled);
  }, []);

  const toggleCam = useCallback(() => {
    const track = localRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCamOn(track.enabled);
  }, []);

  const flipCamera = useCallback(async () => {
    const pc = pcRef.current;
    const stream = localRef.current;
    if (!pc || !stream) return;
    const next = facing === "user" ? "environment" : "user";
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: next, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const newTrack = fresh.getVideoTracks()[0]!;
      newTrack.enabled = camOn;
      const sender = pc.getSenders().find((s) => s.track?.kind === "video");
      await sender?.replaceTrack(newTrack);
      stream.getVideoTracks().forEach((t) => {
        t.stop();
        stream.removeTrack(t);
      });
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacing(next);
    } catch {
      setErrorMessage("Impossible de changer de caméra.");
    }
  }, [camOn, facing]);

  const peerName = call ? (names.get(call.peerId) ?? "Un membre") : "";

  return (
    <CallContext value={{ startCall, busy: phase !== "idle" && phase !== "ended" }}>
      {children}
      <Ringer mode={phase === "incoming" ? "incoming" : phase === "outgoing" ? "outgoing" : null} />
      {errorMessage && phase === "idle" && (
        <div
          role="alert"
          className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md rounded-2xl bg-red-600 p-4 text-sm text-white shadow-lg"
        >
          <p>{errorMessage}</p>
          <button onClick={() => setErrorMessage("")} className="mt-2 font-semibold underline">
            Fermer
          </button>
        </div>
      )}
      {call && phase !== "idle" && (
        <CallScreen
          phase={phase}
          kind={call.kind}
          role={call.role}
          peerId={call.peerId}
          peerName={peerName}
          localStream={localStream}
          remoteStream={remoteStream}
          startedAt={startedAt}
          reconnecting={reconnecting}
          endMessage={endMessage}
          notice={notice}
          micOn={micOn}
          camOn={camOn}
          onAccept={accept}
          onDecline={decline}
          onHangUp={hangUp}
          onToggleMic={toggleMic}
          onToggleCam={toggleCam}
          onFlip={flipCamera}
        />
      )}
    </CallContext>
  );
}
