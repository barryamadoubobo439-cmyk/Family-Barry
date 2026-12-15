"use client";

import { useEffect, useRef, useState } from "react";
import { BARS, flatPeaks, peaksFromAudio } from "./media";
import { PauseIcon, PlayIcon } from "./icons";

/** Un seul message vocal joue à la fois. */
let active: HTMLAudioElement | null = null;
const computed = new Map<string, number[]>();
const SPEEDS = [1, 1.5, 2] as const;

export function fmtDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Barres d'ondes sonores ; la partie déjà écoutée est colorée. */
export function Waveform({
  peaks,
  progress,
  mine,
  className = "",
}: {
  peaks: number[];
  progress: number;
  mine: boolean;
  className?: string;
}) {
  const played = mine ? "bg-white" : "bg-brand-600";
  const rest = mine ? "bg-white/40" : "bg-stone-300";
  return (
    <div className={`flex h-8 items-center gap-[2px] ${className}`} aria-hidden>
      {peaks.map((p, i) => (
        <span
          key={i}
          className={`w-[3px] shrink-0 rounded-full transition-colors duration-150 ${(i + 0.5) / peaks.length <= progress ? played : rest}`}
          style={{ height: `${Math.max(12, p)}%` }}
        />
      ))}
    </div>
  );
}

export function VoiceMessage({
  id,
  src,
  durationMs,
  peaks: savedPeaks,
  mine,
}: {
  id: string;
  src: string | null;
  durationMs: number;
  peaks: number[] | null;
  mine: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [started, setStarted] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [failed, setFailed] = useState(false);
  const [fileSeconds, setFileSeconds] = useState(0);
  const [peaks, setPeaks] = useState<number[] | null>(() => savedPeaks ?? computed.get(id) ?? null);
  const pendingSeek = useRef<number | null>(null);

  const total = () => {
    const el = audio.current;
    return el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationMs / 1000;
  };

  // Ondes sonores des anciens messages : calculées une fois, quand le message devient visible.
  useEffect(() => {
    if (peaks || !src || !box.current) return;
    let stop = false;
    const io = new IntersectionObserver(async ([entry]) => {
      if (!entry?.isIntersecting) return;
      io.disconnect();
      try {
        const res = await fetch(src);
        const buf = await res.arrayBuffer();
        const result = await peaksFromAudio(buf);
        if (!stop && result.length) {
          computed.set(id, result);
          setPeaks(result);
        }
      } catch {}
    });
    io.observe(box.current);
    return () => {
      stop = true;
      io.disconnect();
    };
  }, [id, peaks, src]);

  // Progression fluide pendant la lecture.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => {
      const el = audio.current;
      if (el) setProgress(Math.min(1, el.currentTime / total()));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(
    () => () => {
      if (active === audio.current) active = null;
    },
    [],
  );

  if (!src || failed) {
    return <span className="text-sm italic opacity-80">🎙️ Message vocal indisponible</span>;
  }

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (active && active !== el) active.pause();
    active = el;
    el.playbackRate = speed;
    setStarted(true);
    setLoading(true);
    void el.play().catch((e: unknown) => {
      setLoading(false);
      if ((e as { name?: string })?.name !== "AbortError") setFailed(true);
    });
  };

  const seekTo = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setProgress(frac);
    setStarted(true);
    const el = audio.current;
    if (el && el.readyState >= 1) el.currentTime = frac * total();
    else pendingSeek.current = frac;
  };

  const bars = peaks ?? flatPeaks(id, BARS);
  const totalMs = durationMs || fileSeconds * 1000;
  const shown = started ? progress * totalMs : totalMs;

  return (
    <div className="flex w-[15.5rem] max-w-full items-center gap-2.5 py-0.5">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Mettre en pause" : "Écouter le message vocal"}
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition active:scale-90 ${
          mine ? "bg-white text-brand-700" : "bg-brand-600 text-white"
        }`}
      >
        {playing ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="ml-0.5 h-5 w-5" />}
        {loading && (
          <span
            aria-hidden
            className={`absolute inset-0 animate-spin rounded-full border-2 border-transparent ${mine ? "border-t-brand-600" : "border-t-white"}`}
          />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div
          ref={box}
          role="slider"
          tabIndex={0}
          aria-label="Position de lecture"
          aria-valuemin={0}
          aria-valuemax={Math.round(durationMs / 1000)}
          aria-valuenow={Math.round((progress * durationMs) / 1000)}
          aria-valuetext={fmtDuration(progress * durationMs)}
          className="relative cursor-pointer touch-none py-1"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            seekTo(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) seekTo(e.clientX);
          }}
          onKeyDown={(e) => {
            const el = audio.current;
            if (!el || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
            e.preventDefault();
            el.currentTime = Math.min(total(), Math.max(0, el.currentTime + (e.key === "ArrowRight" ? 5 : -5)));
            setProgress(el.currentTime / total());
          }}
        >
          <Waveform peaks={bars} progress={progress} mine={mine} />
          <span
            aria-hidden
            className={`pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full shadow transition-opacity ${
              mine ? "bg-white" : "bg-brand-600"
            } ${started ? "opacity-100" : "opacity-0"}`}
            style={{ left: `${progress * 100}%` }}
          />
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[11px] leading-none tabular-nums opacity-80">
          <span>{fmtDuration(shown)}</span>
          {started && (
            <button
              type="button"
              onClick={() => {
                const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
                setSpeed(next);
                if (audio.current) audio.current.playbackRate = next;
              }}
              aria-label={`Vitesse de lecture : ${speed} fois`}
              className={`rounded-full px-1.5 py-0.5 font-semibold ${mine ? "bg-white/25" : "bg-stone-200 text-stone-700"}`}
            >
              {String(speed).replace(".", ",")}×
            </button>
          )}
        </div>
      </div>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPlaying={() => setLoading(false)}
        onWaiting={() => setLoading(true)}
        onPause={() => {
          setPlaying(false);
          setLoading(false);
        }}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setFileSeconds(e.currentTarget.duration);
          if (pendingSeek.current !== null) {
            e.currentTarget.currentTime = pendingSeek.current * total();
            pendingSeek.current = null;
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setStarted(false);
          if (audio.current) audio.current.currentTime = 0;
        }}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
