"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./env";

let client: SupabaseClient | undefined;

/** Client Supabase du navigateur (temps réel, envoi des fichiers audio). */
export function getBrowserClient() {
  client ??= createBrowserClient(
    SUPABASE_URL!,
    SUPABASE_PUBLISHABLE_KEY!,
  );
  return client;
}
