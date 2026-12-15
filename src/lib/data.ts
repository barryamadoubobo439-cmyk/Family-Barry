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

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, family_id, role, avatar_path")
    .eq("id", userId)
    .single<Profile>();
  if (!profile) redirect("/connexion");

  return { supabase, userId, email: (data.claims.email as string | undefined) ?? "", profile };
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
