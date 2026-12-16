import Link from "next/link";
import { connection } from "next/server";
import { fmtBytes, fmtDate, fmtNumber, founderErrorMessage, getFounderContext } from "@/lib/founder";
import { healthChecks, timedRpc } from "@/lib/health";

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

function Stat({ label, value, hint, href, alert }: { label: string; value: string; hint?: string; href?: string; alert?: boolean }) {
  const body = (
    <>
      <p className="text-xs font-medium tracking-wide text-stone-500 uppercase">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${alert ? "text-red-700" : "text-stone-900"}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 hover:border-brand-300">
      {body}
    </Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
}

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
  const max = Math.max(1, ...o.signups_14d.map((d) => d.n));
  const storageBytes = Object.values(o.storage).reduce((s, b) => s + Number(b.bytes), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Bonjour {profile.display_name} 👑</h1>
        <p className="text-sm text-stone-600">Vue d’ensemble de la plateforme Family Barry.</p>
      </div>

      <section aria-label="Statistiques" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Utilisateurs" value={fmtNumber(o.users)} hint={`+${o.users_new_7d} en 7 jours`} href="/fondateur/utilisateurs" />
        <Stat label="Actifs (7 j)" value={fmtNumber(o.users_active_7d)} hint={`${o.mfa_users} avec double authentification`} />
        <Stat label="Familles" value={fmtNumber(o.families)} hint={`${o.families_active_7d} actives en 7 jours`} href="/fondateur/familles" />
        <Stat label="Sans famille" value={fmtNumber(o.users_without_family)} hint="Inscrits non rattachés" />
        <Stat label="Messages (7 j)" value={fmtNumber(o.messages_7d)} hint={`${fmtNumber(o.messages_total)} au total`} />
        <Stat label="Appels (7 j)" value={fmtNumber(o.calls_7d)} hint={`${o.meetings_7d} réunions · ${o.meetings_active} en cours`} />
        <Stat label="Opérations financières" value={fmtNumber(o.finance_entries)} />
        <Stat label="Appareils notifiés" value={fmtNumber(o.push_devices)} />
        <Stat
          label="Signalements ouverts"
          value={fmtNumber(o.reports_open)}
          href="/fondateur/signalements"
          alert={o.reports_open > 0}
        />
        <Stat label="Incidents (24 h)" value={fmtNumber(o.incidents_24h)} href="/fondateur/journal?vue=incidents" alert={o.incidents_24h > 0} />
        <Stat label="Comptes suspendus" value={fmtNumber(o.accounts_suspended)} href="/fondateur/utilisateurs?statut=suspended" />
        <Stat label="Familles suspendues" value={fmtNumber(o.families_suspended)} />
      </section>

      <section className="card space-y-3" aria-label="Inscriptions sur 14 jours">
        <h2 className="font-semibold">Inscriptions des 14 derniers jours</h2>
        <div className="flex h-28 items-end gap-1" role="img" aria-label={o.signups_14d.map((d) => `${d.day} : ${d.n}`).join(", ")}>
          {o.signups_14d.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[10px] text-stone-500">{d.n || ""}</span>
              <div className="w-full rounded-t bg-brand-500" style={{ height: `${Math.max(2, (d.n / max) * 80)}px`, opacity: d.n ? 1 : 0.2 }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[10px] text-stone-500">
          <span>{fmtDate(o.signups_14d[0]?.day, false)}</span>
          <span>Aujourd’hui</span>
        </div>
      </section>

      <section className="card space-y-3" aria-label="État des serveurs">
        <h2 className="font-semibold">État des serveurs</h2>
        <ul className="divide-y divide-stone-100">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                {c.ok === true ? "🟢" : c.ok === false ? "🔴" : "⚪"} {c.label}
              </span>
              <span className="text-right text-stone-600">{c.detail}</span>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 py-2 text-sm">
            <span>💾 Stockage des fichiers</span>
            <span className="text-right text-stone-600">
              {fmtBytes(storageBytes)} · base {fmtBytes(Number(o.db_bytes))}
            </span>
          </li>
        </ul>
      </section>

      <section className="card space-y-2" aria-label="Derniers incidents">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Dernières erreurs techniques</h2>
          <Link href="/fondateur/journal?vue=incidents" className="text-sm text-brand-700">
            Tout voir
          </Link>
        </div>
        {(incidents as { id: number; at: string; message: string; path: string | null; source: string }[] | null)?.length ? (
          <ul className="space-y-2 text-sm">
            {(incidents as { id: number; at: string; message: string; path: string | null; source: string }[]).map((i) => (
              <li key={i.id} className="rounded-lg bg-stone-50 px-3 py-2">
                <p className="text-xs text-stone-500">
                  {fmtDate(i.at)} · {i.source === "server" ? "serveur" : "téléphone"} · {i.path ?? "—"}
                </p>
                <p className="break-words">{i.message}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">Aucune erreur enregistrée. 👍</p>
        )}
      </section>
    </div>
  );
}
