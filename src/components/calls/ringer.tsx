"use client";

import { useEffect } from "react";

/**
 * Sonnerie générée par le navigateur (aucun fichier à télécharger).
 * « incoming » : sonnerie + vibration ; « outgoing » : tonalité d'attente discrète.
 */
export function Ringer({ mode }: { mode: "incoming" | "outgoing" | null }) {
  useEffect(() => {
    if (!mode) return;
    type AudioContextCtor = typeof AudioContext;
    const Ctor: AudioContextCtor | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    let ctx: AudioContext | null = null;
    try {
      ctx = Ctor ? new Ctor() : null;
      void ctx?.resume();
    } catch {
      ctx = null;
    }

    const beep = (freq: number, start: number, duration: number, volume: number) => {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, ctx.currentTime + start);
      gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + start + 0.02);
      gain.gain.setValueAtTime(volume, ctx.currentTime + start + duration - 0.05);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + start + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + duration);
    };

    const ring = () => {
      if (mode === "incoming") {
        beep(880, 0, 0.35, 0.25);
        beep(660, 0.4, 0.35, 0.25);
        beep(880, 0.8, 0.35, 0.25);
        // Le navigateur n'autorise la vibration qu'après un premier geste de l'utilisateur.
        if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.([400, 200, 400]);
      } else {
        beep(440, 0, 1, 0.06);
      }
    };
    ring();
    const id = setInterval(ring, mode === "incoming" ? 2500 : 3000);
    return () => {
      clearInterval(id);
      if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(0);
      void ctx?.close().catch(() => {});
    };
  }, [mode]);
  return null;
}
