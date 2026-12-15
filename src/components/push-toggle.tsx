"use client";

import { useEffect, useState } from "react";
import { deletePushSubscription, savePushSubscription, sendTestPush } from "@/lib/push-actions";
import { isNativeApp } from "@/lib/native";
import { NativeCallSetup, syncNativeToken } from "@/components/native-call-setup";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function registerWorker() {
  // updateViaCache « none » : le navigateur vérifie toujours la dernière version du service worker.
  return navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
}

function sameKey(sub: PushSubscription, key: string) {
  const current = sub.options?.applicationServerKey;
  if (!current) return true;
  const a = new Uint8Array(current);
  const b = urlBase64ToUint8Array(key);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Abonne cet appareil (ou renouvelle l'abonnement si la clé du serveur a changé) et l'enregistre. */
async function subscribeDevice(reg: ServiceWorkerRegistration) {
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, PUBLIC_KEY!)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(PUBLIC_KEY!),
  });
  const result = await savePushSubscription(sub.toJSON() as Parameters<typeof savePushSubscription>[0]);
  if (result.error) throw new Error(result.error);
  return sub;
}

/** Bouton « Activer les notifications » (appels et messages) pour cet appareil. */
export function PushToggle({ compact = false }: { compact?: boolean }) {
  const [native, setNative] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNative(isNativeApp());
  }, []);
  if (native) return <NativeCallSetup compact={compact} />;
  return <WebPushToggle compact={compact} />;
}

function WebPushToggle({ compact }: { compact: boolean }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState("");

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
      await registerWorker();
      const reg = await navigator.serviceWorker.ready;
      await subscribeDevice(reg);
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

  async function test() {
    setTesting(true);
    setTestResult("");
    try {
      const { sent, failures } = await sendTestPush();
      const failed = failures
        .map((f) => `${f.service} : refusé${f.status ? ` (${f.status})` : ""}${f.reason ? ` – ${f.reason}` : ""}`)
        .join(" · ");
      setTestResult(
        sent > 0
          ? `Notification envoyée à ${sent} appareil${sent > 1 ? "s" : ""}. Elle doit arriver dans quelques secondes.${failed ? ` Problème sur : ${failed}` : ""}`
          : failed
            ? `Envoi refusé : ${failed}. Désactivez puis réactivez les notifications, puis réessayez.`
            : "Aucun appareil n’a pu être joint. Désactivez puis réactivez les notifications.",
      );
    } catch {
      setTestResult("Échec de l’envoi. Réessayez.");
    } finally {
      setTesting(false);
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
          <div className="flex gap-2">
            <button onClick={test} disabled={testing} className="btn-secondary py-1 text-xs">
              {testing ? "Envoi…" : "Tester la sonnerie"}
            </button>
            <button onClick={disable} disabled={busy} className="btn-secondary py-1 text-xs">
              Désactiver
            </button>
          </div>
          {testResult && <p className="w-full text-sm text-stone-600">{testResult}</p>}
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

/**
 * Enregistre le service worker dès l'ouverture (installation sur l'écran d'accueil, notifications)
 * et resynchronise l'abonnement push de l'appareil s'il est autorisé (clé changée, abonnement perdu).
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    // Application Android : les appels passent par Firebase, on (ré)inscrit simplement ce téléphone.
    if (isNativeApp()) {
      void syncNativeToken().catch(() => {});
      return;
    }
    if (!("serviceWorker" in navigator)) return;
    void (async () => {
      try {
        await registerWorker();
        if (!PUBLIC_KEY || !("PushManager" in window) || !("Notification" in window)) return;
        if (Notification.permission !== "granted") return;
        const reg = await navigator.serviceWorker.ready;
        await subscribeDevice(reg);
      } catch {}
    })();
  }, []);
  return null;
}
