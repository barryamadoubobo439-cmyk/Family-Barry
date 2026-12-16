"use client";

import { useSyncExternalStore } from "react";
import { isNativeApp } from "@/lib/native";
import { Icon, IconBadge } from "@/components/icons";

const APK = process.env.NEXT_PUBLIC_ANDROID_APK;
const subscribe = () => () => {};
const isAndroidBrowser = () => /android/i.test(navigator.userAgent) && !isNativeApp();

/** Proposition d'installer l'application Android (vraie sonnerie et écran d'appel). */
export function AndroidAppCard() {
  const show = useSyncExternalStore(subscribe, isAndroidBrowser, () => false);
  if (!APK || !show) return null;
  return (
    <section className="card bg-aurora-soft border-brand-200" aria-labelledby="android-titre">
      <div className="mb-3 flex items-start gap-3">
        <IconBadge name="phone" tone="violet" />
        <div className="min-w-0">
          <h2 id="android-titre" className="section-title">
            Application Android Family Barry
          </h2>
          <p className="text-xs font-semibold text-brand-700">Version 2.0</p>
        </div>
      </div>
      <p className="mb-3 text-sm text-stone-700">
        Avec l’application Android, votre téléphone <b>sonne comme un vrai appel</b> et affiche l’écran d’appel, même
        verrouillé. Votre compte et votre famille restent les mêmes.
      </p>
      <a href={APK} download="family-barry.apk" className="btn-primary inline-flex">
        <Icon name="download" className="h-5 w-5" /> Télécharger l’application Android
      </a>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-stone-600">
        <li>Ouvrez le fichier téléchargé (« family-barry.apk »).</li>
        <li>Si Android le demande, autorisez l’installation depuis Chrome (« Sources inconnues »).</li>
        <li>Ouvrez Family Barry, connectez-vous, puis suivez les réglages d’appel du profil.</li>
        <li>Vous avez déjà l’application ? Installez simplement par-dessus : votre compte est conservé.</li>
      </ol>
    </section>
  );
}
