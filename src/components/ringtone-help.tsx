"use client";

import { useSyncExternalStore } from "react";
import { isNativeApp } from "@/lib/native";

type Platform = "android" | "ios" | "other";

function detect(): Platform | null {
  // Application Android : la sonnerie est gérée par l'application elle-même.
  if (isNativeApp()) return null;
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return "other";
}

const subscribe = () => () => {};

/** Réglages du téléphone qui rendent la sonnerie d'appel plus forte et plus visible. */
export function RingtoneHelp() {
  const platform = useSyncExternalStore<Platform | null>(subscribe, detect, () => null);
  if (!platform) return null;
  return (
    <details className="mt-4 rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-700">
      <summary className="cursor-pointer font-medium text-stone-900">🔔 Régler la sonnerie des appels</summary>
      {platform !== "ios" && (
        <div className="mt-2 space-y-2">
          <p className="font-medium">Sur Android :</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              Ouvrez <b>Paramètres → Applications → Family Barry → Notifications</b> (si Family Barry n’y est pas :
              <b> Chrome → Notifications → family-barry-kohl.vercel.app</b>).
            </li>
            <li>
              Activez <b>« Afficher en pop-up »</b> (ou « Afficher sur l’écran ») et <b>« Écran de verrouillage »</b>.
            </li>
            <li>
              Dans <b>Son</b>, choisissez une sonnerie longue (une sonnerie de téléphone si votre appareil le propose).
            </li>
            <li>
              Dans <b>Paramètres → Applications → Chrome → Batterie</b>, choisissez <b>« Sans restriction »</b> pour que
              les appels arrivent même quand le téléphone est en veille.
            </li>
            <li>Vérifiez que le mode « Ne pas déranger » est désactivé.</li>
          </ol>
        </div>
      )}
      {platform !== "android" && (
        <div className="mt-2 space-y-2">
          <p className="font-medium">Sur iPhone :</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Family Barry doit être ouvert depuis l’icône de l’écran d’accueil (iOS 16.4 ou plus récent).</li>
            <li>
              Ouvrez <b>Réglages → Notifications → Family Barry</b> : activez <b>Sons</b>, l’<b>écran verrouillé</b>, et
              choisissez le style de bannière <b>« Persistant »</b>.
            </li>
            <li>Désactivez le mode Silencieux (bouton sur le côté) et les modes Concentration.</li>
          </ol>
          <p className="text-stone-500">
            Sur iPhone, une application web ne peut pas choisir sa sonnerie : c’est le son de notification habituel.
          </p>
        </div>
      )}
      <p className="mt-2 text-stone-500">
        Pendant un appel, Family Barry renvoie la notification toutes les 8 secondes : le téléphone sonne plusieurs fois
        jusqu’à ce que vous décrochiez.
      </p>
    </details>
  );
}
