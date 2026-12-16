"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { founderErrorMessage } from "@/lib/founder";
import type { ActionState } from "@/lib/action-state";

/**
 * Actions du fondateur. Chaque fonction de la base vérifie elle-même que l'appelant est le fondateur
 * avec une session en double authentification, puis inscrit l'action au journal d'audit :
 * ces actions ne donnent aucun pouvoir à un autre compte, même appelées directement.
 */
async function call(fn: string, args: Record<string, unknown>, paths: string[], ok: string): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) return { error: founderErrorMessage(error) };
  paths.forEach((p) => revalidatePath(p));
  return { ok };
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function setAccountStatus(_: ActionState, f: FormData): Promise<ActionState> {
  const user = str(f, "user");
  const status = str(f, "status");
  const days = Number(str(f, "days") || 0);
  const until = status === "suspended" && days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : null;
  const labels: Record<string, string> = {
    active: "Compte réactivé.",
    suspended: "Compte suspendu : ses sessions sont fermées.",
    banned: "Compte bloqué : ses sessions sont fermées.",
  };
  return call(
    "founder_set_account_status",
    { p_user: user, p_status: status, p_reason: str(f, "reason") || null, p_until: until },
    [`/fondateur/utilisateurs/${user}`, "/fondateur/utilisateurs", "/fondateur"],
    labels[status] ?? "Enregistré.",
  );
}

export async function deleteAccount(_: ActionState, f: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("founder_delete_account", {
    p_user: str(f, "user"),
    p_confirm_email: str(f, "confirm_email"),
    p_reason: str(f, "reason"),
  });
  if (error) return { error: founderErrorMessage(error) };
  revalidatePath("/fondateur/utilisateurs");
  redirect("/fondateur/utilisateurs?supprime=1");
}

export async function setMemberRole(_: ActionState, f: FormData): Promise<ActionState> {
  const user = str(f, "user");
  const role = str(f, "role");
  return call(
    "founder_set_member_role",
    { p_user: user, p_role: role },
    [`/fondateur/utilisateurs/${user}`, `/fondateur/familles/${str(f, "family")}`],
    role === "admin" ? "Nommé administrateur de sa famille." : "Redevenu membre.",
  );
}

export async function removeMember(_: ActionState, f: FormData): Promise<ActionState> {
  const user = str(f, "user");
  return call(
    "founder_remove_member",
    { p_user: user, p_reason: str(f, "reason") },
    [`/fondateur/utilisateurs/${user}`, `/fondateur/familles/${str(f, "family")}`],
    "Retiré de la famille (ses messages et opérations restent dans la famille).",
  );
}

export async function setFamilyStatus(_: ActionState, f: FormData): Promise<ActionState> {
  const family = str(f, "family");
  const status = str(f, "status");
  return call(
    "founder_set_family_status",
    { p_family: family, p_status: status, p_reason: str(f, "reason") || null },
    [`/fondateur/familles/${family}`, "/fondateur/familles", "/fondateur"],
    status === "active" ? "Famille réactivée." : "Famille suspendue : ses membres n’ont plus accès à ses données.",
  );
}

export async function regenerateInvite(_: ActionState, f: FormData): Promise<ActionState> {
  const family = str(f, "family");
  return call("founder_regenerate_invite", { p_family: family }, [`/fondateur/familles/${family}`], "Nouveau code d’invitation créé : l’ancien ne fonctionne plus.");
}

export async function updateReport(_: ActionState, f: FormData): Promise<ActionState> {
  return call(
    "founder_update_report",
    { p_id: str(f, "id"), p_status: str(f, "status"), p_note: str(f, "note") || null },
    ["/fondateur/signalements", "/fondateur"],
    "Signalement mis à jour.",
  );
}

export async function setBooleanSetting(_: ActionState, f: FormData): Promise<ActionState> {
  const value = str(f, "value") === "true";
  return call("founder_set_setting", { p_key: str(f, "key"), p_value: value }, ["/fondateur/parametres", "/", "/connexion"], "Paramètre enregistré.");
}

export async function setAnnouncement(_: ActionState, f: FormData): Promise<ActionState> {
  const text = str(f, "announcement").slice(0, 300);
  const res = await call("founder_set_setting", { p_key: "announcement", p_value: text }, ["/fondateur/parametres"], text ? "Annonce publiée." : "Annonce retirée.");
  if (!res?.error) revalidatePath("/", "layout");
  return res;
}

export async function startTransfer(_: ActionState, f: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const email = str(f, "email").toLowerCase();
  const { data: users, error: listError } = await supabase.rpc("founder_users", { p_search: email, p_limit: 5 });
  if (listError) return { error: founderErrorMessage(listError) };
  const target = (users as { id: string; email: string }[] | null)?.find((u) => u.email.toLowerCase() === email);
  if (!target) return { error: "Aucun compte confirmé avec cette adresse." };
  if (str(f, "confirm") !== "TRANSFÉRER") return { error: "Tapez TRANSFÉRER en majuscules pour confirmer." };
  return call("founder_transfer_start", { p_to: target.id }, ["/fondateur/securite"], "Proposition envoyée : la personne a 72 h pour l’accepter avec sa double authentification.");
}

export async function cancelTransfer(): Promise<ActionState> {
  return call("founder_transfer_cancel", {}, ["/fondateur/securite"], "Proposition annulée.");
}
