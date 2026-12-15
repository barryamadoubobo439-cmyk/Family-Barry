import "server-only";
import { cookies } from "next/headers";

export const TZ_COOKIE = "fb_tz";

/** Fuseau horaire du navigateur (cookie posé par <TimezoneSync />). */
export async function getTimeZone(): Promise<string> {
  const value = (await cookies()).get(TZ_COOKIE)?.value;
  if (value) {
    try {
      new Intl.DateTimeFormat("fr-FR", { timeZone: value });
      return value;
    } catch {}
  }
  return "UTC";
}

/** Date du jour au format AAAA-MM-JJ dans le fuseau donné. */
export function todayIn(timeZone: string, date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

export function formatDateTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );
}

export function formatDayHeading(iso: string, timeZone: string) {
  const text = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "2026-12-24" -> "mer. 24 déc." (sans décalage de fuseau). */
export function formatDueDate(day: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${day}T00:00:00Z`));
}

export function dayKey(iso: string, timeZone: string) {
  return todayIn(timeZone, new Date(iso));
}

/** Instant (ISO) correspondant à minuit aujourd'hui dans le fuseau donné. */
export function startOfTodayIso(timeZone: string, now = new Date()): string {
  const day = todayIn(timeZone, now);
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(now)
      .find((p) => p.type === "timeZoneName")
      ?.value.replace("GMT", "") || "+00:00";
  return new Date(`${day}T00:00:00${offset}`).toISOString();
}

/** Heure actuelle « HH:MM » dans le fuseau donné. */
export function nowTimeIn(timeZone: string, date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

/** Date complète en toutes lettres : « lundi 15 décembre 2026 ». */
export function formatLongDate(day: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${day}T00:00:00Z`));
}
