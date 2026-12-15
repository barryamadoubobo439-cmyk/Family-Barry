"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/client";
import { postVoiceMessage } from "@/app/(app)/messages/actions";

const MAX_SECONDS = 300;
const now = () => Date.now();
// Ordre de préférence : AAC/MP4 se lit partout (iPhone compris), puis Opus/WebM.
const MIME_TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  return MIME_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
}

function extensionFor(mime: string) {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

type State = "idle" | "recording" | "sending";

/** Bouton micro : appuyer pour enregistrer, puis envoyer ou annuler. */
export function VoiceRecorder({ familyId, userId }: { familyId: string; userId: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const cancelled = useRef(false);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      cancelled.current = true;
      if (tick.current) clearInterval(tick.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );

  async function start() {
    setError("");
    const mime = pickMimeType();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) {
      setError("L’enregistrement vocal n’est pas disponible sur ce navigateur.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setError("Autorisez l’accès au micro pour enregistrer un message vocal.");
      return;
    }
    const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
    chunks.current = [];
    cancelled.current = false;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.current.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (tick.current) clearInterval(tick.current);
      if (cancelled.current) {
        setState("idle");
        return;
      }
      void upload(rec.mimeType || mime || "audio/webm", now() - startedAt.current);
    };
    recorder.current = rec;
    rec.start(1000);
    startedAt.current = now();
    setSeconds(0);
    setState("recording");
    tick.current = setInterval(() => {
      const s = Math.floor((now() - startedAt.current) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) rec.stop();
    }, 250);
  }

  function stop(send: boolean) {
    cancelled.current = !send;
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  async function upload(mime: string, durationMs: number) {
    if (durationMs < 700) {
      setState("idle");
      setError("Message trop court : maintenez l’enregistrement au moins une seconde.");
      return;
    }
    setState("sending");
    const baseType = mime.split(";")[0]!;
    const blob = new Blob(chunks.current, { type: baseType });
    const path = `${familyId}/${userId}/${crypto.randomUUID()}.${extensionFor(baseType)}`;
    const { error: uploadError } = await getBrowserClient()
      .storage.from("voice-messages")
      .upload(path, blob, { contentType: baseType === "audio/mp4" ? "audio/mp4" : baseType, upsert: false });
    if (uploadError) {
      setState("idle");
      setError("Envoi impossible. Vérifiez votre connexion et réessayez.");
      return;
    }
    const result = await postVoiceMessage(path, Math.round(durationMs));
    setState("idle");
    if (result?.error) setError(result.error);
    else router.refresh();
  }

  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  if (state === "recording") {
    return (
      <div
        className="absolute inset-0 z-10 flex items-center gap-2 rounded-2xl bg-white p-2"
        role="group"
        aria-label="Enregistrement en cours"
      >
        <button type="button" onClick={() => stop(false)} className="btn-icon h-10 w-10" aria-label="Annuler l’enregistrement">
          🗑️
        </button>
        <span className="flex flex-1 items-center gap-2 text-sm font-medium text-red-600">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" aria-hidden />
          Enregistrement… <span className="tabular-nums">{time}</span>
        </span>
        <button type="button" onClick={() => stop(true)} className="btn-primary" aria-label="Envoyer le message vocal">
          Envoyer
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={state === "sending"}
        aria-label="Enregistrer un message vocal"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-lg transition hover:bg-brand-200 disabled:opacity-60"
      >
        {state === "sending" ? "⏳" : "🎙️"}
      </button>
      {error && (
        <p role="alert" className="absolute -top-8 left-2 right-2 truncate rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </>
  );
}
