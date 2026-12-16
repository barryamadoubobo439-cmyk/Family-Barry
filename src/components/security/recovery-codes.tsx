"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { generateRecoveryCodes } from "@/lib/security-actions";

const fileText = (codes: string[], email: string) =>
  [
    "Family Barry — codes de secours",
    `Compte : ${email}`,
    `Créés le : ${new Date().toLocaleString("fr-FR")}`,
    "",
    "Chaque code ne sert qu'une fois. Il remplace le code à 6 chiffres si vous perdez",
    "tous vos appareils : page « Vérification » › « Utiliser un code de secours ».",
    "Rangez cette feuille en lieu sûr, hors de votre téléphone.",
    "",
    ...codes.map((c, i) => `${String(i + 1).padStart(2, " ")}. ${c}`),
    "",
  ].join("\n");

/**
 * Création des codes de secours. Les codes ne sont affichés qu'une fois : la base n'en garde
 * qu'une empreinte (bcrypt), personne ne peut les relire ensuite, pas même le fondateur.
 */
export function RecoveryCodes({ email, codesLeft, blocked }: { email: string; codesLeft: number; blocked?: string }) {
  const router = useRouter();
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function generate() {
    if (codesLeft > 0 && !window.confirm("Créer de nouveaux codes ? Les anciens cesseront immédiatement de fonctionner.")) return;
    setError("");
    start(async () => {
      const r = await generateRecoveryCodes();
      if (r?.error) setError(r.error);
      else if (r?.codes) {
        setCodes(r.codes);
        setSaved(false);
      }
    });
  }

  function download() {
    if (!codes) return;
    const url = URL.createObjectURL(new Blob([fileText(codes, email)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "family-barry-codes-de-secours.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  function print() {
    if (!codes) return;
    const w = window.open("", "_blank", "width=600,height=700");
    if (!w) return;
    const pre = w.document.createElement("pre");
    pre.style.cssText = "font:16px/1.6 monospace;padding:24px;white-space:pre-wrap";
    pre.textContent = fileText(codes, email);
    w.document.body.appendChild(pre);
    w.document.title = "Family Barry — codes de secours";
    w.print();
  }

  async function copy() {
    if (!codes) return;
    await navigator.clipboard.writeText(fileText(codes, email)).catch(() => undefined);
    setCopied(true);
  }

  if (codes && !saved) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Notez-les maintenant :</strong> ces codes ne seront plus jamais affichés. Chaque code ne sert qu’une fois.
        </p>
        <ol className="grid grid-cols-2 gap-2 rounded-xl border border-stone-200 bg-white p-3 font-mono text-sm" aria-label="Codes de secours">
          {codes.map((c) => (
            <li key={c} className="text-center tracking-wider">
              {c}
            </li>
          ))}
        </ol>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className="btn-secondary" onClick={download}>
            Télécharger
          </button>
          <button type="button" className="btn-secondary" onClick={print}>
            Imprimer
          </button>
          <button type="button" className="btn-secondary" onClick={copy}>
            {copied ? "Copié ✓" : "Copier"}
          </button>
        </div>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => {
            setSaved(true);
            setCodes(null);
            router.refresh();
          }}
        >
          J’ai rangé mes codes en lieu sûr
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-sm">
        {codesLeft > 0 ? (
          <>
            ✅ <strong>{codesLeft}</strong> code{codesLeft > 1 ? "s" : ""} de secours encore valable{codesLeft > 1 ? "s" : ""}.
          </>
        ) : (
          <>⚠️ Aucun code de secours : créez-en maintenant.</>
        )}
      </p>
      {blocked ? (
        <p className="rounded-xl bg-stone-100 px-3 py-2 text-sm text-stone-700">{blocked}</p>
      ) : (
        <button type="button" className={codesLeft > 0 ? "btn-secondary w-full" : "btn-primary w-full"} onClick={generate} disabled={pending}>
          {pending ? "Création…" : codesLeft > 0 ? "Remplacer mes codes de secours" : "Créer mes 10 codes de secours"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
