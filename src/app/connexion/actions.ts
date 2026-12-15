"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action-state";

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Email ou mot de passe incorrect.";
  if (m.includes("email not confirmed"))
    return "Adresse email non confirmée. Cliquez sur le lien reçu par email.";
  if (m.includes("already registered")) return "Un compte existe déjà avec cet email.";
  if (m.includes("password")) return "Mot de passe trop faible (6 caractères minimum).";
  if (m.includes("invalid api key") || m.includes("no api key"))
    return "Configuration du serveur incorrecte : la clé Supabase de l'application est invalide. Prévenez l'administrateur.";
  if (m.includes("rate limit")) return "Trop de tentatives. Réessayez dans quelques minutes.";
  return "Une erreur est survenue. Réessayez.";
}

export async function signIn(_: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Renseignez votre email et votre mot de passe." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: translateAuthError(error.message) };

  const { data: profile } = await supabase
    .from("profiles")
    .select("family_id")
    .eq("id", data.user.id)
    .single();
  redirect(profile?.family_id ? "/accueil" : "/bienvenue");
}

export async function signUp(_: ActionState, formData: FormData): Promise<ActionState> {
  const displayName = String(formData.get("display_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!displayName) return { error: "Indiquez votre prénom." };
  if (!email) return { error: "Indiquez votre email." };
  if (password.length < 6) return { error: "Le mot de passe doit faire au moins 6 caractères." };

  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName.slice(0, 60) },
      emailRedirectTo: `${origin}/auth/confirm`,
    },
  });
  if (error) {
    console.error("Inscription Supabase refusée :", error.status, error.message);
    return { error: translateAuthError(error.message) };
  }

  // Si la confirmation par email est désactivée, la session est déjà ouverte.
  if (data.session) redirect("/bienvenue");
  return {
    ok: "Compte créé ! Ouvrez l'email de confirmation que nous venons d'envoyer, puis connectez-vous.",
  };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/connexion");
}
