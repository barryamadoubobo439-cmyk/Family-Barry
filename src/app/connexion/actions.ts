"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/action-state";

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("banned"))
    return "Ce compte est suspendu. Contactez le fondateur de Family Barry si vous pensez qu’il s’agit d’une erreur.";
  if (m.includes("database error saving new user"))
    return "Les inscriptions sont momentanément fermées. Réessayez plus tard.";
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
  const { data: open } = await supabase.rpc("signups_open");
  if (open === false) return { error: "Les inscriptions sont momentanément fermées. Réessayez plus tard." };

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

/** Cookie posé sur ce navigateur : le lien reçu par email ouvrira la page « nouveau mot de passe ». */
const RECOVERY_COOKIE = "fb_recovery";

/** Mot de passe oublié : envoie un lien de réinitialisation à l'adresse du compte. */
export async function requestPasswordReset(_: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Indiquez votre email." };
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm` });
  if (error && error.message.toLowerCase().includes("rate limit")) {
    return { error: "Trop de demandes. Réessayez dans quelques minutes." };
  }
  (await cookies()).set(RECOVERY_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: true, maxAge: 3600, path: "/" });
  // Même réponse que l'adresse existe ou non : on ne révèle pas qui est inscrit.
  return {
    ok: "Si un compte existe avec cette adresse, un email vient d’être envoyé. Ouvrez le lien sur CE téléphone pour choisir un nouveau mot de passe.",
  };
}

/** Nouveau mot de passe, après ouverture du lien de réinitialisation. */
export async function updatePassword(_: ActionState, formData: FormData): Promise<ActionState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) return { error: "Choisissez au moins 8 caractères." };
  if (password !== confirm) return { error: "Les deux mots de passe ne sont pas identiques." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const m = error.message.toLowerCase();
    if (m.includes("aal2") || m.includes("mfa")) {
      return { error: "Validez d’abord le code de double authentification (page Vérification) ou un code de secours, puis recommencez." };
    }
    if (m.includes("same") || m.includes("different")) return { error: "Choisissez un mot de passe différent de l’ancien." };
    if (m.includes("weak") || m.includes("password")) return { error: "Mot de passe trop faible : mélangez lettres et chiffres." };
    return { error: "Le mot de passe n’a pas pu être changé. Demandez un nouveau lien." };
  }
  (await cookies()).delete(RECOVERY_COOKIE);
  redirect("/accueil");
}
