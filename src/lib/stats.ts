import { todayIn } from "@/lib/time";

/** Jours (AAAA-MM-JJ) des n derniers jours, du plus ancien à aujourd'hui, dans le fuseau donné. */
export function lastDays(n: number, tz: string) {
  const out: string[] = [];
  const now = Date.now();
  for (let i = n - 1; i >= 0; i--) out.push(todayIn(tz, new Date(now - i * 86_400_000)));
  return [...new Set(out)];
}

/** Mois (AAAA-MM) des n derniers mois, du plus ancien au mois en cours. */
export function lastMonths(n: number, tz: string) {
  const [y, m] = todayIn(tz).split("-").map(Number) as [number, number];
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export const shortDay = (day: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${day}T00:00:00Z`));

export const shortMonth = (month: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "short" }).format(new Date(`${month}-01T00:00:00Z`)).replace(".", "");

/** Recettes et dépenses par mois. */
export function monthlyFinance(rows: { kind: string; amount: number; occurred_on: string }[], months: string[]) {
  const map = new Map(months.map((m) => [m, { income: 0, expense: 0 }]));
  for (const r of rows) {
    const slot = map.get(r.occurred_on.slice(0, 7));
    if (slot) slot[r.kind === "income" ? "income" : "expense"] += Number(r.amount);
  }
  return months.map((m) => ({ month: m, ...map.get(m)! }));
}

/** Instant ISO situé n jours avant maintenant. */
export const daysAgoIso = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
