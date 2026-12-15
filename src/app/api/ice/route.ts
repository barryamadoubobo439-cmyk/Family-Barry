import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const FALLBACK = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];

/**
 * Serveurs ICE pour les appels : identifiants TURN Cloudflare temporaires,
 * générés uniquement pour un utilisateur connecté. La clé TURN reste sur le serveur.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "Non connecté" }, { status: 401 });

  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const token = process.env.CLOUDFLARE_TURN_KEY_API_TOKEN;
  if (!keyId || !token) {
    return NextResponse.json({ iceServers: FALLBACK, relay: false }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        // Valable 4 h : plus long que n'importe quel appel familial.
        body: JSON.stringify({ ttl: 4 * 3600 }),
        cache: "no-store",
      },
    );
    if (!response.ok) throw new Error(String(response.status));
    const { iceServers } = (await response.json()) as { iceServers: RTCIceServer[] };
    return NextResponse.json({ iceServers, relay: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ iceServers: FALLBACK, relay: false }, { headers: { "Cache-Control": "no-store" } });
  }
}
