import "server-only";
import * as webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase/admin";
import { fcmEnabled, sendFcm } from "@/lib/fcm";

export type PushPayload = {
  title: string;
  body: string;
  /** Page ouverte au clic sur la notification. */
  url: string;
  /** Les notifications de même tag se remplacent. */
  tag?: string;
  /** Notification d'appel entrant : reste affichée, vibre plus longtemps, priorité haute. */
  call?: boolean;
  /** Appel à deux concerné : ajoute les boutons Décrocher / Refuser. */
  callId?: string;
  /** Durée de sonnerie restante (ms) : passé ce délai, la notification devient « Appel manqué ». */
  ringMs?: number;
  /** Appel audio ou vidéo (application Android : écran d'appel). */
  kind?: "audio" | "video";
  /** Nom de l'appelant (application Android : écran d'appel). */
  callerName?: string;
  /** Jeton permettant de refuser cet appel depuis l'écran d'appel du téléphone. */
  declineToken?: string;
  /** Appel terminé sans réponse : l'application Android arrête la sonnerie de cet appel. */
  endedCallId?: string;
  /** Sonnerie renvoyée (web) : inutile pour l'application Android, qui sonne en continu. */
  repeat?: boolean;
  /** Invitation à une réunion familiale : sonne comme un appel (bouton « Rejoindre »). */
  meetingId?: string;
};

/** Message Firebase (données uniquement, toutes en texte) pour l'application Android. */
function nativeData(p: PushPayload): Record<string, string> {
  const base = { title: p.title, body: p.body, url: p.url };
  if (p.callId) {
    return {
      ...base,
      type: "call",
      callId: p.callId,
      kind: p.kind ?? "audio",
      caller: p.callerName ?? "",
      ringMs: String(p.ringMs ?? 40000),
      declineToken: p.declineToken ?? "",
    };
  }
  // Réunion : même écran d'appel plein écran, « Décrocher » ouvre la réunion (url).
  if (p.meetingId) {
    return {
      ...base,
      type: "call",
      callId: p.meetingId,
      kind: p.kind ?? "video",
      caller: p.callerName ?? "",
      ringMs: String(p.ringMs ?? 40000),
      declineToken: "",
      meeting: "1",
      answerUrl: p.url,
    };
  }
  if (p.endedCallId) return { ...base, type: "call_end", callId: p.endedCallId };
  return { ...base, type: "message", tag: p.tag ?? "" };
}

type Target = { id: string; endpoint: string; p256dh: string; auth: string };

let configured: boolean | undefined;
function configure() {
  if (configured !== undefined) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  configured = Boolean(publicKey && privateKey);
  if (configured) {
    try {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT?.trim() || "https://family-barry-kohl.vercel.app",
        publicKey!,
        privateKey!,
      );
    } catch (error) {
      console.error("push: clés VAPID invalides", (error as Error).message);
      configured = false;
    }
  }
  return configured;
}

/** Les notifications push sont-elles configurées sur le serveur (clés VAPID) ? */
export function pushEnabled() {
  return configure() || fcmEnabled();
}

/**
 * Envoie une notification à tous les appareils des utilisateurs donnés (membres de la famille).
 * Lecture des abonnements : avec la clé secrète Supabase si elle est configurée, sinon avec `client`,
 * le client Supabase de l'utilisateur connecté (fonction push_targets, limitée à sa famille).
 * Ne lève jamais d'erreur. Renvoie le nombre d'appareils joints.
 */
export async function sendPush(userIds: string[], payload: PushPayload, client?: SupabaseClient): Promise<number> {
  return (await sendPushReport(userIds, payload, client)).sent;
}

export type PushFailure = { service: string; status: number | null; reason: string };
export type PushReport = { sent: number; failures: PushFailure[] };

/** Service de notification d'un abonnement, en clair (pour les messages et le journal). */
function serviceOf(endpoint: string) {
  const host = (() => {
    try {
      return new URL(endpoint).host;
    } catch {
      return "";
    }
  })();
  if (host.endsWith("push.apple.com")) return "iPhone / Apple";
  if (host.endsWith("googleapis.com")) return "Android / Chrome";
  if (host.includes("mozilla")) return "Firefox";
  if (host.includes("windows") || host.includes("microsoft")) return "Edge / Windows";
  return host || "inconnu";
}

/** Comme sendPush, avec le détail des échecs par appareil. */
export async function sendPushReport(userIds: string[], payload: PushPayload, client?: SupabaseClient): Promise<PushReport> {
  const report: PushReport = { sent: 0, failures: [] };
  const web = configure();
  if ((!web && !fcmEnabled()) || userIds.length === 0) return report;
  const admin = getAdminClient();
  const db = admin ?? client;
  if (!db) return report;
  try {
    const { data, error } = !web
      ? { data: [], error: null }
      : admin
        ? await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds)
        : await db.rpc("push_targets", { p_user_ids: userIds });
    if (error) console.error("push: lecture des abonnements impossible", error.message);
    const subs = (error ? [] : (data ?? [])) as Target[];
    const results = await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(payload),
            { TTL: payload.call ? 45 : 3600, urgency: payload.call ? "high" : "normal", topic: topicOf(payload.tag) },
          );
          return true;
        } catch (error) {
          const err = error as { statusCode?: number; body?: string; message?: string };
          const status = err.statusCode ?? null;
          const service = serviceOf(sub.endpoint);
          const reason = String(err.body || err.message || "").replace(/\s+/g, " ").slice(0, 200);
          // Abonnement expiré ou révoqué : on le supprime.
          if (status === 404 || status === 410) {
            if (admin) await admin.from("push_subscriptions").delete().eq("id", sub.id);
            else await db.rpc("push_forget", { p_id: sub.id });
          } else {
            console.error("push: envoi refusé", status, service, reason);
          }
          report.failures.push({ service, status, reason });
          return false;
        }
      }),
    );
    report.sent = results.filter((r) => r.status === "fulfilled" && r.value).length;
    if (!payload.repeat) report.sent += await sendNative(userIds, payload, db, Boolean(admin), report);
    return report;
  } catch (error) {
    // Une notification ratée ne doit jamais bloquer l'application.
    console.error("push: erreur", (error as Error).message);
    return report;
  }
}

/** Application Android native (Firebase). Renvoie le nombre de téléphones joints. */
async function sendNative(userIds: string[], payload: PushPayload, db: SupabaseClient, isAdmin: boolean, report: PushReport) {
  if (!fcmEnabled()) return 0;
  const { data, error } = isAdmin
    ? await db.from("native_push_tokens").select("id, token").in("user_id", userIds)
    : await db.rpc("native_targets", { p_user_ids: userIds });
  if (error) {
    console.error("fcm: lecture des appareils impossible", error.message);
    return 0;
  }
  const tokens = (data ?? []) as { id: string; token: string }[];
  const msg = nativeData(payload);
  const ttl = payload.callId || payload.meetingId ? Math.max(5, Math.round((payload.ringMs ?? 40000) / 1000)) : 3600;
  const results = await Promise.all(
    tokens.map(async (t) => {
      const r = await sendFcm(t.token, msg, ttl);
      if (r.ok) return true;
      if (r.unregistered) {
        if (isAdmin) await db.from("native_push_tokens").delete().eq("id", t.id);
        else await db.rpc("native_forget", { p_id: t.id });
      } else {
        console.error("fcm: envoi refusé", r.status, r.reason);
      }
      report.failures.push({ service: "Application Android", status: r.status || null, reason: r.reason });
      return false;
    }),
  );
  return results.filter(Boolean).length;
}

/** « Topic » Web Push : un message plus récent du même sujet remplace l'ancien encore en attente. */
function topicOf(tag?: string) {
  if (!tag) return undefined;
  const t = tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  return t || undefined;
}

/**
 * Envoi à une liste d'appareils déjà connue (alertes de sécurité : la base fournit elle-même les
 * appareils du compte concerné, sans session utilisateur). Ne lève jamais d'erreur.
 */
export async function sendPushToTargets(
  targets: { web?: Target[]; native?: { id: string; token: string }[] },
  payload: PushPayload,
): Promise<number> {
  let sent = 0;
  try {
    if (configure()) {
      const results = await Promise.allSettled(
        (targets.web ?? []).map((sub) =>
          webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(payload),
            { TTL: 86400, urgency: "high", topic: topicOf(payload.tag) },
          ),
        ),
      );
      sent += results.filter((r) => r.status === "fulfilled").length;
    }
    if (fcmEnabled()) {
      const msg = nativeData(payload);
      const results = await Promise.all((targets.native ?? []).map((t) => sendFcm(t.token, msg, 86400)));
      sent += results.filter((r) => r.ok).length;
    }
  } catch (error) {
    console.error("push: alerte de sécurité non envoyée", (error as Error).message);
  }
  return sent;
}
