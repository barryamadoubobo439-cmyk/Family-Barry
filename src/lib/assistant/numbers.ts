/**
 * Vérifications « anti-invention » de l'assistant : un montant ou un prénom ne peut être
 * retenu que s'il a réellement été prononcé (ou écrit) par l'utilisateur.
 */

const UNITS: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
  septante: 70, huitante: 80, octante: 80, nonante: 90,
};
const MULTIPLIERS: Record<string, number> = {
  mille: 1_000, k: 1_000, million: 1_000_000, millions: 1_000_000, milliard: 1_000_000_000, milliards: 1_000_000_000,
};

/** minuscules, sans accents, tirets et apostrophes remplacés par des espaces */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[‐-―'’-]/g, " ");
}

/** Tous les montants présents dans un texte : chiffres (100 000, 100.000, 100 mille, 1,5 million) et lettres. */
export function amountsIn(text: string): Set<number> {
  const found = new Set<number>();
  const t = normalizeText(text);

  // 1. Chiffres, avec séparateurs de milliers et multiplicateur éventuel.
  const digitRe = /(\d{1,3}(?:[ .  ]\d{3})+|\d+(?:[.,]\d+)?)\s*(milliards?|millions?|mille|k\b)?/g;
  for (const m of t.matchAll(digitRe)) {
    const raw = m[1];
    const mult = m[2] ? MULTIPLIERS[m[2].trim()] : 1;
    let value: number;
    if (/[ .  ]\d{3}/.test(raw) && !/[,]/.test(raw)) {
      value = Number(raw.replace(/[ .  ]/g, ""));
    } else {
      value = Number(raw.replace(",", "."));
    }
    if (!Number.isFinite(value)) continue;
    const total = Math.round(value * mult);
    if (Number.isSafeInteger(total) && total > 0) found.add(total);
  }

  // 2. Nombres en toutes lettres (« cent mille », « un million deux cent mille », « quatre-vingt-dix mille »).
  const isNumberWord = (w: string) => w in UNITS || w === "cent" || w === "cents" || (w in MULTIPLIERS && w !== "k");
  const words = t.split(/[^a-z0-9]+/).filter(Boolean);
  let seq: string[] = [];
  const evaluate = () => {
    while (seq.length && seq[seq.length - 1] === "et") seq.pop();
    // « un » / « une » seuls sont des articles, pas des montants.
    if (seq.length && !(seq.length === 1 && (seq[0] === "un" || seq[0] === "une"))) {
      let total = 0;
      let current = 0;
      for (const w of seq) {
        if (w === "et") continue;
        if (w in UNITS) {
          const v = UNITS[w];
          if (v === 20 && current % 100 === 4) current += 76; // quatre-vingt(s) = 80
          else current += v;
        } else if (w === "cent" || w === "cents") {
          current = (current || 1) * 100;
        } else {
          total += (current || 1) * MULTIPLIERS[w];
          current = 0;
        }
      }
      const value = total + current;
      if (value > 0 && Number.isSafeInteger(value)) found.add(value);
    }
    seq = [];
  };
  let prev = "";
  for (const w of words) {
    // « 100 mille », « 1,5 million » : le multiplicateur appartient déjà au nombre en chiffres (étape 1).
    const afterDigits = seq.length === 0 && w in MULTIPLIERS && /^\d+$/.test(prev);
    if (!afterDigits && (isNumberWord(w) || (w === "et" && seq.length > 0))) seq.push(w);
    else evaluate();
    prev = w;
  }
  evaluate();
  return found;
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** Le nom prononcé correspond-il au nom affiché du membre ? (tolère une petite faute de dictée) */
export function nameMatches(spoken: string, displayName: string): boolean {
  const s = normalizeText(spoken).trim();
  const d = normalizeText(displayName).trim();
  if (!s || !d) return false;
  if (s === d || d.includes(s) || s.includes(d)) return true;
  const dTokens = d.split(/\s+/);
  return s.split(/\s+/).some((st) =>
    st.length >= 3 &&
    dTokens.some((dt) => {
      if (dt.length < 3) return false;
      if (dt.startsWith(st) || st.startsWith(dt)) return Math.min(st.length, dt.length) >= 3;
      const tolerance = Math.max(st.length, dt.length) >= 7 ? 2 : 1;
      return levenshtein(st, dt) <= tolerance;
    }),
  );
}

/** Le texte prononcé contient-il ce mot (ou cette expression) ? */
export function textMentions(text: string, spoken: string): boolean {
  const t = ` ${normalizeText(text).replace(/\s+/g, " ")} `;
  const s = normalizeText(spoken).replace(/\s+/g, " ").trim();
  return s.length > 0 && t.includes(s);
}
