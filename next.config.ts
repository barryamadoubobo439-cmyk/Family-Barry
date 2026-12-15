import { existsSync } from "node:fs";
import type { NextConfig } from "next";

/**
 * Identifiant de cette version de l'application, différent à chaque déploiement Vercel
 * (même si le code ne change pas, par exemple après une modification des variables d'environnement).
 * Compilé à la fois dans le serveur (/api/version) et dans le navigateur : une différence signale
 * qu'une nouvelle version est en ligne.
 */
const builtAt = new Date().toISOString();
const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7) || "local";
const appVersion = `${commit}-${(process.env.VERCEL_DEPLOYMENT_ID ?? builtAt).replace(/[^A-Za-z0-9]/g, "").slice(-12)}`;

// Application Android : proposée au téléchargement seulement quand le fichier est publié.
const androidApk = existsSync("public/android/family-barry.apk") ? "/android/family-barry.apk" : "";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_ANDROID_APK: androidApk,
    NEXT_PUBLIC_APP_VERSION: appVersion,
    NEXT_PUBLIC_APP_BUILT_AT: builtAt,
    NEXT_PUBLIC_APP_COMMIT: commit,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        // Le service worker n'est jamais mis en cache : les mises à jour sont détectées immédiatement.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // Application Android : toujours la dernière version publiée.
        source: "/android/:file*",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Cache-Control", value: "no-cache, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
