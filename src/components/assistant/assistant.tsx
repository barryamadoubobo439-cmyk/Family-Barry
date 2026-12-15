"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { confirmAssistantProposal } from "@/app/(app)/assistant/actions";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/finance";
import { formatMoney } from "@/lib/money";
import type { Proposal, Turn } from "@/lib/assistant/types";

type Member = { id: string; display_name: string };
type Status = "pending" | "saving" | "done" | "cancelled";
type Message =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; proposals: { p: Proposal; status: Status; note?: string }[] }
  | { id: string; role: "error"; text: string };

/* ------------------------------------------------------------ reconnaissance vocale */

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const noop = () => () => {};
const useCanListen = () => useSyncExternalStore(noop, () => recognitionCtor() !== null, () => false);

function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/FG\b/g, "francs guinéens"));
  u.lang = "fr-FR";
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith("fr"));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

const VOICE_KEY = "fb_assistant_voice";
const newId = () => Math.random().toString(36).slice(2);

const EXAMPLES_ADMIN = [
  "Amadou a payé 100 000 francs pour la cotisation",
  "Dépense de 250 000 pour le riz aujourd'hui",
  "Qui n'a pas encore payé la cotisation ?",
  "Quel est le total des dépenses ce mois-ci ?",
];
const EXAMPLES_MEMBER = [
  "Qui n'a pas encore payé la cotisation ?",
  "Quel est le total des dépenses ce mois-ci ?",
  "Combien reste-t-il dans la caisse ?",
  "Quelles sont les dernières dépenses ?",
];

/* ------------------------------------------------------------------- composant */

export function AssistantLauncher({ isAdmin, members }: { isAdmin: boolean; members: Member[] }) {
  const [open, setOpen] = useState(false);
  // Messagerie (téléphone) : le bouton masquerait la zone de rédaction.
  const inChat = usePathname()?.startsWith("/messages");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ouvrir l'Assistant IA Family Barry"
        className={`${inChat ? "hidden md:flex" : "flex"} fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 items-center gap-2 rounded-full bg-brand-600 py-3 pr-4 pl-3 font-semibold text-white shadow-lg shadow-brand-900/25 transition hover:bg-brand-700 active:scale-95 md:right-8 md:bottom-8`}
      >
        <MicIcon className="h-6 w-6" />
        <span className="text-sm">Assistant</span>
      </button>
      {open && <AssistantPanel isAdmin={isAdmin} members={members} onClose={() => setOpen(false)} />}
    </>
  );
}

function AssistantPanel({ isAdmin, members, onClose }: { isAdmin: boolean; members: Member[]; onClose: () => void }) {
  const router = useRouter();
  const canListen = useCanListen();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [interim, setInterim] = useState("");
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => (typeof window === "undefined" ? true : localStorage.getItem(VOICE_KEY) !== "off"));
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, interim, busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      recRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, [onClose]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;
      setInput("");
      setInterim("");
      const userMsg: Message = { id: newId(), role: "user", text };
      const history: Turn[] = [...messagesRef.current, userMsg]
        .filter((m): m is Extract<Message, { role: "user" | "assistant" }> => m.role !== "error")
        .map((m) => ({ role: m.role, text: m.text }))
        .slice(-10);
      setMessages((prev) => [...prev, userMsg]);
      setBusy(true);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ turns: history }),
        });
        const data = (await res.json().catch(() => ({}))) as { reply?: string; proposals?: Proposal[]; error?: string };
        if (!res.ok || !data.reply) {
          setMessages((prev) => [...prev, { id: newId(), role: "error", text: data.error ?? "L'assistant n'a pas pu répondre. Réessayez." }]);
          return;
        }
        setMessages((prev) => [
          ...prev,
          { id: newId(), role: "assistant", text: data.reply!, proposals: (data.proposals ?? []).map((p) => ({ p, status: "pending" as Status })) },
        ]);
        if (voiceOn) speak(data.reply);
      } catch {
        setMessages((prev) => [...prev, { id: newId(), role: "error", text: "Pas de connexion internet. Réessayez." }]);
      } finally {
        setBusy(false);
      }
    },
    [busy, voiceOn],
  );

  const startListening = () => {
    const Ctor = recognitionCtor();
    if (!Ctor || listening || busy) return;
    window.speechSynthesis?.cancel();
    const rec = new Ctor();
    rec.lang = "fr-FR";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalRef.current = "";
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalRef.current += r[0].transcript;
        else live += r[0].transcript;
      }
      setInterim((finalRef.current + " " + live).trim());
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setMessages((prev) => [...prev, { id: newId(), role: "error", text: "Le micro est bloqué. Autorisez-le dans les réglages du navigateur, ou écrivez votre demande." }]);
      } else if (e.error === "network") {
        setMessages((prev) => [...prev, { id: newId(), role: "error", text: "La reconnaissance vocale demande une connexion internet. Vous pouvez aussi écrire." }]);
      }
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      const said = finalRef.current.trim();
      setInterim("");
      if (said) void send(said);
    };
    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };
  const stopListening = () => recRef.current?.stop();

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    localStorage.setItem(VOICE_KEY, next ? "on" : "off");
    if (!next) window.speechSynthesis?.cancel();
  };

  const updateProposal = (msgId: string, index: number, patch: Partial<{ p: Proposal; status: Status; note?: string }>) =>
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.role === "assistant"
          ? { ...m, proposals: m.proposals.map((x, i) => (i === index ? { ...x, ...patch } : x)) }
          : m,
      ),
    );

  const confirm = async (msgId: string, index: number, p: Proposal) => {
    updateProposal(msgId, index, { status: "saving", note: undefined });
    try {
      const result = await confirmAssistantProposal(p);
      if (result.ok) {
        updateProposal(msgId, index, { status: "done", note: result.ok, p });
        if (voiceOn) speak(result.ok);
        router.refresh();
      } else {
        updateProposal(msgId, index, { status: "pending", note: result.error ?? "Échec de l'enregistrement." });
      }
    } catch {
      updateProposal(msgId, index, { status: "pending", note: "Pas de connexion. Réessayez." });
    }
  };

  const examples = isAdmin ? EXAMPLES_ADMIN : EXAMPLES_MEMBER;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Assistant IA Family Barry"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-stone-50 shadow-2xl sm:h-[80vh] sm:rounded-3xl"
      >
        <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-4 py-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
            <MicIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold leading-tight">Assistant IA</h2>
            <p className="truncate text-xs text-stone-500">{isAdmin ? "Parlez, je prépare, vous confirmez." : "Posez vos questions sur les finances."}</p>
          </div>
          <button
            type="button"
            onClick={toggleVoice}
            aria-pressed={voiceOn}
            aria-label={voiceOn ? "Couper la voix de l'assistant" : "Activer la voix de l'assistant"}
            className="rounded-full p-2 text-lg text-stone-500 hover:bg-stone-100"
          >
            {voiceOn ? "🔊" : "🔇"}
          </button>
          <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-full p-2 text-xl leading-none text-stone-500 hover:bg-stone-100">
            ✕
          </button>
        </header>

        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {messages.length === 0 && (
            <div className="space-y-3">
              <p className="rounded-2xl bg-white p-4 text-sm leading-relaxed text-stone-700 shadow-sm">
                Bonjour ! Touchez le micro et parlez normalement.
                {isAdmin
                  ? " Je prépare les recettes, dépenses et paiements de cotisation ; rien n'est enregistré sans votre confirmation."
                  : " Je réponds à vos questions sur les finances de la famille."}
              </p>
              <p className="px-1 text-xs font-semibold tracking-wide text-stone-500 uppercase">Exemples</p>
              <div className="flex flex-col gap-2">
                {examples.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => void send(ex)}
                    className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-sm text-stone-700 hover:border-brand-300"
                  >
                    « {ex} »
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-2 text-sm text-white">
                {m.text}
              </div>
            ) : m.role === "error" ? (
              <div key={m.id} role="alert" className="max-w-[90%] rounded-2xl bg-red-50 px-4 py-2 text-sm text-red-700">
                {m.text}
              </div>
            ) : (
              <div key={m.id} className="space-y-2">
                <div className="w-fit max-w-[90%] rounded-2xl rounded-bl-md bg-white px-4 py-2 text-sm whitespace-pre-line text-stone-800 shadow-sm">
                  {m.text}
                </div>
                {m.proposals.map((x, i) => (
                  <ProposalCard
                    key={x.p.id}
                    proposal={x.p}
                    status={x.status}
                    note={x.note}
                    members={members}
                    onChange={(p) => updateProposal(m.id, i, { p })}
                    onConfirm={(p) => void confirm(m.id, i, p)}
                    onCancel={() => updateProposal(m.id, i, { status: "cancelled", note: undefined })}
                  />
                ))}
              </div>
            ),
          )}

          {interim && (
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-brand-100 px-4 py-2 text-sm text-brand-900 italic">{interim}…</div>
          )}
          {busy && (
            <div className="flex w-fit items-center gap-1 rounded-2xl bg-white px-4 py-3 shadow-sm" aria-label="L'assistant réfléchit">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-brand-400" style={{ animationDelay: `${i * 150}ms` }} />
              ))}
            </div>
          )}
        </div>

        <footer className="border-t border-stone-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {canListen && (
            <div className="mb-3 flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={listening ? stopListening : startListening}
                disabled={busy}
                aria-label={listening ? "Arrêter l'écoute" : "Parler à l'assistant"}
                className={`relative flex h-16 w-16 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95 disabled:opacity-50 ${
                  listening ? "bg-red-500" : "bg-brand-600 hover:bg-brand-700"
                }`}
              >
                {listening && <span className="absolute inset-0 animate-ping rounded-full bg-red-400 opacity-60" />}
                <MicIcon className="relative h-7 w-7" />
              </button>
              <span className="text-xs text-stone-500">{listening ? "Je vous écoute… touchez pour terminer" : busy ? "Un instant…" : "Touchez pour parler"}</span>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={1000}
              placeholder={canListen ? "Ou écrivez votre demande…" : "Écrivez votre demande…"}
              aria-label="Votre demande"
              className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              Envoyer
            </button>
          </form>
        </footer>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- carte de confirmation */

function ProposalCard({
  proposal: p,
  status,
  note,
  members,
  onChange,
  onConfirm,
  onCancel,
}: {
  proposal: Proposal;
  status: Status;
  note?: string;
  members: Member[];
  onChange: (p: Proposal) => void;
  onConfirm: (p: Proposal) => void;
  onCancel: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [amountText, setAmountText] = useState(p.type === "delete" ? "" : String(p.amount));

  const title =
    p.type === "delete" ? "Supprimer une opération" : p.type === "payment" ? "Paiement de cotisation" : p.kind === "income" ? "Nouvelle recette" : "Nouvelle dépense";
  const tone =
    p.type === "delete" ? "border-red-200" : p.type === "entry" && p.kind === "expense" ? "border-amber-200" : "border-emerald-200";

  const commitAmount = (text: string) => {
    setAmountText(text);
    const n = Number(text.replace(/[^\d]/g, ""));
    if (p.type !== "delete" && Number.isSafeInteger(n) && n > 0) onChange({ ...p, amount: n });
  };
  const amountValid = p.type === "delete" || Number(amountText.replace(/[^\d]/g, "")) > 0;

  const rows: [string, string][] =
    p.type === "delete"
      ? [["Opération", p.summary]]
      : p.type === "payment"
        ? [
            ["Montant", formatMoney(p.amount)],
            ["Membre", p.memberName],
            ["Cotisation", p.contributionTitle],
            ["Date", formatDay(p.occurredOn)],
          ]
        : [
            ["Montant", formatMoney(p.amount)],
            ["Catégorie", p.category],
            ...(p.label ? ([["Libellé", p.label]] as [string, string][]) : []),
            ["Membre", p.memberName ?? "—"],
            ["Date", formatDay(p.occurredOn)],
          ];

  return (
    <div className={`rounded-2xl border-2 ${tone} bg-white p-4 shadow-sm`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">{title}</h3>
        {status === "done" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">✓ Enregistré</span>}
        {status === "cancelled" && <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-600">Annulé</span>}
        {(status === "pending" || status === "saving") && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">À confirmer</span>
        )}
      </div>

      {!editing || p.type === "delete" || status === "done" || status === "cancelled" ? (
        <dl className="space-y-1 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <dt className="text-stone-500">{k}</dt>
              <dd className={`text-right font-medium ${k === "Montant" ? "text-base font-bold" : ""}`}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="space-y-2 text-sm">
          <Field label="Montant (FG)">
            <input inputMode="numeric" value={amountText} onChange={(e) => commitAmount(e.target.value)} className="input" />
          </Field>
          {p.type === "entry" && (
            <>
              <Field label="Type">
                <select
                  value={p.kind}
                  onChange={(e) => {
                    const kind = e.target.value as "income" | "expense";
                    const cats = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                    onChange({ ...p, kind, category: cats.includes(p.category) ? p.category : cats[cats.length - 1] });
                  }}
                  className="input"
                >
                  <option value="income">Recette</option>
                  <option value="expense">Dépense</option>
                </select>
              </Field>
              <Field label="Catégorie">
                <select value={p.category} onChange={(e) => onChange({ ...p, category: e.target.value })} className="input">
                  {(p.kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Libellé">
                <input value={p.label ?? ""} maxLength={200} onChange={(e) => onChange({ ...p, label: e.target.value || null })} className="input" />
              </Field>
            </>
          )}
          <Field label="Membre">
            <select
              value={p.memberId ?? ""}
              onChange={(e) => {
                const m = members.find((x) => x.id === e.target.value);
                if (p.type === "payment") {
                  if (m) onChange({ ...p, memberId: m.id, memberName: m.display_name });
                } else onChange({ ...p, memberId: m?.id ?? null, memberName: m?.display_name ?? null });
              }}
              className="input"
            >
              {p.type === "entry" && <option value="">— Aucun —</option>}
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date">
            <input type="date" value={p.occurredOn} onChange={(e) => e.target.value && onChange({ ...p, occurredOn: e.target.value })} className="input" />
          </Field>
        </div>
      )}

      {note && <p className={`mt-2 text-sm ${status === "done" ? "text-emerald-700" : "text-red-600"}`}>{note}</p>}

      {(status === "pending" || status === "saving") && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={status === "saving" || !amountValid}
            onClick={() => {
              setEditing(false);
              onConfirm(p);
            }}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${p.type === "delete" ? "bg-red-600" : "bg-emerald-600"}`}
          >
            {status === "saving" ? "Enregistrement…" : p.type === "delete" ? "Confirmer la suppression" : "Confirmer"}
          </button>
          {p.type !== "delete" && (
            <button
              type="button"
              disabled={status === "saving"}
              onClick={() => setEditing((v) => !v)}
              className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm font-semibold text-stone-700"
            >
              {editing ? "Terminer" : "Modifier"}
            </button>
          )}
          <button
            type="button"
            disabled={status === "saving"}
            onClick={onCancel}
            className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm font-semibold text-stone-700"
          >
            Annuler
          </button>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-stone-500">{label}</span>
      {children}
    </label>
  );
}

function formatDay(day: string) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
    </svg>
  );
}
