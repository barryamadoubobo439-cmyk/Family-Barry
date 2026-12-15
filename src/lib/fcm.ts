import "server-only";
import { createSign } from "node:crypto";

/**
 * Firebase Cloud Messaging (API HTTP v1) : notifications de l'application Android native.
 * Configuration : variable FIREBASE_SERVICE_ACCOUNT = contenu JSON du compte de service Firebase
 * (ou ce contenu encodé en base64).
 */
type ServiceAccount = { project_id: string; client_email: string; private_key: string };

let account: ServiceAccount | null | undefined;
function serviceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  account = null;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const parsed = JSON.parse(json) as Partial<ServiceAccount>;
    if (parsed.project_id && parsed.client_email && parsed.private_key) {
      account = {
        project_id: parsed.project_id,
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, "\n"),
      };
    } else {
      console.error("fcm: compte de service incomplet");
    }
  } catch {
    console.error("fcm: FIREBASE_SERVICE_ACCOUNT illisible");
  }
  return account;
}

export function fcmEnabled() {
  return serviceAccount() !== null;
}

// Adresses de Google (remplaçables uniquement pour les tests automatiques).
const OAUTH_URL = process.env.FCM_TEST_OAUTH_URL || "https://oauth2.googleapis.com/token";
const FCM_URL = process.env.FCM_TEST_API_URL || "https://fcm.googleapis.com";

let cached: { token: string; expires: number } | null = null;

async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const res = await fetch(OAUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) throw new Error(`jeton Google refusé (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export type FcmResult = { ok: boolean; unregistered: boolean; status: number; reason: string };

/** Envoie un message « data » à un appareil. Priorité haute : réveille le téléphone en veille. */
export async function sendFcm(token: string, data: Record<string, string>, ttlSeconds: number): Promise<FcmResult> {
  const sa = serviceAccount();
  if (!sa) return { ok: false, unregistered: false, status: 0, reason: "non configuré" };
  try {
    const res = await fetch(`${FCM_URL}/v1/projects/${sa.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken(sa)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: { token, data, android: { priority: "HIGH", ttl: `${Math.max(1, Math.round(ttlSeconds))}s` } },
      }),
    });
    if (res.ok) return { ok: true, unregistered: false, status: res.status, reason: "" };
    const text = (await res.text()).replace(/\s+/g, " ").slice(0, 300);
    const unregistered =
      res.status === 404 || /UNREGISTERED|registration-token-not-registered|not a valid FCM registration token/.test(text);
    return { ok: false, unregistered, status: res.status, reason: text };
  } catch (error) {
    return { ok: false, unregistered: false, status: 0, reason: (error as Error).message };
  }
}
