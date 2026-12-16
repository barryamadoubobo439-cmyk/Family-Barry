import { ActionForm } from "@/components/form";
import { ConfirmButton } from "@/components/confirm-button";
import { MfaEnroll, MfaFactors } from "@/components/security/mfa";
import { RecoveryCodes } from "@/components/security/recovery-codes";
import { COOLDOWN_REASON, EVENT_LABEL, type SecurityStatus } from "@/lib/security";
import { lockdownAccount } from "@/lib/security-actions";
import Link from "next/link";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Conakry" });

/**
 * Centre de sécurité du compte : appareils, codes de secours, délai de sécurité, événements récents,
 * procédure de récupération. Partagé entre /securite (tous) et /fondateur/securite.
 */
export function SecurityCenter({
  status,
  email,
  isFounder,
  recovered,
}: {
  status: SecurityStatus;
  email: string;
  isFounder: boolean;
  recovered?: boolean;
}) {
  const mfaOn = status.factors > 0;
  const cooldown = status.cooldown_until;
  const checks = [
    { ok: mfaOn, label: "Double authentification activée" },
    { ok: status.factors >= 2, label: "Au moins deux appareils liés (téléphone + ordinateur ou 2ᵉ téléphone)" },
    { ok: status.codes_left > 0, label: "Codes de secours créés et rangés hors du téléphone" },
  ];

  return (
    <div className="space-y-4">
      {recovered && (
        <section className="card space-y-2 border-emerald-300 bg-emerald-50" role="status">
          <h2 className="font-semibold text-emerald-900">✅ Compte récupéré</h2>
          <p className="text-sm text-emerald-900">
            Vos anciens appareils ont été retirés et toutes les autres connexions fermées. Liez dès maintenant votre
            nouvel appareil ci-dessous, puis créez de nouveaux codes de secours. Par sécurité, les actions sensibles
            {isFounder ? " (transfert du statut de fondateur, suppression de comptes)" : ""} restent gelées 72 h.
          </p>
        </section>
      )}

      {cooldown && (
        <section className="card space-y-3 border-amber-300 bg-amber-50">
          <h2 className="font-semibold text-amber-900">⏳ Délai de sécurité jusqu’au {fmt(cooldown)}</h2>
          <p className="text-sm text-amber-900">
            Raison : {COOLDOWN_REASON[status.cooldown_reason ?? ""] ?? "changement de sécurité"}. Pendant ce délai, vos
            appareils plus anciens ne peuvent pas être retirés, vos codes de secours ne peuvent pas être remplacés
            {isFounder ? " et le statut de fondateur ne peut être ni transféré ni utilisé pour supprimer des comptes" : ""}.
            Ainsi, une personne qui aurait pris la main ne peut pas vous évincer.
          </p>
          <p className="text-sm text-amber-900">
            <strong>Ce n’était pas vous ?</strong> Verrouillez : toutes les autres connexions sont fermées immédiatement,
            puis changez votre mot de passe.
          </p>
          <LockdownButton />
        </section>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">🧭 Niveau de protection</h2>
        <ul className="space-y-1 text-sm">
          {checks.map((c) => (
            <li key={c.label} className={c.ok ? "text-emerald-800" : "text-amber-900"}>
              {c.ok ? "✅" : "⚠️"} {c.label}
            </li>
          ))}
        </ul>
        <p className="text-xs text-stone-500">
          Avec ces trois protections, la perte, le vol ou la panne d’un téléphone ne vous coupe jamais de votre compte.
        </p>
      </section>

      <section className="card space-y-3" id="appareils">
        <h2 className="font-semibold">🔐 Appareils de double authentification</h2>
        {mfaOn ? (
          <>
            <p className="text-sm text-stone-600">
              Chacun de ces appareils peut fournir le code à 6 chiffres. Ils sont tous équivalents : aucun n’est
              « principal ».
            </p>
            <MfaFactors lockedBefore={status.cooldown_started_at} lockedUntil={cooldown} />
          </>
        ) : (
          <>
            <p className="text-sm text-stone-600">
              Ajoutez un code à 6 chiffres à votre mot de passe : même si quelqu’un découvre votre mot de passe, il ne
              pourra pas entrer.
            </p>
            <MfaEnroll />
          </>
        )}
      </section>

      {mfaOn && (
        <section className="card space-y-3" id="codes">
          <h2 className="font-semibold">🛟 Codes de secours</h2>
          <p className="text-sm text-stone-600">
            10 codes à usage unique qui remplacent le code à 6 chiffres si vous perdez <strong>tous</strong> vos
            appareils. Imprimez-les ou notez-les sur papier et rangez-les chez vous — pas dans le téléphone.
          </p>
          <RecoveryCodes
            email={email}
            codesLeft={status.codes_left}
            blocked={
              cooldown && status.codes_left > 0
                ? `Remplacement possible après le délai de sécurité (${fmt(cooldown)}). Vos codes actuels restent valables.`
                : undefined
            }
          />
          {status.codes_generated_at && (
            <p className="text-xs text-stone-500">Codes créés le {fmt(status.codes_generated_at)}.</p>
          )}
        </section>
      )}

      <section className="card space-y-2">
        <h2 className="font-semibold">📱 Changer de téléphone</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
          <li>Gardez l’ancien téléphone pour l’instant. Sur le nouveau, installez Google Authenticator, Microsoft Authenticator ou 2FAS.</li>
          <li>
            Ici, « Ajouter un appareil » : scannez le code QR avec le <strong>nouveau</strong> téléphone et tapez son code.
          </li>
          <li>
            Un délai de sécurité de 72 h commence : l’ancien appareil ne peut être retiré qu’après (une alerte est
            envoyée sur vos appareils). Ensuite, retirez-le s’il est vendu ou perdu.
          </li>
          <li>Ancien téléphone déjà perdu ou en panne ? Utilisez un code de secours (voir plus bas).</li>
        </ol>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">💻 Utiliser un ordinateur ou un autre téléphone</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
          <li>
            <strong>Autre téléphone ou tablette</strong> : liez-le comme second appareil et rangez-le à la maison. Il
            fonctionne même sans carte SIM ni internet (le code est calculé hors ligne).
          </li>
          <li>
            <strong>Ordinateur</strong> : installez un gestionnaire de mots de passe qui génère les codes, par exemple
            KeePassXC (gratuit, Windows / Mac / Linux), Bitwarden ou 1Password. Ajoutez une entrée « Family Barry » et
            scannez ou collez la clé secrète affichée lors de l’ajout d’un appareil.
          </li>
          <li>
            <strong>Sauvegarde dans le nuage</strong> : Google Authenticator (compte Google) et Microsoft Authenticator
            peuvent sauvegarder vos codes ; un nouveau téléphone les retrouve après connexion. Protégez alors ce compte
            Google/Microsoft par sa propre validation en deux étapes.
          </li>
          <li>
            Vous pouvez vous connecter à Family Barry depuis n’importe quel navigateur : seul le code à 6 chiffres
            (ou un code de secours) est demandé en plus du mot de passe.
          </li>
        </ul>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">🧯 Si vous perdez tous vos appareils</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
          <li>
            Connectez-vous avec votre mot de passe (oublié ? « Mot de passe oublié ? » envoie un lien à {email}).
          </li>
          <li>
            Sur la page de vérification, choisissez « Utiliser un code de secours » et tapez l’un de vos codes papier.
            Vos anciens appareils sont retirés, les autres connexions fermées ; liez ensuite votre nouvel appareil.
          </li>
          <li>
            5 codes erronés bloquent la récupération 1 heure et vous alertent : impossible de deviner un code (31¹⁰
            combinaisons).
          </li>
          {isFounder ? (
            <li>
              <strong>Plus aucun code de secours ?</strong> Dernier recours, réservé au propriétaire du projet
              Supabase : ouvrez le tableau de bord Supabase › SQL Editor et exécutez{" "}
              <code className="rounded bg-stone-100 px-1 text-xs">select private.emergency_reset_mfa(&apos;{email}&apos;);</code>.
              Cette commande n’existe que dans la console (aucune page de l’application ne peut l’appeler), elle est
              inscrite au journal et déclenche un délai de sécurité de 72 h. Protégez donc votre compte Supabase et votre
              compte GitHub par leur propre double authentification.
            </li>
          ) : (
            <li>
              <strong>Plus aucun code de secours ?</strong> Contactez l’administrateur de la plateforme Family Barry :
              après vérification de votre identité, il peut réinitialiser votre double authentification.
            </li>
          )}
        </ol>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">🗒️ Événements de sécurité (30 jours)</h2>
        {status.events.length ? (
          <ul className="divide-y divide-stone-100 text-sm">
            {status.events.map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>
                  {EVENT_LABEL[e.kind] ?? e.kind}
                  {typeof e.details?.name === "string" ? ` · ${e.details.name}` : ""}
                </span>
                <span className="text-xs text-stone-500">{fmt(e.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">Aucun événement récent.</p>
        )}
        <p className="text-xs text-stone-500">
          Chaque événement envoie aussi une notification à vos appareils où les notifications sont activées.
        </p>
      </section>

      {!cooldown && mfaOn && (
        <section className="card space-y-2">
          <h2 className="font-semibold">🚨 Activité suspecte ?</h2>
          <p className="text-sm text-stone-600">
            Fermez toutes les autres connexions et gelez les actions sensibles 72 h, puis{" "}
            <Link href="/nouveau-mot-de-passe" className="font-medium text-brand-700 underline">
              changez votre mot de passe
            </Link>
            .
          </p>
          <LockdownButton />
        </section>
      )}
    </div>
  );
}

function LockdownButton() {
  return (
    <ActionForm action={lockdownAccount}>
      <ConfirmButton
        className="btn-danger w-full"
        message="Fermer toutes les autres connexions et geler les actions sensibles pendant 72 h ?"
      >
        Ce n’était pas moi : verrouiller
      </ConfirmButton>
    </ActionForm>
  );
}
