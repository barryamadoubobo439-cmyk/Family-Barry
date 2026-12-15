import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getFamilyContext } from "@/lib/data";
import { formatDateTime, formatDueDate, getTimeZone, startOfTodayIso, todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Accueil" };

function Panel({ title, href, children }: { title: string; href: string; children: ReactNode }) {
  return (
    <section className="card">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <Link href={href} className="text-sm font-medium text-brand-700 hover:underline">
          Tout voir →
        </Link>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-stone-500">{children}</p>;
}

export default async function DashboardPage() {
  const { supabase, familyId, members, profile, userId } = await getFamilyContext();
  const tz = await getTimeZone();
  const today = todayIn(tz);

  const [tasks, events, shopping, messages] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, due_date, assigned_to", { count: "exact" })
      .eq("family_id", familyId)
      .eq("done", false)
      .or(`assigned_to.eq.${userId},assigned_to.is.null`)
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(5),
    supabase
      .from("events")
      .select("id, title, starts_at, location")
      .eq("family_id", familyId)
      .gte("starts_at", startOfTodayIso(tz))
      .order("starts_at")
      .limit(3),
    supabase
      .from("shopping_items")
      .select("id", { count: "exact", head: true })
      .eq("family_id", familyId)
      .eq("bought", false),
    supabase
      .from("messages")
      .select("id, author_id, body, created_at")
      .eq("family_id", familyId)
      .order("created_at", { ascending: false })
      .limit(3),
  ]);
  const names = new Map(members.map((m) => [m.id, m.display_name]));
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">
          {greeting} {profile.display_name} 👋
        </h1>
        <p className="text-stone-600">Voici ce qui se passe dans la famille.</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Link href="/taches" className="card text-center hover:border-brand-300">
          <span className="block text-2xl font-bold text-brand-700">{tasks.count ?? 0}</span>
          <span className="text-xs text-stone-600">tâche(s) à faire</span>
        </Link>
        <Link href="/courses" className="card text-center hover:border-brand-300">
          <span className="block text-2xl font-bold text-brand-700">{shopping.count ?? 0}</span>
          <span className="text-xs text-stone-600">article(s) à acheter</span>
        </Link>
        <Link href="/famille" className="card text-center hover:border-brand-300">
          <span className="block text-2xl font-bold text-brand-700">{members.length}</span>
          <span className="text-xs text-stone-600">membre(s)</span>
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="📅 Prochains événements" href="/agenda">
          {events.data?.length ? (
            <ul className="space-y-2">
              {events.data.map((e) => (
                <li key={e.id} className="text-sm">
                  <span className="font-medium">{e.title}</span>
                  <span className="block text-stone-500">
                    {formatDateTime(e.starts_at, tz)}
                    {e.location ? ` · ${e.location}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Rien de prévu.</Empty>
          )}
        </Panel>

        <Panel title="✅ Mes tâches et celles de tous" href="/taches">
          {tasks.data?.length ? (
            <ul className="space-y-2">
              {tasks.data.map((t) => (
                <li key={t.id} className="flex justify-between gap-2 text-sm">
                  <span className="break-words">{t.title}</span>
                  {t.due_date && (
                    <span className={`shrink-0 ${t.due_date < today ? "font-semibold text-red-600" : "text-stone-500"}`}>
                      {t.due_date === today ? "Aujourd’hui" : formatDueDate(t.due_date)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Aucune tâche en attente 🎉</Empty>
          )}
        </Panel>

        <Panel title="💬 Derniers messages" href="/messages">
          {messages.data?.length ? (
            <ul className="space-y-2">
              {messages.data.map((m) => (
                <li key={m.id} className="text-sm">
                  <span className="font-medium">{(m.author_id && names.get(m.author_id)) ?? "Ancien membre"} : </span>
                  <span className="line-clamp-2 text-stone-600">{m.body}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Pas encore de message.</Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}
