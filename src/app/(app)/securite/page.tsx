import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SecurityCenter } from "@/components/security/center";
import { getViewer } from "@/lib/data";
import { getSecurityStatus } from "@/lib/security";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Sécurité du compte" };

export default async function SecurityPage({ searchParams }: PageProps<"/securite">) {
  const { supabase, email, access } = await getViewer();
  const recovered = (await searchParams).recupere === "1";
  // Le fondateur a sa page de sécurité (avec le transfert du statut).
  if (access?.is_founder) redirect(recovered ? "/fondateur/securite?recupere=1" : "/fondateur/securite");
  const status = await getSecurityStatus(supabase);
  if (!status) redirect("/connexion");

  return (
    <div className="space-y-4">
      <PageHeader title="Sécurité du compte" subtitle="Double authentification, appareils et codes de secours." icon="shield" tone="mint" />
      <SecurityCenter status={status} email={email} isFounder={false} recovered={recovered} />
    </div>
  );
}
