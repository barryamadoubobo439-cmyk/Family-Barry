"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Mises à jour de Family Barry.
 *
 * Chaque déploiement Vercel compile un identifiant de version (NEXT_PUBLIC_APP_VERSION) dans
 * l'application. Celle-ci compare régulièrement le sien à celui du serveur (/api/version) :
 * à l'ouverture, au retour au premier plan, toutes les 10 minutes, ou sur demande.
 * Installer = activer le dernier service worker puis recharger la page. Rien n'est effacé :
 * la session et les données de la famille sont sur le serveur (Supabase) et dans les cookies.
 */

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
export const APP_BUILT_AT = process.env.NEXT_PUBLIC_APP_BUILT_AT ?? "";

const PENDING_KEY = "fb-update-pending";
const CHECK_EVERY_MS = 10 * 60_000;
const MIN_GAP_MS = 60_000;

type Status = "idle" | "checking" | "uptodate" | "available" | "installing" | "installed" | "failed" | "offline";
type State = { status: Status; latest: string | null; latestBuiltAt: string | null; checkedAt: number | null; dismissed: boolean };

let state: State = { status: "idle", latest: null, latestBuiltAt: null, checkedAt: null, dismissed: false };
const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const SERVER_STATE = state;
export function useAppUpdate() {
  return useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
}

let inflight: Promise<Status> | null = null;

/** Interroge le serveur. `manual` : demandé par l'utilisateur (affiche aussi « à jour »). */
export function checkForUpdate(manual = false): Promise<Status> {
  if (inflight) return inflight;
  if (!manual && state.checkedAt && Date.now() - state.checkedAt < MIN_GAP_MS) return Promise.resolve(state.status);
  if (state.status === "installing") return Promise.resolve(state.status);
  if (manual) set({ status: "checking", dismissed: false });
  inflight = (async () => {
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { version?: string; builtAt?: string };
      if (!data.version) throw new Error("version");
      // Vérifie aussi si un nouveau service worker est en ligne.
      void navigator.serviceWorker?.getRegistration().then((reg) => reg?.update()).catch(() => {});
      const status: Status = data.version !== APP_VERSION ? "available" : "uptodate";
      const next: Status =
        status === "available" ? "available" : manual ? "uptodate" : state.status === "available" ? "idle" : state.status;
      set({
        status: next,
        latest: data.version,
        latestBuiltAt: data.builtAt ?? null,
        checkedAt: Date.now(),
      });
      return status;
    } catch {
      const status: Status = navigator.onLine === false ? "offline" : "failed";
      if (manual) set({ status, checkedAt: Date.now() });
      return status;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Installe la version en ligne : active le dernier service worker et recharge l'application. */
export async function installUpdate() {
  set({ status: "installing" });
  try {
    sessionStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ target: state.latest, from: APP_VERSION, attempt: readPending()?.attempt ?? 1 }),
    );
  } catch {}
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update().catch(() => {});
    reg?.waiting?.postMessage({ type: "SKIP_WAITING" });
  } catch {}
  window.location.reload();
}

function readPending(): { target: string | null; from: string; attempt: number } | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Après un rechargement de mise à jour : vérifie que la nouvelle version est réellement chargée. */
function verifyAfterReload() {
  const pending = readPending();
  if (!pending) return;
  if (APP_VERSION !== pending.from) {
    sessionStorage.removeItem(PENDING_KEY);
    set({ status: "installed", latest: APP_VERSION, checkedAt: Date.now() });
    return;
  }
  // Toujours l'ancienne version (page servie depuis un cache) : un seul nouvel essai, en forçant le réseau.
  if (pending.attempt < 2) {
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, attempt: pending.attempt + 1 }));
    } catch {}
    const url = new URL(window.location.href);
    url.searchParams.set("maj", String(Date.now()));
    window.location.replace(url.toString());
    return;
  }
  sessionStorage.removeItem(PENDING_KEY);
  set({ status: "failed", latest: pending.target });
}

/** Surveille les mises à jour et affiche le bandeau « Nouvelle version disponible ». */
export function UpdateWatcher() {
  const update = useAppUpdate();

  useEffect(() => {
    // Retire le paramètre technique ajouté lors d'un nouvel essai.
    const url = new URL(window.location.href);
    if (url.searchParams.has("maj")) {
      url.searchParams.delete("maj");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    verifyAfterReload();
    const first = setTimeout(() => void checkForUpdate(), 4000);
    const every = setInterval(() => void checkForUpdate(), CHECK_EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && void checkForUpdate();
    const onOnline = () => void checkForUpdate();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    // Un nouveau service worker vient d'être activé.
    const onController = () => void checkForUpdate();
    navigator.serviceWorker?.addEventListener("controllerchange", onController);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      navigator.serviceWorker?.removeEventListener("controllerchange", onController);
    };
  }, []);

  useEffect(() => {
    if (update.status !== "installed") return;
    const t = setTimeout(() => set({ status: "idle" }), 6000);
    return () => clearTimeout(t);
  }, [update.status]);

  if (update.status === "installed") {
    return (
      <div role="status" className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-md rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-medium text-white shadow-lg">
        ✓ Mise à jour installée. Vous utilisez la dernière version de Family Barry.
      </div>
    );
  }
  if ((update.status === "available" || update.status === "installing") && !update.dismissed) {
    return (
      <div
        role="alert"
        className="fixed inset-x-3 top-3 z-[45] mx-auto max-w-md rounded-2xl border border-brand-200 bg-white px-4 py-3 shadow-xl"
      >
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-2xl">
            ✨
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Nouvelle version disponible</p>
            <p className="text-xs text-stone-500">Vos données et votre famille sont conservées.</p>
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => set({ dismissed: true })} className="btn-secondary px-3 py-2 text-xs" disabled={update.status === "installing"}>
            Plus tard
          </button>
          <button type="button" onClick={() => void installUpdate()} className="btn-primary px-3 py-2 text-sm" disabled={update.status === "installing"}>
            {update.status === "installing" ? "Installation…" : "Installer la mise à jour"}
          </button>
        </div>
      </div>
    );
  }
  return null;
}

function formatBuilt(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
}

/** Section « Mises à jour » des paramètres : version installée et vérification manuelle. */
export function UpdateSettings() {
  const update = useAppUpdate();
  const built = formatBuilt(APP_BUILT_AT);
  const message: Partial<Record<Status, { text: string; tone: string }>> = {
    checking: { text: "Recherche d’une nouvelle version…", tone: "text-stone-600" },
    uptodate: { text: "✓ Vous avez la dernière version.", tone: "text-emerald-700" },
    installed: { text: "✓ Mise à jour installée. Vous avez la dernière version.", tone: "text-emerald-700" },
    offline: { text: "Pas de connexion internet : vérification impossible.", tone: "text-red-700" },
    failed: {
      text: update.latest && update.latest !== APP_VERSION
        ? "La mise à jour n’a pas pu être installée. Réessayez, ou fermez puis rouvrez l’application."
        : "Vérification impossible pour le moment. Réessayez.",
      tone: "text-red-700",
    },
  };
  const shown = message[update.status];

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-stone-500">Version installée</dt>
        <dd className="font-mono text-xs leading-5">{APP_VERSION}</dd>
        {built && (
          <>
            <dt className="text-stone-500">Publiée le</dt>
            <dd>{built}</dd>
          </>
        )}
      </dl>
      {update.status === "available" || update.status === "installing" ? (
        <div className="rounded-xl bg-brand-50 p-3">
          <p className="text-sm font-medium text-brand-900">
            Une nouvelle version est disponible{update.latestBuiltAt ? ` (publiée le ${formatBuilt(update.latestBuiltAt)})` : ""}.
          </p>
          <button type="button" onClick={() => void installUpdate()} disabled={update.status === "installing"} className="btn-primary mt-2 w-full">
            {update.status === "installing" ? "Installation…" : "Installer la mise à jour"}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => void checkForUpdate(true)} disabled={update.status === "checking"} className="btn-secondary w-full">
          {update.status === "checking" ? "Vérification…" : "Vérifier les mises à jour"}
        </button>
      )}
      {shown && <p role="status" className={`text-sm ${shown.tone}`}>{shown.text}</p>}
      <p className="text-xs text-stone-500">
        Family Barry vérifie aussi automatiquement à l’ouverture, au retour dans l’application et toutes les 10 minutes.
      </p>
    </div>
  );
}
