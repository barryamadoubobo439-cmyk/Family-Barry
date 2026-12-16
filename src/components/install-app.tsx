"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Logo } from "@/components/logo";
import { isNativeApp } from "@/lib/native";

/**
 * Bouton « Télécharger l'application » :
 * - Android / ordinateur (Chrome, Edge, Samsung Internet) : lance directement l'installation ;
 * - iPhone / iPad : guide « Partager → Sur l'écran d'accueil » ;
 * - sinon (Firefox, application WhatsApp ou Facebook…) : instructions adaptées.
 * Le bouton disparaît quand Family Barry est déjà ouverte comme une application.
 */

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __fbInstallPrompt?: InstallPromptEvent | null;
  }
}

type Device =
  | "ios-safari"
  | "ios-other"
  | "android"
  | "android-samsung"
  | "android-firefox"
  | "in-app"
  | "desktop";

function detectDevice(): Device {
  const ua = navigator.userAgent;
  const ios =
    /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (/FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Snapchat|musical_ly|TikTok|; wv\)/.test(ua)) return "in-app";
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) ? "ios-other" : "ios-safari";
  if (/Android/.test(ua)) {
    if (/SamsungBrowser/.test(ua)) return "android-samsung";
    if (/Firefox/.test(ua)) return "android-firefox";
    return "android";
  }
  return "desktop";
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// Petit magasin partagé : l'invitation d'installation et l'état « installée ».
const listeners = new Set<() => void>();
let installedNow = false;
function subscribe(cb: () => void) {
  listeners.add(cb);
  const notify = () => listeners.forEach((l) => l());
  const onInstalled = () => {
    installedNow = true;
    window.__fbInstallPrompt = null;
    notify();
  };
  window.addEventListener("fb-install-ready", notify);
  window.addEventListener("appinstalled", onInstalled);
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", notify);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("fb-install-ready", notify);
    window.removeEventListener("appinstalled", onInstalled);
    mq.removeEventListener("change", notify);
  };
}
type Snapshot = "server" | "standalone" | "installed" | "prompt" | "manual";
function getSnapshot(): Snapshot {
  // Dans l'application Android native, Family Barry est déjà installée.
  if (isStandalone() || isNativeApp()) return "standalone";
  if (installedNow) return "installed";
  return window.__fbInstallPrompt ? "prompt" : "manual";
}

export function useInstallApp() {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => "server" as Snapshot);
  const [guide, setGuide] = useState<Device | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    // Le service worker (notifications) fait aussi partie des critères d'installation de certains navigateurs.
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const install = useCallback(async () => {
    setMessage(null);
    const prompt = window.__fbInstallPrompt;
    if (prompt) {
      try {
        await prompt.prompt();
        const { outcome } = await prompt.userChoice;
        window.__fbInstallPrompt = null;
        listeners.forEach((l) => l());
        if (outcome === "accepted") {
          setMessage("C'est fait ! Family Barry s'installe sur votre téléphone. Ouvrez-la depuis votre écran d'accueil.");
          return;
        }
        return; // L'utilisateur a choisi « Annuler » : on ne force rien.
      } catch {
        window.__fbInstallPrompt = null;
      }
    }
    setGuide(detectDevice());
  }, []);

  return { state, install, guide, closeGuide: () => setGuide(null), message, clearMessage: () => setMessage(null) };
}

const DownloadIcon = ({ className = "h-6 w-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 21h14" />
  </svg>
);

type Variant = "hero" | "nav" | "tile" | "banner";

export function InstallAppButton({ variant = "hero" }: { variant?: Variant }) {
  const { state, install, guide, closeGuide, message, clearMessage } = useInstallApp();

  // Déjà ouverte comme une application : rien à proposer.
  if (state === "standalone") return null;
  if (state === "installed" && variant !== "hero") return null;

  const label = "Télécharger l'application";
  let button;
  if (variant === "nav") {
    button = (
      <button
        type="button"
        onClick={install}
        className="bg-aurora flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(106,62,240,0.8)] transition hover:brightness-110 active:scale-[0.98]"
      >
        <DownloadIcon className="h-5 w-5" />
        {label}
      </button>
    );
  } else if (variant === "tile") {
    button = (
      <button
        type="button"
        onClick={install}
        className="bg-aurora aurora-animated flex w-full items-center gap-4 rounded-3xl p-5 text-left text-white shadow-[var(--shadow-pop)] transition active:scale-[0.99]"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/20">
          <DownloadIcon className="h-7 w-7" />
        </span>
        <span>
          <span className="block text-lg font-bold">{label}</span>
          <span className="block text-sm text-white/90">Mettre Family Barry sur votre téléphone</span>
        </span>
      </button>
    );
  } else if (variant === "banner") {
    button = (
      <div className="fb-night bg-aurora aurora-animated flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl p-4 text-white shadow-[var(--shadow-pop)]">
        <Logo className="h-12 w-12 shrink-0 rounded-xl ring-2 ring-white/40" />
        <div className="min-w-0 flex-1 basis-48">
          <p className="font-bold">Installez Family Barry</p>
          <p className="text-sm text-white/90">Une icône sur votre téléphone, comme une vraie application.</p>
        </div>
        <button
          type="button"
          onClick={install}
          className="flex shrink-0 grow items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-brand-700 shadow-sm transition hover:bg-brand-50 active:scale-95 sm:grow-0"
        >
          <DownloadIcon className="h-5 w-5" />
          Installer
        </button>
      </div>
    );
  } else {
    button = (
      <button
        type="button"
        onClick={install}
        className="bg-aurora inline-flex items-center justify-center gap-3 rounded-2xl px-7 py-4 text-lg font-bold text-white shadow-[var(--shadow-pop)] transition hover:brightness-110 active:scale-[0.98]"
      >
        <DownloadIcon className="h-6 w-6" />
        {label}
      </button>
    );
  }

  return (
    <>
      {button}
      {message ? (
        <p role="status" className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {message}{" "}
          <button type="button" onClick={clearMessage} className="font-semibold underline">
            OK
          </button>
        </p>
      ) : null}
      {guide ? <InstallGuide device={guide} onClose={closeGuide} /> : null}
    </>
  );
}

/* ---------- Guide pas à pas ---------- */

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="#0a84ff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="inline h-6 w-6 align-[-6px]" aria-label="Partager">
    <path d="M12 3v12" />
    <path d="m8 7 4-4 4 4" />
    <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);
const AddSquareIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="inline h-6 w-6 align-[-6px]" aria-hidden>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);
const Key = ({ children }: { children: React.ReactNode }) => (
  <span className="mx-0.5 inline-flex items-center rounded-lg border border-stone-300 bg-stone-50 px-2 py-0.5 font-semibold text-stone-800">
    {children}
  </span>
);

function steps(device: Device): { title: string; steps: React.ReactNode[]; note?: React.ReactNode; copy?: boolean } {
  switch (device) {
    case "ios-safari":
      return {
        title: "Installer sur iPhone",
        steps: [
          <>Touchez le bouton <b>Partager</b> <ShareIcon /> en bas de l&apos;écran. <span className="text-stone-500">(S&apos;il n&apos;est pas visible, touchez d&apos;abord <Key>⋯</Key>.)</span></>,
          <>Faites défiler et touchez <Key><AddSquareIcon />&nbsp;Sur l&apos;écran d&apos;accueil</Key>.</>,
          <>Touchez <Key>Ajouter</Key> en haut à droite.</>,
        ],
        note: <>L&apos;icône <b>Family Barry</b> apparaît sur votre écran d&apos;accueil. Ouvrez-la toujours depuis cette icône.</>,
      };
    case "ios-other":
      return {
        title: "Installer sur iPhone",
        steps: [
          <>Touchez le bouton <b>Partager</b> <ShareIcon /> dans la barre d&apos;adresse (en haut ou en bas).</>,
          <>Touchez <Key><AddSquareIcon />&nbsp;Sur l&apos;écran d&apos;accueil</Key>.</>,
          <>Touchez <Key>Ajouter</Key>.</>,
        ],
        note: <>Si l&apos;option n&apos;apparaît pas, copiez le lien ci-dessous et ouvrez-le dans <b>Safari</b>.</>,
        copy: true,
      };
    case "android-samsung":
      return {
        title: "Installer sur Android",
        steps: [
          <>Touchez le menu <Key>≡</Key> en bas à droite.</>,
          <>Touchez <Key>Ajouter la page à</Key> puis <Key>Écran d&apos;accueil</Key>.</>,
          <>Confirmez avec <Key>Ajouter</Key>.</>,
        ],
        note: <>L&apos;icône <b>Family Barry</b> apparaît sur votre écran d&apos;accueil.</>,
      };
    case "android-firefox":
      return {
        title: "Installer sur Android",
        steps: [
          <>Touchez le menu <Key>⋮</Key>.</>,
          <>Touchez <Key>Installer</Key> ou <Key>Ajouter à l&apos;écran d&apos;accueil</Key>.</>,
          <>Confirmez avec <Key>Ajouter</Key>.</>,
        ],
        note: <>Pour la meilleure expérience, vous pouvez aussi ouvrir Family Barry dans <b>Chrome</b>.</>,
      };
    case "android":
      return {
        title: "Installer sur Android",
        steps: [
          <>Touchez le menu <Key>⋮</Key> en haut à droite de Chrome.</>,
          <>Touchez <Key>Installer l&apos;application</Key> ou <Key>Ajouter à l&apos;écran d&apos;accueil</Key>.</>,
          <>Confirmez avec <Key>Installer</Key>.</>,
        ],
        note: <>L&apos;icône <b>Family Barry</b> apparaît avec vos autres applications.</>,
      };
    case "in-app":
      return {
        title: "Ouvrez d'abord le navigateur",
        steps: [
          <>Vous êtes dans une application (WhatsApp, Facebook…) qui ne permet pas l&apos;installation.</>,
          <>Touchez <Key>⋮</Key> ou <Key>⋯</Key> en haut, puis <Key>Ouvrir dans le navigateur</Key> (ou <Key>Ouvrir dans Safari</Key> / <Key>Chrome</Key>).</>,
          <>Dans le navigateur, touchez à nouveau <b>« Télécharger l&apos;application »</b>.</>,
        ],
        note: <>Vous pouvez aussi copier le lien et le coller dans Chrome (Android) ou Safari (iPhone).</>,
        copy: true,
      };
    default:
      return {
        title: "Installer Family Barry",
        steps: [
          <>Sur ordinateur (Chrome ou Edge) : cliquez sur l&apos;icône d&apos;installation <Key>⊕</Key> à droite de la barre d&apos;adresse, ou menu <Key>⋮</Key> → <Key>Installer Family Barry</Key>.</>,
          <>Sur téléphone : ouvrez ce lien dans <b>Chrome</b> (Android) ou <b>Safari</b> (iPhone), puis touchez <b>« Télécharger l&apos;application »</b>.</>,
        ],
        copy: true,
      };
  }
}

function InstallGuide({ device, onClose }: { device: Device; onClose: () => void }) {
  const content = steps(device);
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt("Copiez ce lien :", link);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <div className="mb-5 flex items-center gap-3">
          <Logo className="h-12 w-12 rounded-xl" />
          <div className="min-w-0 flex-1">
            <h2 id="install-guide-title" className="text-lg font-bold">
              {content.title}
            </h2>
            <p className="text-sm text-stone-500">3 gestes, c&apos;est tout.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-full p-2 text-2xl leading-none text-stone-400 hover:bg-stone-100">
            ×
          </button>
        </div>

        <ol className="space-y-4">
          {content.steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-base leading-relaxed">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>

        {content.note ? <p className="mt-5 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">{content.note}</p> : null}

        {content.copy ? (
          <button type="button" onClick={copy} className="btn-secondary mt-4 w-full py-3">
            {copied ? "✅ Lien copié" : "📋 Copier le lien de Family Barry"}
          </button>
        ) : null}

        <button type="button" onClick={onClose} className="btn-primary mt-3 w-full py-3 text-base">
          J&apos;ai compris
        </button>
      </div>
    </div>
  );
}
