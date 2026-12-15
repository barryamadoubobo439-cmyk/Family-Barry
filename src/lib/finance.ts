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

export type Contribution = {
  id: string;
  title: string;
  amount_per_member: number;
  due_date: string | null;
  notes: string | null;
  archived: boolean;
};
