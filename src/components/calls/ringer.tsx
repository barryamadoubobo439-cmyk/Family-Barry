"use client";

import { useEffect, useState } from "react";
import { RINGTONE_URL } from "@/lib/ringtone";

/*
 * Sonnerie des appels dans l'application (Family Barry ouverte, ou ouverte depuis la notification).
 *
 * Les navigateurs (Chrome, Safari) refusent de jouer un son tant que la personne n'a pas touché
 * la page. Le lecteur est donc « déverrouillé » au premier geste (toucher, clic, touche), puis la
 * sonnerie peut démarrer seule à l'arrivée d'un appel. Si le son reste bloqué, un bouton
 * « Touchez pour entendre la sonnerie » s'affiche.
 */

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

let player: HTMLAudioElement | null = null;
let unlocked = false;
let ringing = false;

function getPlayer() {
  if (!player && typeof Audio !== "undefined") {
    player = new Audio(RINGTONE_URL);
    player.loop = true;
    player.preload = "auto";
  }
  return player;
}

/** iPhone : pendant la sonnerie, le son passe en mode « lecture » (comme une alarme). */
function setAudioSession(type: "playback" | "auto") {
  try {
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) session.type = type;
  } catch {}
}

/** Premier geste sur la page : autorise le lecteur à sonner plus tard sans nouveau geste. */
function unlock() {
  const p = getPlayer();
  if (!p || unlocked || ringing) return;
  p.muted = true;
  p.play()
    .then(() => {
      if (!ringing) {
        p.pause();
        p.currentTime = 0;
      }
      p.muted = false;
      unlocked = true;
    })
    .catch(() => {
      p.muted = false;
    });
}

const vibrateAllowed = () => navigator.userActivation?.hasBeenActive ?? true;

export function Ringer({ mode }: { mode: "incoming" | "outgoing" | null }) {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    getPlayer()?.load();
    const events = ["pointerdown", "touchend", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, unlock, { capture: true }));
  }, []);

  // Appel entrant : la sonnerie se répète jusqu'au décroché, au refus ou à l'annulation.
  useEffect(() => {
    if (mode !== "incoming") return;
    const p = getPlayer();
    ringing = true;
    setAudioSession("playback");
    if (p) {
      p.muted = false;
      p.volume = 1;
      p.currentTime = 0;
      p.play().then(
        () => setBlocked(false),
        () => setBlocked(true),
      );
    }
    const vibrate = () => vibrateAllowed() && navigator.vibrate?.([800, 400, 800]);
    vibrate();
    const id = setInterval(vibrate, 2500);
    return () => {
      // Arrêt immédiat.
      ringing = false;
      clearInterval(id);
      if (p) {
        p.pause();
        p.currentTime = 0;
      }
      setAudioSession("auto");
      if (vibrateAllowed()) navigator.vibrate?.(0);
      setBlocked(false);
    };
  }, [mode]);

  // Appel sortant : tonalité d'attente discrète, générée par le navigateur.
  useEffect(() => {
    if (mode !== "outgoing") return;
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
    const tone = () => {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      osc.frequency.value = 440;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.02);
      gain.gain.setValueAtTime(0.06, t + 0.95);
      gain.gain.linearRampToValueAtTime(0, t + 1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1);
    };
    tone();
    const id = setInterval(tone, 3000);
    return () => {
      clearInterval(id);
      void ctx?.close().catch(() => {});
    };
  }, [mode]);

  if (mode !== "incoming" || !blocked) return null;
  return (
    <button
      type="button"
      onClick={() => {
        const p = getPlayer();
        p?.play().then(
          () => setBlocked(false),
          () => {},
        );
      }}
      className="fixed inset-x-4 top-4 z-[80] mx-auto max-w-sm rounded-2xl bg-amber-400 px-4 py-3 text-center font-semibold text-stone-900 shadow-xl"
    >
      🔔 Touchez ici pour entendre la sonnerie
    </button>
  );
}
