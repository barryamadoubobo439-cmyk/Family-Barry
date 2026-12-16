import { Logo, Wordmark } from "@/components/logo";
import { Icon } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";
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

      <aside className="sticky top-0 hidden h-screen w-[17rem] shrink-0 flex-col gap-5 overflow-y-auto border-r hairline glass px-4 py-5 md:flex">
        <Link href="/accueil" className="px-2">
          <Wordmark />
        </Link>
        <Link
          href="/famille"
          className="bg-aurora-soft flex items-center gap-3 rounded-2xl border hairline px-3 py-2.5 transition hover:border-brand-300"
        >
          <span className="bg-aurora flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold text-white">
            {family.name.replace(/^famille\s+/i, "").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{family.name}</span>
            <span className="block text-xs text-stone-500">
              {members.length} membre{members.length > 1 ? "s" : ""}
            </span>
          </span>
        </Link>
        <SideNav isAdmin={profile.role === "admin"} isFounder={Boolean(access?.is_founder)} />
        <div className="mt-auto space-y-3">
          <InstallAppButton variant="nav" />
          <ThemeToggle />
          <Link
            href="/profil"
            className="flex items-center gap-3 rounded-2xl border hairline surface px-2.5 py-2 text-sm transition hover:border-brand-300"
          >
            <Avatar id={profile.id} name={profile.display_name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{profile.display_name}</span>
              <span className="block text-xs text-stone-500">{profile.role === "admin" ? "Administrateur" : "Membre"}</span>
            </span>
            <Icon name="settings" className="h-4 w-4 text-stone-400" />
          </Link>
        </div>
      </aside>

      <header data-app-header className="glass sticky top-0 z-10 flex h-[57px] items-center justify-between border-b hairline px-4 md:hidden">
        <Link href="/accueil" className="flex min-w-0 items-center gap-2.5">
          <Logo className="h-8 w-8 shrink-0" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-[15px] font-bold">{family.name}</span>
            <span className="block text-[11px] font-medium text-stone-500">Family Barry</span>
          </span>
        </Link>
        <Link href="/profil" aria-label="Mon profil" className="rounded-full ring-2 ring-brand-500/30 ring-offset-2 ring-offset-transparent">
          <Avatar id={profile.id} name={profile.display_name} size="sm" />
        </Link>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-5 pb-32 md:px-10 md:pt-8 md:pb-12">
        {access?.announcement && (
          <p role="status" className="rise mb-4 flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <Icon name="bell" className="mt-0.5 h-4 w-4 shrink-0" /> {access.announcement}
          </p>
        )}
        {access?.pending_transfer && (
          <Link
            href="/transfert-fondateur"
            className="rise mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <Icon name="crown" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{access.pending_transfer.from} vous propose de devenir fondateur de Family Barry. Ouvrir la demande →</span>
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
