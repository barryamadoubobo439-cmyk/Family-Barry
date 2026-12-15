import "server-only";

/**
 * Accès à l'API REST de Cloudflare RealtimeKit (appels de groupe).
 * Documentation : https://developers.cloudflare.com/realtime/realtimekit/
 *
 * Variables d'environnement (serveur uniquement) :
 *  - CLOUDFLARE_ACCOUNT_ID        identifiant du compte Cloudflare
 *  - REALTIMEKIT_APP_ID           identifiant de l'application RealtimeKit
 *  - CLOUDFLARE_API_TOKEN         jeton API avec la permission « Realtime Admin »
 */

const API = "https://api.cloudflare.com/client/v4";

export const PRESET_VOICE = "family_barry_voice";
export const PRESET_VIDEO = "family_barry_video";

type Config = { accountId: string; appId: string; token: string };

export function rtkConfig(): Config | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const appId = process.env.REALTIMEKIT_APP_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !appId || !token) return null;
  return { accountId, appId, token };
}

export function rtkEnabled() {
  return rtkConfig() !== null;
}

export class RtkError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown, { app = true } = {}): Promise<T> {
  const config = rtkConfig();
  if (!config) throw new RtkError("RealtimeKit n'est pas configuré", 503);
  const base = app
    ? `${API}/accounts/${config.accountId}/realtime/kit/${config.appId}`
    : `${API}/accounts/${config.accountId}/realtime/kit`;
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: `Bearer ${config.token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let json: { success?: boolean; data?: unknown; result?: unknown; error?: { message?: string }; errors?: { message?: string }[] } = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* réponse non JSON */
  }
  if (!response.ok || json.success === false) {
    const message =
      json.error?.message ?? json.errors?.map((e) => e.message).join(", ") ?? `HTTP ${response.status}`;
    throw new RtkError(`RealtimeKit ${method} ${path} : ${message}`, response.status);
  }
  return (json.data ?? json.result) as T;
}

// --- Presets ------------------------------------------------------------------

type Preset = { id: string; name: string };

/** Preset complet. `voice` : type de réunion « Voice » (facturé comme participant audio seul). */
function presetBody(name: string, voice: boolean) {
  const produce = (allowed: boolean) => ({ can_produce: allowed ? "ALLOWED" : "NOT_ALLOWED" });
  return {
    name,
    config: {
      view_type: voice ? "AUDIO_ROOM" : "GROUP_CALL",
      max_screenshare_count: 0,
      max_video_streams: { desktop: voice ? 0 : 4, mobile: voice ? 0 : 4 },
      media: {
        audio: { enable_high_bitrate: false, enable_stereo: false },
        // Vidéo modeste : adaptée aux réseaux mobiles, et aux appels de 2 à 4 personnes.
        video: { quality: "vga", frame_rate: 24, simulcast: true },
        screenshare: { quality: "vga", frame_rate: 5 },
      },
    },
    permissions: {
      accept_waiting_requests: false,
      can_accept_production_requests: false,
      can_change_participant_permissions: false,
      can_edit_display_name: false,
      can_livestream: false,
      can_record: false,
      can_spotlight: false,
      chat: {
        private: { can_receive: false, can_send: false, files: false, text: false },
        public: { can_send: false, files: false, text: false },
      },
      connected_meetings: {
        can_alter_connected_meetings: false,
        can_switch_connected_meetings: false,
        can_switch_to_parent_meeting: false,
      },
      disable_participant_audio: false,
      disable_participant_screensharing: false,
      disable_participant_video: false,
      hidden_participant: false,
      kick_participant: false,
      media: { audio: produce(true), video: produce(!voice), screenshare: produce(false) },
      pin_participant: false,
      plugins: { can_close: false, can_edit_config: false, can_start: false },
      polls: { can_create: false, can_view: false, can_vote: false },
      recorder_type: "NONE",
      show_participant_list: true,
      waiting_room_type: "SKIP",
      stage_enabled: false,
      transcription_enabled: false,
    },
    ui: {
      design_tokens: {
        border_radius: "rounded",
        border_width: "thin",
        spacing_base: 4,
        theme: "dark",
        colors: {
          background: { 600: "#44403c", 700: "#292524", 800: "#1c1917", 900: "#141210", 1000: "#0c0a09" },
          brand: { 300: "#fcd34d", 400: "#fbbf24", 500: "#f59e0b", 600: "#d97706", 700: "#b45309" },
          danger: "#dc2626",
          success: "#16a34a",
          warning: "#f59e0b",
          text: "#ffffff",
          text_on_brand: "#ffffff",
          video_bg: "#1c1917",
        },
      },
    },
  };
}

let presetsReady: Promise<void> | null = null;

/** Crée les deux presets de Family Barry s'ils n'existent pas encore (une fois par instance). */
export function ensurePresets() {
  presetsReady ??= (async () => {
    const existing = await call<Preset[]>("GET", "/presets?per_page=100");
    const names = new Set((existing ?? []).map((p) => p.name));
    if (!names.has(PRESET_VOICE)) await call("POST", "/presets", presetBody(PRESET_VOICE, true));
    if (!names.has(PRESET_VIDEO)) await call("POST", "/presets", presetBody(PRESET_VIDEO, false));
  })().catch((error) => {
    presetsReady = null;
    throw error;
  });
  return presetsReady;
}

// --- Réunions et participants ---------------------------------------------------

export async function createMeeting(title: string) {
  await ensurePresets();
  const meeting = await call<{ id: string }>("POST", "/meetings", {
    title,
    record_on_start: false,
    live_stream_on_start: false,
    persist_chat: false,
    // Minimum autorisé : la session se ferme 60 s après le départ du dernier participant.
    session_keep_alive_time_in_secs: 60,
  });
  return meeting.id;
}

export async function addParticipant(
  meetingId: string,
  options: { name: string; voice: boolean; customId: string; expiresOn: Date; picture?: string },
) {
  const data = await call<{ id: string; token: string }>("POST", `/meetings/${meetingId}/participants`, {
    name: options.name,
    preset_name: options.voice ? PRESET_VOICE : PRESET_VIDEO,
    custom_participant_id: options.customId,
    token: { expires_on: options.expiresOn.toISOString() },
  });
  return { participantId: data.id, token: data.token };
}

/** Expulse des participants de la session en cours (arrête leur facturation). */
export async function kickParticipants(meetingId: string, participantIds: string[]) {
  if (participantIds.length === 0) return;
  try {
    await call("POST", `/meetings/${meetingId}/active-session/kick`, { participant_ids: participantIds });
  } catch (error) {
    // 404 : pas de session active, rien à expulser.
    if (!(error instanceof RtkError && error.status === 404)) throw error;
  }
}

/** Termine la réunion : expulse tout le monde et empêche toute nouvelle connexion. */
export async function deactivateMeeting(meetingId: string) {
  await call("PATCH", `/meetings/${meetingId}`, { status: "INACTIVE" });
}

export type ActiveSession = { live_participants: number; minutes_consumed: number; status: string } | null;

export async function getActiveSession(meetingId: string): Promise<ActiveSession> {
  try {
    return await call<ActiveSession>("GET", `/meetings/${meetingId}/active-session`);
  } catch (error) {
    if (error instanceof RtkError && error.status === 404) return null;
    throw error;
  }
}

/** Minutes de session consommées sur une période, selon Cloudflare (audio + vidéo confondus). */
export async function getCloudflareMinutes(start: Date, end: Date) {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const data = await call<{ session_stats?: { sessions_minutes_consumed?: number } }>(
    "GET",
    `/analytics/daywise?start_date=${day(start)}&end_date=${day(end)}`,
  );
  return Number(data?.session_stats?.sessions_minutes_consumed ?? 0);
}
