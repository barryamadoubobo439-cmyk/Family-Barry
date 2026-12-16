import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getFamilyContext } from "@/lib/data";
import { getTimeZone, todayIn } from "@/lib/time";
import {
  ASSISTANT_PER_MINUTE,
  assistantEnabled,
  assistantMonthlyLimit,
  runAssistant,
} from "@/lib/assistant/engine";
import type { Turn } from "@/lib/assistant/types";

export const maxDuration = 60;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function parseTurns(body: unknown): Turn[] | null {
  if (!body || typeof body !== "object" || !Array.isArray((body as { turns?: unknown }).turns)) return null;
  const turns: Turn[] = [];
  for (const t of (body as { turns: unknown[] }).turns.slice(-10)) {
    if (!t || typeof t !== "object") return null;
    const { role, text } = t as { role?: unknown; text?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof text !== "string") return null;
    const clean = text.trim().slice(0, 1000);
    if (clean) turns.push({ role, text: clean });
  }
  return turns.length && turns[turns.length - 1].role === "user" ? turns : null;
}

export async function POST(request: Request) {
  if (!assistantEnabled()) return reply({ error: "L'assistant n'est pas encore activé." }, 503);

  const ctx = await getFamilyContext();
  if (ctx.access?.assistant_enabled === false) {
    return reply({ error: "L'assistant est momentanément désactivé par le fondateur de Family Barry." }, 503);
  }
  const turns = parseTurns(await request.json().catch(() => null));
  if (!turns) return reply({ error: "Demande invalide." }, 400);

  // Quotas : par famille et par mois, et par personne et par minute.
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { data: usage } = await ctx.supabase.rpc("assistant_usage", { p_since: monthStart });
  const row = (usage as { family_requests: number; my_requests_last_minute: number }[] | null)?.[0];
  if (row && Number(row.family_requests) >= assistantMonthlyLimit()) {
    return reply({ error: "La limite mensuelle de l'assistant est atteinte pour votre famille. Elle se renouvelle le 1er du mois." }, 429);
  }
  if (row && Number(row.my_requests_last_minute) >= ASSISTANT_PER_MINUTE) {
    return reply({ error: "Trop de demandes en une minute. Patientez un instant." }, 429);
  }

  const timeZone = await getTimeZone();
  try {
    const result = await runAssistant(
      {
        supabase: ctx.supabase,
        userId: ctx.userId,
        userName: ctx.profile.display_name,
        isAdmin: ctx.profile.role === "admin",
        familyId: ctx.familyId,
        familyName: ctx.family.name,
        members: ctx.members.map((m) => ({ id: m.id, display_name: m.display_name, role: m.role })),
        today: todayIn(timeZone),
        timeZone,
      },
      turns,
    );
    await ctx.supabase.from("assistant_events").insert({
      family_id: ctx.familyId,
      kind: "request",
      transcript: turns[turns.length - 1].text.slice(0, 2000),
      input_tokens: result.usage.input,
      output_tokens: result.usage.output,
      cache_read_tokens: result.usage.cacheRead,
    });
    return reply({ reply: result.reply, proposals: result.proposals });
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error("assistant: erreur API", error.status, error.message);
      if (error.status === 401 || error.status === 403)
        return reply({ error: "La clé de l'assistant est invalide. Prévenez l'administrateur." }, 503);
      if (error.status === 429 || error.status === 529)
        return reply({ error: "L'assistant est très sollicité. Réessayez dans un moment." }, 503);
      if (error.status === 400 && /credit|billing/i.test(error.message))
        return reply({ error: "Le crédit de l'assistant est épuisé. Prévenez l'administrateur." }, 503);
    } else {
      console.error("assistant: erreur", error);
    }
    return reply({ error: "L'assistant n'a pas pu répondre. Réessayez." }, 500);
  }
}
