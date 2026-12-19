import { Avatar } from "@/components/avatar";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { InstallAppButton } from "@/components/install-app";
import { PushToggle } from "@/components/push-toggle";
import { Icon, IconBadge, type IconName } from "@/components/icons";
import { AreaChart, Ring } from "@/components/ui/charts";
import { CountUp } from "@/components/ui/count-up";
import { EmptyState } from "@/components/ui/empty-state";
import { getFamilyContext } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { daysAgoIso, lastDays, lastMonths, monthlyFinance, shortDay } from "@/lib/stats";
import { formatDueDate, formatLongDate, formatTime, getTimeZone, startOfTodayIso, todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Accueil" };

const delay = (i: number) => ({ "--i": i }) as CSSProperties;

function Panel({ title, href, icon, children, index }: { title: string; href: string; icon: IconName; children: ReactNode; index: number }) {
  return (
    <section className="card rise flex flex-col" style={delay(index)}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="section-title flex items-center gap-2.5">
          <Icon name={icon} className="h-5 w-5 text-brand-600" />
          {title}
        </h2>
        <Link href={href} className="btn-ghost -mr-2 px-2.5 py-1.5 text-xs text-brand-700">
          Tout voir <Icon name="arrow" className="h-3.5 w-3.5" />
        </Link>
      </div>
      {children}
    </section>
  );
}

const QUICK: { href: string; label: string; icon: IconName }[] = [
  { href: "/messages", label: "Écrire", icon: "chat" },
  { href: "/appels", label: "Appeler", icon: "phone" },
  { href: "/taches", label: "Tâche", icon: "tasks" },
  { href: "/courses", label: "Courses", icon: "cart" },
];

export default async function DashboardPage() {
  const { supabase, familyId, members, profile, userId, family } = await getFamilyContext();
  const tz = await getTimeZone();
  const today = todayIn(tz);
  const days = lastDays(14, tz);
  const months = lastMonths(6, tz);

  const [tasks, tasksDone, events, shopping, messages, finance, activity, entries] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, due_date, assigned_to", { count: "exact" })
      .eq("family_id", familyId)
      .eq("done", false)
      .or(`assigned_to.eq.${userId},assigned_to.is.null`)
      .order("due_date", { ascending: true, nullsFirst: false })
      .limit(5),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("family_id", familyId).eq("done", true),
    supabase
      .from("events")
      .select("id, title, starts_at, location")
      .eq("family_id", familyId)
      .gte("starts_at", startOfTodayIso(tz))
      .order("starts_at")
      .limit(4),
    supabase.from("shopping_items").select("id", { count: "exact", head: true }).eq("family_id", familyId).eq("bought", false),
    supabase
      .from("messages")
      .select("id, author_id, body, audio_path, image_path, file_name, created_at")
      .eq("family_id", familyId)
      .order("created_at", { ascending: false })
      .limit(4),
    supabase.rpc("finance_summary"),
    supabase
      .from("messages")
      .select("created_at")
      .eq("family_id", familyId)
      .gte("created_at", daysAgoIso(15))
      .limit(5000),
    supabase
      .from("finance_entries")
      .select("kind, amount, occurred_on")
      .eq("family_id", familyId)
      .gte("occurred_on", `${months[0]}-01`)
      .limit(5000),
  ]);

  const balance = (finance.data as { balance: number }[] | null)?.[0]?.balance ?? 0;
  const names = new Map(members.map((m) => [m.id, m.display_name]));
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour";

  const todo = tasks.count ?? 0;
  const done = tasksDone.count ?? 0;
  const perDay = new Map(days.map((d) => [d, 0]));
  for (const m of activity.data ?? []) {
    const d = todayIn(tz, new Date(m.created_at));
    if (perDay.has(d)) perDay.set(d, perDay.get(d)! + 1);
  }
  const activitySeries = days.map((d) => ({ label: shortDay(d), value: perDay.get(d) ?? 0 }));
  const weekMessages = activitySeries.slice(-7).reduce((s, d) => s + d.value, 0);
  const prevWeek = activitySeries.slice(0, 7).reduce((s, d) => s + d.value, 0);
  const monthly = monthlyFinance((entries.data ?? []) as { kind: string; amount: number; occurred_on: string }[], months);
  const thisMonth = monthly[monthly.length - 1];
  const eventsToday = (events.data ?? []).filter((e) => todayIn(tz, new Date(e.starts_at)) === today).length;
  const money = (n: number) => formatMoney(n, family.currency);

  return (
    <div className="space-y-5">
      {/* Bandeau d'accueil */}
      <section className="fb-night rise relative overflow-hidden rounded-[2rem] p-5 text-white shadow-[var(--shadow-pop)] sm:p-7">
        <div aria-hidden className="bg-aurora aurora-animated absolute inset-0" />
        <div aria-hidden className="absolute -top-16 -right-10 h-56 w-56 rounded-full bg-white/15 blur-2xl" />
        <div aria-hidden className="absolute -bottom-20 left-10 h-48 w-48 rounded-full bg-[#ffb23f]/30 blur-3xl" />
        <div className="relative">
          <p className="text-xs font-semibold tracking-[0.14em] text-white/75 uppercase">{formatLongDate(today)}</p>
          <h1 className="mt-1.5 font-display text-[1.9rem] leading-tight font-bold tracking-tight sm:text-4xl">
            {greeting} {profile.display_name}
          </h1>
          <p className="mt-1.5 text-sm text-white/85">
            {todo ? `${todo} tâche${todo > 1 ? "s" : ""} à faire` : "Aucune tâche en attente"}
            {" · "}
            {eventsToday ? `${eventsToday} événement${eventsToday > 1 ? "s" : ""} aujourd’hui` : "rien de prévu aujourd’hui"}
          </p>
          <div className="mt-5 grid grid-cols-4 gap-2 sm:max-w-md">
            {QUICK.map((q) => (
              <Link
                key={q.href}
                href={q.href}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/15 px-1 py-3 text-xs font-semibold backdrop-blur transition hover:bg-white/25 active:scale-95"
              >
                <Icon name={q.icon} className="h-5 w-5" />
                {q.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <InstallAppButton variant="banner" />
      <PushToggle compact />

      {/* Indicateurs */}
      <section aria-label="Indicateurs" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link href="/finances" className="card card-hover rise group col-span-2 flex flex-col p-4 lg:col-span-2" style={delay(1)}>
          <div className="flex items-start justify-between">
            <div>
              <p className="eyebrow">Solde de la famille</p>
              <p className="mt-1.5 font-display text-[1.9rem] leading-none font-bold tracking-tight break-words tabular-nums">{money(balance)}</p>
            </div>
            <IconBadge name="wallet" tone="violet" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="badge bg-emerald-100 px-2.5 py-1 text-emerald-700">
              <Icon name="up" className="h-3 w-3" strokeWidth={2.6} /> {money(thisMonth.income)} ce mois
            </span>
            <span className="badge bg-red-100 px-2.5 py-1 text-red-700">
              <Icon name="down" className="h-3 w-3" strokeWidth={2.6} /> {money(thisMonth.expense)} ce mois
            </span>
          </div>
          <div className="mt-auto pt-3">
            <AreaChart
              id="solde"
              height={70}
              showLabels={false}
              ariaLabel="Recettes moins dépenses des 6 derniers mois"
              data={monthly.reduce<{ label: string; value: number }[]>((acc, m) => {
                const prev = acc[acc.length - 1]?.value ?? 0;
                acc.push({ label: m.month, value: prev + m.income - m.expense });
                return acc;
              }, []).map((p, _, arr) => ({ ...p, value: p.value - Math.min(0, ...arr.map((x) => x.value)) }))}
            />
          </div>
        </Link>

        <Link href="/taches" className="card card-hover rise group flex flex-col justify-between p-4" style={delay(2)}>
          <div className="flex items-start justify-between">
            <IconBadge name="tasks" tone="mint" />
            <Ring value={todo + done ? done / (todo + done) : 0} size={52} stroke={6} />
          </div>
          <div className="mt-3">
            <p className="font-display text-[1.65rem] leading-none font-bold tabular-nums">
              <CountUp value={todo} />
            </p>
            <p className="mt-1.5 text-[13px] font-semibold text-stone-600">Tâches à faire</p>
            <p className="text-xs text-stone-500">{done} terminée{done > 1 ? "s" : ""}</p>
          </div>
        </Link>

        <div className="grid gap-3">
          <Link href="/courses" className="card card-hover rise group flex items-center gap-3 p-4" style={delay(3)}>
            <IconBadge name="cart" tone="sun" />
            <div>
              <p className="font-display text-xl leading-none font-bold tabular-nums">
                <CountUp value={shopping.count ?? 0} />
              </p>
              <p className="mt-1 text-xs font-semibold text-stone-600">Article(s) à acheter</p>
            </div>
          </Link>
          <Link href="/famille" className="card card-hover rise group flex items-center gap-3 p-4" style={delay(4)}>
            <div className="flex -space-x-2">
              {members.slice(0, 3).map((m) => (
                <span key={m.id} className="rounded-full ring-2 ring-white">
                  <Avatar id={m.id} name={m.display_name} size="sm" />
                </span>
              ))}
            </div>
            <div>
              <p className="font-display text-xl leading-none font-bold tabular-nums">{members.length}</p>
              <p className="mt-1 text-xs font-semibold text-stone-600">Membre(s)</p>
            </div>
          </Link>
        </div>
      </section>

      {/* Activité */}
      <section className="card rise" style={delay(5)} aria-label="Activité de la famille">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="section-title flex items-center gap-2.5">
              <Icon name="trend" className="h-5 w-5 text-brand-600" />
              Activité de la famille
            </h2>
            <p className="text-sm text-stone-500">Messages échangés sur 14 jours</p>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl leading-none font-bold tabular-nums">
              <CountUp value={weekMessages} />
            </p>
            <p className="text-xs text-stone-500">
              cette semaine
              {prevWeek > 0 && weekMessages !== prevWeek && (
                <span className={weekMessages > prevWeek ? "ml-1 font-semibold text-emerald-600" : "ml-1 font-semibold text-red-600"}>
                  {weekMessages > prevWeek ? "▲" : "▼"} {Math.round((Math.abs(weekMessages - prevWeek) / prevWeek) * 100)} %
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <AreaChart id="activite" data={activitySeries} height={150} ariaLabel={activitySeries.map((d) => `${d.label} : ${d.value}`).join(", ")} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Prochains événements" href="/agenda" icon="calendar" index={6}>
          {events.data?.length ? (
            <ul className="space-y-2.5">
              {events.data.map((e) => {
                const d = new Date(e.starts_at);
                const day = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, day: "numeric" }).format(d);
                const mon = new Intl.DateTimeFormat("fr-FR", { timeZone: tz, month: "short" }).format(d).replace(".", "");
                return (
                  <li key={e.id} className="flex items-center gap-3">
                    <span className="bg-aurora-soft flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl border hairline leading-none">
                      <span className="font-display text-lg font-bold text-brand-700">{day}</span>
                      <span className="text-[10px] font-bold text-stone-500 uppercase">{mon}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{e.title}</span>
                      <span className="flex items-center gap-1 text-xs text-stone-500">
                        <Icon name="clock" className="h-3.5 w-3.5" /> {formatTime(e.starts_at, tz)}
                        {e.location && (
                          <>
                            <Icon name="pin" className="ml-1.5 h-3.5 w-3.5" /> <span className="truncate">{e.location}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="calendar" title="Rien de prévu" compact>
              Ajoutez anniversaires, rendez-vous et sorties dans l’agenda.
            </EmptyState>
          )}
        </Panel>

        <Panel title="Tâches" href="/taches" icon="tasks" index={7}>
          {tasks.data?.length ? (
            <ul className="space-y-2">
              {tasks.data.map((t) => {
                const late = t.due_date && t.due_date < today;
                return (
                  <li key={t.id} className="surface-2 flex items-center gap-3 rounded-2xl border hairline px-3 py-2.5 text-sm">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${late ? "bg-red-500" : t.assigned_to ? "bg-brand-500" : "bg-emerald-500"}`} />
                    <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                    {t.due_date && (
                      <span className={`badge shrink-0 ${late ? "bg-red-100 text-red-700" : "bg-stone-100 text-stone-600"}`}>
                        {t.due_date === today ? "Aujourd’hui" : formatDueDate(t.due_date)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon="check" title="Tout est fait" compact>
              Aucune tâche en attente. Bravo à toute la famille !
            </EmptyState>
          )}
        </Panel>

        <Panel title="Derniers messages" href="/messages" icon="chat" index={8}>
          {messages.data?.length ? (
            <ul className="space-y-3">
              {messages.data.map((m) => (
                <li key={m.id} className="flex items-start gap-3 text-sm">
                  <Avatar id={m.author_id ?? "x"} name={(m.author_id && names.get(m.author_id)) || "?"} size="md" />
                  <div className="surface-2 min-w-0 flex-1 rounded-2xl rounded-tl-md border hairline px-3 py-2">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-semibold">{(m.author_id && names.get(m.author_id)) ?? "Ancien membre"}</span>
                      <span className="shrink-0 text-[11px] text-stone-400">{formatTime(m.created_at, tz)}</span>
                    </p>
                    <p className="line-clamp-2 text-stone-600">
                      {m.audio_path ? "🎙️ Message vocal" : m.image_path ? `📷 ${m.body ?? "Photo"}` : m.file_name ? `📎 ${m.file_name}` : m.body}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="chat" title="Pas encore de message" compact>
              Lancez la conversation de la famille.
            </EmptyState>
          )}
        </Panel>

        <section className="card rise bg-aurora-soft flex flex-col justify-between gap-4" style={delay(9)}>
          <div>
            <h2 className="section-title flex items-center gap-2.5">
              <Icon name="video" className="h-5 w-5 text-brand-600" />
              Se voir en famille
            </h2>
            <p className="mt-1 text-sm text-stone-600">Appel vidéo à deux ou réunion de groupe, en un geste.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/appels" className="btn-primary">
              <Icon name="phone" className="h-4 w-4" /> Appeler
            </Link>
            <Link href="/famille" className="btn-secondary">
              <Icon name="users" className="h-4 w-4" /> Voir la famille
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
