"use client";

import { useEffect, useState } from "react";
import { deletePushSubscription, savePushSubscription } from "@/lib/push-actions";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Bouton « Activer les notifications » (appels et messages) pour cet appareil. */
export function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!supported || !PUBLIC_KEY) {
        setState(isIos && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })();
  }, []);

  async function enable() {
    setBusy(true);
    setError("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(PUBLIC_KEY!),
        }));
      const result = await savePushSubscription(sub.toJSON() as Parameters<typeof savePushSubscription>[0]);
      if (result.error) throw new Error(result.error);
      setState("on");
    } catch {
      setError("Activation impossible sur cet appareil.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await deletePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") return null;
  if (compact && state === "on") return null;

  const box = compact ? "card border-brand-200 bg-brand-50" : "";
  return (
    <div className={box}>
      {state === "on" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-emerald-700">🔔 Notifications activées sur cet appareil.</p>
          <button onClick={disable} disabled={busy} className="btn-secondary py-1 text-xs">
            Désactiver
          </button>
        </div>
      )}
      {state === "off" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-700">
            🔔 Soyez prévenu des appels et des messages, même quand l’application est fermée.
          </p>
          <button onClick={enable} disabled={busy} className="btn-primary">
            {busy ? "Activation…" : "Activer les notifications"}
          </button>
        </div>
      )}
      {state === "denied" && (
        <p className="text-sm text-stone-700">
          🔕 Les notifications sont bloquées. Autorisez-les dans les réglages du navigateur pour ce site.
        </p>
      )}
      {state === "ios-install" && (
        <p className="text-sm text-stone-700">
          📲 Sur iPhone, ajoutez d’abord Family Barry à l’écran d’accueil (bouton Partager, puis « Sur l’écran
          d’accueil »), ouvrez-la depuis l’icône, puis activez les notifications.
        </p>
      )}
      {state === "unsupported" && !compact && (
        <p className="text-sm text-stone-500">Ce navigateur ne permet pas les notifications.</p>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

/** Enregistre le service worker dès l'ouverture (nécessaire pour l'installation sur l'écran d'accueil). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
