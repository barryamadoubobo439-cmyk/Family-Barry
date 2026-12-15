"use client";

import { useCallback, useEffect, useState } from "react";
import { nativeCalls, type NativeStatus } from "@/lib/native";
import { saveNativeToken } from "@/lib/push-actions";

/** Enregistre ce téléphone (jeton Firebase) pour recevoir les appels. Renvoie un message d'erreur éventuel. */
export async function syncNativeToken(): Promise<string> {
  const token = await nativeCalls.token();
  if (!token) return "Firebase n’est pas configuré dans cette version de l’application.";
  const result = await saveNativeToken(token);
  return result.error ?? "";
}

/** Réglages des appels dans l'application Android : permissions et état de l'inscription. */
export function NativeCallSetup({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<NativeStatus | null>(null);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const s = await nativeCalls.status();
      setStatus(s);
      if (s.firebase) {
        const err = await syncNativeToken();
        setError(err);
        setRegistered(!err);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    // Retour depuis les réglages Android : l'état a pu changer.
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  if (!status) return null;
  const allGood = status.firebase && registered && status.notifications && status.fullScreen && !status.batteryRestricted;
  if (compact && allGood) return null;

  const row = (ok: boolean, label: string, action?: () => void, actionLabel = "Autoriser") => (
    <li className="flex items-center justify-between gap-3">
      <span className="text-sm">
        {ok ? "✅" : "⚠️"} {label}
      </span>
      {!ok && action && (
        <button type="button" onClick={action} className="btn-secondary shrink-0 py-1 text-xs">
          {actionLabel}
        </button>
      )}
    </li>
  );

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-700">
        {allGood
          ? "📞 Ce téléphone sonne et affiche l’écran d’appel, même application fermée ou écran verrouillé."
          : "📞 Pour que ce téléphone sonne et affiche l’écran d’appel, complétez ces réglages :"}
      </p>
      <ul className="space-y-2">
        {row(status.firebase && registered, "Téléphone inscrit pour recevoir les appels", () => void refresh(), "Réessayer")}
        {row(status.notifications, "Notifications autorisées", async () => {
          const r = await nativeCalls.requestNotifications().catch(() => ({ granted: false }));
          if (!r.granted) await nativeCalls.openSettings("notifications").catch(() => {});
          void refresh();
        })}
        {row(status.fullScreen, "Écran d’appel en plein écran", () => void nativeCalls.openSettings("fullscreen").catch(() => {}))}
        {row(!status.batteryRestricted, "Batterie sans restriction (appels en veille)", () =>
          void nativeCalls.openSettings("battery").catch(() => {}),
        )}
      </ul>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!compact && <p className="text-xs text-stone-500">Application Android Family Barry {status.version}</p>}
    </div>
  );
}
