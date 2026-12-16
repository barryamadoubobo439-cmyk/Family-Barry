import { Logo } from "@/components/logo";
import type { ReactNode } from "react";
import Link from "next/link";
import { Avatar, AvatarProvider } from "@/components/avatar";
import { CallProvider } from "@/components/calls/call-provider";
import { BottomNav, SideNav } from "@/components/nav";
import { ServiceWorkerRegister } from "@/components/push-toggle";
import { InstallAppButton } from "@/components/install-app";
import { GroupCallInvites } from "@/components/group-calls/group-call-invites";
import { TimezoneSync } from "@/components/timezone-sync";
import { getFamilyContext } from "@/lib/data";
import { AssistantLauncher } from "@/components/assistant/assistant";
import { assistantEnabled } from "@/lib/assistant/engine";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { family, profile, members, userId, access } = await getFamilyContext();
  const assistantOn = assistantEnabled() && access?.assistant_enabled !== false;

  return (
    <AvatarProvider members={members}>
    <CallProvider userId={userId} members={members.map((m) => ({ id: m.id, display_name: m.display_name }))}>
    <div className="min-h-screen md:flex">
      <TimezoneSync />
      <ServiceWorkerRegister />
      <GroupCallInvites userId={userId} names={Object.fromEntries(members.map((m) => [m.id, m.display_name]))} />

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-stone-200 bg-white p-4 md:flex">
        <Link href="/accueil" className="mb-6 flex items-center gap-2 px-2">
          <Logo className="h-8 w-8" />
          <span className="truncate font-bold">{family.name}</span>
        </Link>
        <SideNav isAdmin={profile.role === "admin"} isFounder={Boolean(access?.is_founder)} />
        <div className="mt-4">
          <InstallAppButton variant="nav" />
        </div>
        <Link
          href="/profil"
          className="mt-auto flex items-center gap-3 rounded-xl px-2 py-2 text-sm hover:bg-stone-100"
        >
          <Avatar id={profile.id} name={profile.display_name} size="sm" />
          <span className="truncate font-medium">{profile.display_name}</span>
        </Link>
      </aside>

      <header data-app-header className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden">
        <Link href="/accueil" className="flex min-w-0 items-center gap-2">
          <Logo className="h-7 w-7" />
          <span className="truncate font-bold">{family.name}</span>
        </Link>
        <Link href="/profil" aria-label="Mon profil">
          <Avatar id={profile.id} name={profile.display_name} size="sm" />
        </Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28 md:px-8 md:pb-10">
        {access?.announcement && (
          <p role="status" className="mb-4 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
            📢 {access.announcement}
          </p>
        )}
        {access?.pending_transfer && (
          <Link
            href="/transfert-fondateur"
            className="mb-4 block rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            👑 {access.pending_transfer.from} vous propose de devenir fondateur de Family Barry. Ouvrir la demande →
          </Link>
        )}
        {children}
      </main>

      <BottomNav />
      {assistantOn && (
        <AssistantLauncher
          isAdmin={profile.role === "admin"}
          members={members.map((m) => ({ id: m.id, display_name: m.display_name }))}
        />
      )}
    </div>
    </CallProvider>
    </AvatarProvider>
  );
}
