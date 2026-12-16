import { Avatar } from "@/components/avatar";
import type { Metadata } from "next";
import Link from "next/link";
import { EventForm } from "@/components/event-form";
import { Icon } from "@/components/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getFamilyContext } from "@/lib/data";
import { dayKey, formatDayHeading, formatTime, getTimeZone, startOfTodayIso } from "@/lib/time";
import { addEvent, deleteEvent } from "./actions";

export const metadata: Metadata = { title: "Agenda" };

type FamilyEvent = {
  id: string;
  title: string;
  starts_at: string;
  location: string | null;
  description: string | null;
  created_by: string | null;
};

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const { vue } = await searchParams;
  const past = vue === "passes";
  const { supabase, familyId, members } = await getFamilyContext();
  const tz = await getTimeZone();

  // Les événements du jour restent dans « À venir » jusqu'à minuit.
  const pivot = startOfTodayIso(tz);
  const base = supabase
    .from("events")
    .select("id, title, starts_at, location, description, created_by")
    .eq("family_id", familyId);
  const { data } = await (past
    ? base.lt("starts_at", pivot).order("starts_at", { ascending: false }).limit(50)
    : base.gte("starts_at", pivot).order("starts_at", { ascending: true }).limit(100)
  ).returns<FamilyEvent[]>();
  const events = data ?? [];

  const groups = new Map<string, FamilyEvent[]>();
  for (const event of events) {
    const key = dayKey(event.starts_at, tz);
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agenda"
        subtitle="Anniversaires, rendez-vous, fêtes : tout le monde est au courant."
        icon="calendar"
        tone="sky"
      />

      <nav aria-label="Période" className="segmented max-w-xs grid-cols-2">
        <Link href="/agenda" aria-current={!past ? "page" : undefined} className="px-3 py-2 text-center">
          À venir
        </Link>
        <Link href="/agenda?vue=passes" aria-current={past ? "page" : undefined} className="px-3 py-2 text-center">
          Passés
        </Link>
      </nav>

      {!past && <EventForm action={addEvent} />}

      {events.length === 0 ? (
        <div className="card">
          <EmptyState icon="calendar" title={past ? "Aucun événement passé" : "Aucun événement à venir"}>
            {past ? "Les événements terminés s’afficheront ici." : "Ajoutez le prochain rendez-vous de la famille."}
          </EmptyState>
        </div>
      ) : (
        [...groups.entries()].map(([key, dayEvents]) => (
          <section key={key}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-stone-700 first-letter:uppercase">
              <span aria-hidden className="bg-aurora h-2 w-2 rounded-full" />
              {formatDayHeading(dayEvents[0]!.starts_at, tz)}
            </h2>
            <ul className="space-y-2 border-l-2 border-dashed border-stone-200 pl-3 sm:pl-4">
              {dayEvents.map((event) => (
                <li key={event.id} className="card card-hover flex gap-3 sm:gap-4">
                  <div className="w-16 shrink-0 text-center">
                    <span className={`block rounded-xl py-1.5 text-sm font-bold tabular-nums ${past ? "bg-stone-100 text-stone-600" : "bg-aurora text-white shadow-sm"}`}>
                      {formatTime(event.starts_at, tz)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{event.title}</p>
                    {event.location && (
                      <p className="mt-0.5 flex items-center gap-1 text-sm text-stone-600">
                        <Icon name="pin" className="h-4 w-4 shrink-0 text-brand-500" /> {event.location}
                      </p>
                    )}
                    {event.description && (
                      <p className="mt-1 whitespace-pre-line text-sm break-words text-stone-600">{event.description}</p>
                    )}
                    {event.created_by && names.get(event.created_by) && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-stone-400">
                        <Avatar id={event.created_by} name={names.get(event.created_by) ?? "?"} size="xs" />
                        Ajouté par {names.get(event.created_by)}
                      </p>
                    )}
                  </div>
                  <form action={deleteEvent}>
                    <input type="hidden" name="id" value={event.id} />
                    <button className="btn-icon text-stone-400 hover:text-red-600" aria-label={`Supprimer « ${event.title} »`}>
                      <Icon name="trash" className="h-4.5 w-4.5" />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
