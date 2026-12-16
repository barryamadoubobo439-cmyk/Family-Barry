import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { sendPushToTargets } from "@/lib/push";

/**
 * Alertes de sécurité envoyées par la base de données (pg_net) : nouvel appareil, code de secours
 * utilisé, verrouillage… Protégée par un secret partagé (coffre Supabase ↔ variable Vercel).
 * La base vérifie aussi ce secret avant de livrer la liste des appareils du compte.
 */
const MESSAGES: Record<string, { title: string; body: string }> = {
  factor_added: {
    title: "🔐 Nouvel appareil de sécurité",
    body: "Un appareil a été ajouté à votre double authentification. Si ce n’est pas vous, ouvrez Sécurité.",
  },
  factor_removed: {
    title: "🔐 Appareil de sécurité retiré",
    body: "Un appareil a été retiré de votre double authentification. Si ce n’est pas vous, ouvrez Sécurité.",
  },
  recovery_codes_generated: {
    title: "🛟 Nouveaux codes de secours",
    body: "De nouveaux codes de secours ont été créés ; les anciens ne marchent plus.",
  },
  recovery_code_used: {
    title: "⚠️ Code de secours utilisé",
    body: "Votre compte a été récupéré avec un code de secours. Si ce n’est pas vous, ouvrez Sécurité immédiatement.",
  },
  recovery_locked: {
    title: "⛔ Essais de codes bloqués",
    body: "5 codes de secours erronés : la récupération est bloquée 1 heure. Changez votre mot de passe si ce n’est pas vous.",
  },
  lockdown: {
    title: "🛡️ Compte verrouillé",
    body: "Les autres connexions ont été fermées et les actions sensibles sont gelées 72 h.",
  },
  emergency_reset: {
    title: "⚠️ Double authentification réinitialisée",
    body: "Les appareils de sécurité ont été retirés depuis la console Supabase.",
  },
};

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(request: Request) {
  const secret = process.env.SECURITY_ALERT_SECRET?.trim();
  const given = request.headers.get("x-alert-secret") ?? "";
  if (!secret || !sameSecret(given, secret)) return Response.json({ error: "forbidden" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { user_id?: string; kind?: string } | null;
  const message = body?.kind ? MESSAGES[body.kind] : undefined;
  if (!body?.user_id || !message || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data: targets, error } = await db.rpc("security_alert_targets", { p_secret: secret, p_user: body.user_id });
  if (error) return Response.json({ error: "targets" }, { status: 502 });

  const sent = await sendPushToTargets(targets ?? {}, {
    ...message,
    // /securite renvoie le fondateur vers sa propre page de sécurité.
    url: "/securite",
    tag: `security-${body.kind}`,
  });
  return Response.json({ sent });
}
