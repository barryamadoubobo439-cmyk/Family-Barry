export const INCOME_CATEGORIES = ["Cotisation", "Don", "Vente", "Remboursement", "Salaire", "Autre recette"];
export const EXPENSE_CATEGORIES = [
  "Alimentation",
  "Santé",
  "Scolarité",
  "Loyer",
  "Transport",
  "Factures",
  "Cérémonie",
  "Aide familiale",
  "Autre dépense",
];

export type FinanceEntry = {
  id: string;
  kind: "income" | "expense";
  amount: number;
  category: string;
  label: string | null;
  occurred_on: string;
  member_id: string | null;
  contribution_id: string | null;
};

/** Opération complète (page de détail). */
export type FinanceEntryDetail = FinanceEntry & {
  beneficiary_id: string | null;
  beneficiary_name: string | null;
  occurred_time: string | null;
  created_by: string | null;
  created_at: string;
};

export type Contribution = {
  id: string;
  title: string;
  amount_per_member: number;
  due_date: string | null;
  notes: string | null;
  archived: boolean;
};
