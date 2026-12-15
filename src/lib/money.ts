/** 1500000 -> "1 500 000 FG" */
export function formatMoney(amount: number, currency = "GNF") {
  return new Intl.NumberFormat(currency === "GNF" ? "fr-GN" : "fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** "1 500 000", "1.500.000", "1500000 FG" -> 1500000 ; null si invalide. */
export function parseAmount(input: FormDataEntryValue | null): number | null {
  const digits = String(input ?? "").replace(/[^\d]/g, "");
  if (!digits || digits.length > 15) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
