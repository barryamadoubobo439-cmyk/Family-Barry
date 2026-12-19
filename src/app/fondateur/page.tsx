import Link from "next/link";
import { connection } from "next/server";
import { fmtBytes, fmtDate, fmtNumber, founderErrorMessage, getFounderContext } from "@/lib/founder";
import { healthChecks, timedRpc } from "@/lib/health";
import { Icon } from "@/components/icons";
import { AreaChart, Donut } from "@/components/ui/charts";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { shortDay } from "@/lib/stats";

const BUCKET_COLORS = ["#7d57fb", "#ff7a45", "#10b981", "#38bdf8", "#f59e0b", "#f43f5e"];
const BUCKET_LABEL: Record<string, string> = { avatars: "Photos de profil", "voice-messages": "Messages vocaux", "message-photos": "Photos des messages", "message-files": "Fichiers des messages" };

type Overview = {
  users: number;
  users_new_7d: number;
  users_active_7d: number;
  users_without_family: number;
  mfa_users: number;
  families: number;
  families_active_7d: number;
  messages_7d: number;
  messages_total: number;
  calls_7d: number;
  meetings_7d: number;
  meetings_active: number;
  finance_entries: number;
  push_devices: number;
  accounts_suspended: number;
  families_suspended: number;
  reports_open: number;
  incidents_24h: number;
  storage: Record<string, { files: number; bytes: number }>;
  db_bytes: number;
  signups_14d: { day: string; n: number }[];
};

export default async function FounderDashboard() {
  await connection();
  const { supabase, profile } = await getFounderContext();
  const { data, error, latency } = await timedRpc(supabase, "founder_overview");
  if (error || !data) return <p className="card text-red-700">{founderErrorMessage(error)}</p>;
  const o = data as Overview;

  const [checks, { data: incidents }] = await Promise.all([
    healthChecks(latency, true),
    supabase.rpc("founder_incidents", { p_limit: 5 }),
  ]);
  const storageBytes = Object.values(o.storage).reduce((s, b) => s + Number(b.bytes), 0);
  const signups = o.signups_14d.map((d) => ({ label: shortDay(String(d.day).slice(0, 10)), value: Number(d.n) }));
  const signupsTotal = signups.reduce((s, d) => s + d.value, 0);
  const okCount = checks.filter((c) => c.ok === true).length;
  const badCount = checks.filter((c) => c.ok === false).length;
  const buckets = Object.entries(o.storage).map(([k, v], i) => ({
    label: BUCKET_LABEL[k] ?? k,
    value: Number(v.bytes),
    files: Number(v.files),
    color: BUCKET_COLORS[i % BUCKET_COLORS.length],
  }));
  type Incident = { id: number; at: string; message: string; path: string | null; source: string };
  const incidentList = (incidents as Incident[] | null) ?? [];

  return (
    <div className="space-y-6">
      <section className="fb-night rise relative overflow-hidden rounded-[2rem] bg-[#0d0b1d] p-5 text-white shadow-[var(--shadow-pop)] sm:p-7">
        <div aria-hidden className="bg-aurora aurora-animated absolute inset-0 opacity-60" />
        <div aria-hidden className="absolute -right-10 -bottom-24 h-64 w-64 rounded-full bg-[#ffb23f]/30 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-white/70 uppercase">Vue d’ensemble de la plateforme</p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl">Bonjour {profile.display_name} 👑</h1>
            <p className="mt-1 text-sm text-white/80">
              {fmtNumber(o.users)} utilisateurs · {fmtNumber(o.families)} familles · {fmtNumber(o.messages_total)} messages
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm font-semibold">
            <span className={`flex items-center gap-2 rounded-full px-3 py-1.5 backdrop-blur ${badCount ? "bg-red-500/30" : "bg-white/15"}`}>
              <span className={`h-2 w-2 rounded-full ${badCount ? "bg-red-300" : "animate-pulse bg-emerald-300"}`} />
              {badCount ? `${badCount} service(s) en panne` : `${okCount} services opérationnels`}
            </span>
            {o.reports_open > 0 && (
              <Link href="/fondateur/signalements" className="flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur hover:bg-white/25">
                <Icon name="flag" className="h-4 w-4" /> {o.reports_open} signalement(s)
              </Link>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Statistiques" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard index={0} icon="users" label="Utilisateurs" value={o.users} hint={`+${o.users_new_7d} en 7 jours`} href="/fondateur/utilisateurs" trend={{ value: o.users_new_7d, label: "Nouveaux en 7 jours" }} />
        <StatCard index={1} icon="sparkles" tone="sun" label="Actifs (7 j)" value={o.users_active_7d} hint={`${o.mfa_users} avec double authentification`} />
        <StatCard index={2} icon="home" tone="mint" label="Familles" value={o.families} hint={`${o.families_active_7d} actives en 7 jours`} href="/fondateur/familles" />
        <StatCard index={3} icon="user" tone="ink" label="Sans famille" value={o.users_without_family} hint="Inscrits non rattachés" />
        <StatCard index={4} icon="chat" tone="sky" label="Messages (7 j)" value={o.messages_7d} hint={`${fmtNumber(o.messages_total)} au total`} />
        <StatCard index={5} icon="phone" tone="violet" label="Appels (7 j)" value={o.calls_7d} hint={`${o.meetings_7d} réunions · ${o.meetings_active} en cours`} />
        <StatCard index={6} icon="wallet" tone="amber" label="Opérations financières" value={o.finance_entries} />
        <StatCard index={7} icon="bell" tone="rose" label="Appareils notifiés" value={o.push_devices} />
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card rise lg:col-span-2" style={{ "--i": 8 } as React.CSSProperties} aria-label="Inscriptions sur 14 jours">
          <div className="mb-4 flex items-end justify-between gap-2">
            <div>
              <h2 className="section-title flex items-center gap-2.5">
                <Icon name="trend" className="h-5 w-5 text-brand-600" /> Inscriptions
              </h2>
              <p className="text-sm text-stone-500">14 derniers jours</p>
            </div>
            <p className="font-display text-3xl leading-none font-bold tabular-nums">{signupsTotal}</p>
          </div>
          <AreaChart id="signups" data={signups} height={170} ariaLabel={o.signups_14d.map((d) => `${d.day} : ${d.n}`).join(", ")} />
        </section>

        <section className="card rise flex flex-col" style={{ "--i": 9 } as React.CSSProperties} aria-label="Stockage">
          <h2 className="section-title flex items-center gap-2.5">
            <Icon name="image" className="h-5 w-5 text-brand-600" /> Stockage
          </h2>
          <div className="my-4 flex justify-center">
            <Donut
              parts={buckets.length ? buckets : [{ label: "Vide", value: 1, color: "#cdcbdc" }]}
              center={
                <>
                  <span className="font-display text-lg font-bold">{fmtBytes(storageBytes)}</span>
                  <span className="text-[11px] text-stone-500">fichiers</span>
                </>
              }
            />
          </div>
          <ul className="space-y-1.5 text-sm">
            {buckets.map((b) => (
              <li key={b.label} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} /> {b.label}
                </span>
                <span className="text-stone-500 tabular-nums">
                  {fmtNumber(b.files)} · {fmtBytes(b.value)}
                </span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-2 border-t hairline pt-1.5">
              <span className="text-stone-600">Base de données</span>
              <span className="text-stone-500 tabular-nums">{fmtBytes(Number(o.db_bytes))}</span>
            </li>
          </ul>
        </section>
      </div>

      <section aria-label="Modération" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard index={10} icon="flag" tone="amber" label="Signalements ouverts" value={o.reports_open} href="/fondateur/signalements" alert={o.reports_open > 0} />
        <StatCard index={11} icon="journal" tone="ink" label="Incidents (24 h)" value={o.incidents_24h} href="/fondateur/journal?vue=incidents" alert={o.incidents_24h > 0} />
        <StatCard index={12} icon="shield" tone="rose" label="Comptes suspendus" value={o.accounts_suspended} href="/fondateur/utilisateurs?statut=suspended" />
        <StatCard index={13} icon="home" tone="rose" label="Familles suspendues" value={o.families_suspended} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card rise space-y-3" style={{ "--i": 14 } as React.CSSProperties} aria-label="État des serveurs">
          <h2 className="section-title flex items-center gap-2.5">
            <Icon name="monitor" className="h-5 w-5 text-brand-600" /> État des serveurs
          </h2>
          <ul className="space-y-2">
            {checks.map((c) => (
              <li key={c.label} className="surface-2 flex items-center justify-between gap-3 rounded-2xl border hairline px-3 py-2.5 text-sm">
                <span className="flex items-center gap-2.5 font-medium">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      c.ok === true ? "bg-emerald-500 shadow-[0_0_0_4px_rgb(16_185_129/0.18)]" : c.ok === false ? "bg-red-500 shadow-[0_0_0_4px_rgb(239_68_68/0.18)]" : "bg-stone-300"
                    }`}
                  />
                  {c.label}
                </span>
                <span className="text-right text-xs text-stone-500">{c.detail}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card rise space-y-3" style={{ "--i": 15 } as React.CSSProperties} aria-label="Derniers incidents">
          <div className="flex items-center justify-between">
            <h2 className="section-title flex items-center gap-2.5">
              <Icon name="journal" className="h-5 w-5 text-brand-600" /> Dernières erreurs techniques
            </h2>
            <Link href="/fondateur/journal?vue=incidents" className="btn-ghost -mr-2 px-2.5 py-1.5 text-xs text-brand-700">
              Tout voir <Icon name="arrow" className="h-3.5 w-3.5" />
            </Link>
          </div>
          {incidentList.length ? (
            <ul className="space-y-2 text-sm">
              {incidentList.map((i) => (
                <li key={i.id} className="surface-2 rounded-2xl border hairline px-3 py-2">
                  <p className="text-xs text-stone-500">
                    {fmtDate(i.at)} · {i.source === "server" ? "serveur" : "téléphone"} · {i.path ?? "—"}
                  </p>
                  <p className="break-words">{i.message}</p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="check" title="Aucune erreur enregistrée" compact>
              Tout fonctionne normalement.
            </EmptyState>
          )}
        </section>
      </div>
    </div>
  );
}
