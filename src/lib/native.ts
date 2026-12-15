"use client";

/** Pont vers l'application Android native de Family Barry (Capacitor), quand la page y est ouverte. */
type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  isPluginAvailable?: (name: string) => boolean;
  nativePromise?: <T>(plugin: string, method: string, options?: Record<string, unknown>) => Promise<T>;
};

function cap(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/** La page est-elle affichée dans l'application Android Family Barry ? */
export function isNativeApp() {
  const c = cap();
  return Boolean(c?.isNativePlatform?.() && c.isPluginAvailable?.("FamilyCall"));
}

export type NativeStatus = {
  /** Notifications autorisées (Android 13+ demande la permission). */
  notifications: boolean;
  /** Écran d'appel en plein écran autorisé (Android 14+ : réglage « Notifications en plein écran »). */
  fullScreen: boolean;
  /** L'optimisation de batterie peut retarder les appels. */
  batteryRestricted: boolean;
  /** Firebase est configuré dans cette version de l'application. */
  firebase: boolean;
  version: string;
};

function call<T>(method: string, options: Record<string, unknown> = {}) {
  const c = cap();
  if (!c?.nativePromise) return Promise.reject(new Error("Application Android indisponible"));
  return c.nativePromise<T>("FamilyCall", method, options);
}

export const nativeCalls = {
  status: () => call<NativeStatus>("getStatus"),
  /** Jeton Firebase de ce téléphone (null si Firebase n'est pas configuré). */
  token: () => call<{ token: string | null }>("getToken").then((r) => r.token),
  requestNotifications: () => call<{ granted: boolean }>("requestNotifications"),
  /** Ouvre un écran de réglages Android : notifications, plein écran ou batterie. */
  openSettings: (kind: "notifications" | "fullscreen" | "battery") => call<void>("openSettings", { kind }),
};
