import { Avatar } from "@/components/avatar";
import type { Metadata } from "next";
import Link from "next/link";
import { EventForm } from "@/components/event-form";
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
      <div className="flex items-center justify-between">
        <h1 className="page-title">Agenda</h1>
        <Link href={past ? "/agenda" : "/agenda?vue=passes"} className="text-sm font-medium text-brand-700 hover:underline">
          {past ? "← À venir" : "Événements passés"}
        </Link>
      </div>

      {!past && <EventForm action={addEvent} />}

      {events.length === 0 ? (
        <p className="card text-center text-stone-500">
          {past ? "Aucun événement passé." : "Aucun événement à venir."}
        </p>
      ) : (
        [...groups.entries()].map(([key, dayEvents]) => (
          <section key={key}>
            <h2 className="mb-2 text-sm font-semibold text-stone-500">
              {formatDayHeading(dayEvents[0]!.starts_at, tz)}
            </h2>
            <ul className="space-y-2">
              {dayEvents.map((event) => (
                <li key={event.id} className="card flex gap-4">
                  <div className="w-14 shrink-0 text-center">
                    <span className="block rounded-lg bg-brand-50 py-1 text-sm font-bold text-brand-700">
                      {formatTime(event.starts_at, tz)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold break-words">{event.title}</p>
                    {event.location && <p className="text-sm text-stone-600">📍 {event.location}</p>}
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
                    <button className="btn-icon" aria-label={`Supprimer « ${event.title} »`}>
                      ✕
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
