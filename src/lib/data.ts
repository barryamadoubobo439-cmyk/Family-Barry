import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Profile = {
  id: string;
  display_name: string;
  family_id: string | null;
  role: "admin" | "member";
  avatar_path: string | null;
};

/** État du compte renvoyé par la base (public.my_access_state). */
export type AccessState = {
  account: { status: "suspended" | "banned"; reason: string; until: string | null } | null;
  family: { status: "suspended"; reason: string } | null;
  is_founder: boolean;
  strong_session: boolean;
  /** Le compte a au moins un appareil de double authentification validé. */
  mfa_enabled?: boolean;
  announcement: string;
  assistant_enabled: boolean;
  pending_transfer: { id: string; from: string; expires_at: string } | null;
};

export type Family = {
  id: string;
  name: string;
  invite_code: string;
  currency: string;
};

/** Utilisateur connecté et son profil. Redirige vers /connexion sinon. */
export const getViewer = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/connexion");

  const [{ data: profile }, { data: access }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, family_id, role, avatar_path")
      .eq("id", userId)
      .single<Profile>(),
    supabase.rpc("my_access_state"),
  ]);
  if (!profile) redirect("/connexion");
  const state = access as AccessState | null;

  // Compte ou famille suspendu : la base coupe déjà l'accès aux données ; on affiche l'explication.
  if (state?.account || state?.family) redirect("/suspendu");

  // Compte protégé par la double authentification (fondateur ou non) : sans le code, pas d'accès.
  // La base l'impose aussi : sans session vérifiée, aucune donnée familiale n'est lisible.
  if (state?.mfa_enabled && !state.strong_session) redirect("/verification");

  return {
    supabase,
    userId,
    email: (data.claims.email as string | undefined) ?? "",
    profile,
    access: state,
  };
});

/** Comme getViewer, mais exige une famille. Redirige vers /bienvenue sinon. */
export const getFamilyContext = cache(async () => {
  const viewer = await getViewer();
  if (!viewer.profile.family_id) redirect("/bienvenue");

  const [{ data: family }, { data: members }] = await Promise.all([
    viewer.supabase
      .from("families")
      .select("id, name, invite_code, currency")
      .eq("id", viewer.profile.family_id)
      .single<Family>(),
    viewer.supabase
      .from("profiles")
      .select("id, display_name, family_id, role, avatar_path")
      .eq("family_id", viewer.profile.family_id)
      .order("created_at")
      .returns<Profile[]>(),
  ]);
  if (!family) redirect("/bienvenue");

  return { ...viewer, familyId: family.id, family, members: members ?? [] };
});
