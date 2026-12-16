"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/client";

type Factor = { id: string; friendly_name?: string | null; factor_type: string; status: string; created_at: string };

function mfaError(message: string | undefined) {
  const m = (message ?? "").toLowerCase();
  if (m.includes("invalid") || m.includes("expired")) return "Code incorrect ou expiré. Saisissez le code affiché maintenant.";
  if (m.includes("mismatch")) return "Votre connexion internet a changé pendant la vérification. Réessayez.";
  if (m.includes("rate") || m.includes("too many")) return "Trop d’essais. Patientez une minute.";
  if (m.includes("disabled") || m.includes("not enabled")) return "La double authentification n’est pas activée sur le serveur.";
  return "Échec de la vérification. Réessayez.";
}

function CodeInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <input
      id={id}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      required
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      className="input text-center font-mono text-2xl tracking-[0.4em]"
      placeholder="••••••"
    />
  );
}

/**
 * Demande + vérification du code. Supabase exige la même adresse IP pour les deux étapes :
 * sur un réseau mobile, l'adresse peut changer entre les deux, on recommence alors une fois.
 */
async function challengeAndVerify(factorId: string, code: string) {
  const auth = getBrowserClient().auth.mfa;
  let result = await auth.challengeAndVerify({ factorId, code });
  for (let i = 0; i < 2 && result.error && /ip.address|mismatch/i.test(`${result.error.code ?? ""} ${result.error.message}`); i++) {
    result = await auth.challengeAndVerify({ factorId, code });
  }
  return result;
}

/** Saisie du code à 6 chiffres de l'application d'authentification (session de niveau aal2). */
export function MfaVerify({ next }: { next?: string }) {
  const router = useRouter();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getBrowserClient()
      .auth.mfa.listFactors()
      .then(({ data }) => {
        const totp = (data?.totp ?? []) as Factor[];
        setFactors(totp);
        if (totp[0]) setFactorId(totp[0].id);
      });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error: err } = await challengeAndVerify(factorId, code);
    setBusy(false);
    if (err) {
      setError(mfaError(err.message));
      setCode("");
      return;
    }
    if (next) router.replace(next);
    router.refresh();
  }

  if (!factors) return <p className="text-sm text-stone-500">Chargement…</p>;
  if (!factors.length) return <p className="text-sm text-stone-600">Aucune application d’authentification n’est liée à ce compte.</p>;

  return (
    <form onSubmit={submit} className="space-y-4">
      {factors.length > 1 && (
        <div>
          <label htmlFor="factor" className="label">
            Appareil
          </label>
          <select id="factor" className="input" value={factorId} onChange={(e) => setFactorId(e.target.value)}>
            {factors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.friendly_name || "Application d’authentification"}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="mfa-code" className="label">
          Code à 6 chiffres
        </label>
        <CodeInput id="mfa-code" value={code} onChange={setCode} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy || code.length !== 6}>
        {busy ? "Vérification…" : "Valider"}
      </button>
    </form>
  );
}

/** Ajout d'une application d'authentification (Google Authenticator, Microsoft Authenticator, 2FAS…). */
export function MfaEnroll({ onDone, defaultName = "Mon téléphone" }: { onDone?: () => void; defaultName?: string }) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [enrollment, setEnrollment] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const start = useCallback(async () => {
    setBusy(true);
    setError("");
    const supabase = getBrowserClient();
    // Retire les ajouts commencés mais jamais validés (sinon le serveur refuse un nouveau).
    const { data: list } = await supabase.auth.mfa.listFactors();
    for (const f of (list?.all ?? []) as Factor[]) {
      if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error: err } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `${name.trim() || "Téléphone"} (${new Date().toLocaleDateString("fr-FR")})`.slice(0, 60),
      issuer: "Family Barry",
    });
    setBusy(false);
    if (err || !data) {
      setError(mfaError(err?.message));
      return;
    }
    setEnrollment({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }, [name]);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollment) return;
    setBusy(true);
    setError("");
    const { error: err } = await challengeAndVerify(enrollment.id, code);
    setBusy(false);
    if (err) {
      setError(mfaError(err.message));
      setCode("");
      return;
    }
    setEnrollment(null);
    setCode("");
    onDone?.();
    router.refresh();
  }

  if (!enrollment) {
    return (
      <div className="space-y-3">
        <div>
          <label htmlFor="factor-name" className="label">
            Nom de l’appareil
          </label>
          <input id="factor-name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="button" className="btn-primary w-full" onClick={start} disabled={busy}>
          {busy ? "Préparation…" : "Lier une application d’authentification"}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={verify} className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
        <li>Ouvrez Google Authenticator, Microsoft Authenticator ou 2FAS sur votre téléphone.</li>
        <li>Ajoutez un compte en scannant ce code (ou saisissez la clé ci-dessous).</li>
        <li>Tapez le code à 6 chiffres affiché.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enrollment.qr} alt="Code QR à scanner" className="mx-auto h-48 w-48 rounded-xl border border-stone-200 bg-white p-2" />
      <p className="break-all rounded-lg bg-stone-100 px-3 py-2 text-center font-mono text-xs" aria-label="Clé secrète">
        {enrollment.secret}
      </p>
      <div>
        <label htmlFor="enroll-code" className="label">
          Code à 6 chiffres
        </label>
        <CodeInput id="enroll-code" value={code} onChange={setCode} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy || code.length !== 6}>
        {busy ? "Vérification…" : "Activer"}
      </button>
    </form>
  );
}

/**
 * Liste des appareils liés, avec suppression (exige une session déjà vérifiée).
 * `lockedBefore` : pendant un délai de sécurité, les appareils plus anciens que son début ne peuvent pas
 * être retirés (la base le refuse aussi) — un intrus qui ajoute son appareil ne peut pas chasser le vôtre.
 */
export function MfaFactors({ lockedBefore, lockedUntil }: { lockedBefore?: string | null; lockedUntil?: string | null } = {}) {
  const router = useRouter();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data } = await getBrowserClient().auth.mfa.listFactors();
    setFactors(((data?.all ?? []) as Factor[]).filter((f) => f.status === "verified"));
  }, []);
  useEffect(() => {
    // Chargement initial des appareils liés.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function remove(f: Factor) {
    if (factors && factors.length <= 1) {
      setError("Gardez au moins un appareil : ajoutez-en un autre avant de retirer celui-ci.");
      return;
    }
    if (!window.confirm(`Retirer « ${f.friendly_name ?? "cet appareil"} » ?`)) return;
    setError("");
    const { error: err } = await getBrowserClient().auth.mfa.unenroll({ factorId: f.id });
    if (err) setError("Suppression refusée (délai de sécurité, dernier appareil ou code à revalider).");
    await load();
    router.refresh();
  }

  if (!factors) return <p className="text-sm text-stone-500">Chargement…</p>;
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
        {factors.map((f) => {
          const frozen = Boolean(lockedBefore && new Date(f.created_at) < new Date(lockedBefore));
          return (
            <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">🔐 {f.friendly_name || "Application d’authentification"}</span>
                <span className="text-xs text-stone-500">Ajouté le {new Date(f.created_at).toLocaleDateString("fr-FR")}</span>
              </span>
              {factors.length <= 1 ? (
                <span className="shrink-0 text-xs text-stone-400">Dernier appareil</span>
              ) : frozen ? (
                <span className="shrink-0 text-right text-xs text-stone-400">
                  Protégé jusqu’au{" "}
                  {lockedUntil ? new Date(lockedUntil).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                </span>
              ) : (
                <button type="button" className="shrink-0 text-xs font-medium text-red-700" onClick={() => remove(f)}>
                  Retirer
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {factors.length < 2 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Conseil : liez un <strong>second appareil</strong> (un autre téléphone ou une tablette rangée en lieu sûr). Si
          vous perdez votre téléphone, il vous permettra d’entrer quand même.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {adding ? (
        <MfaEnroll
          defaultName="Appareil de secours"
          onDone={() => {
            setAdding(false);
            void load();
          }}
        />
      ) : (
        <button type="button" className="btn-secondary w-full" onClick={() => setAdding(true)}>
          Ajouter un appareil
        </button>
      )}
    </div>
  );
}
