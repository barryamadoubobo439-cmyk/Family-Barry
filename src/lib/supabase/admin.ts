import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./env";

let admin: SupabaseClient | null | undefined;

/**
 * Client Supabase avec la clé secrète : contourne la sécurité RLS.
 * Utilisé UNIQUEMENT pour lire les abonnements aux notifications des destinataires.
 * Renvoie null si la clé n'est pas configurée (les notifications sont alors désactivées).
 */
export function getAdminClient(): SupabaseClient | null {
  if (admin !== undefined) return admin;
  const url = SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  admin = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return admin;
}
