export type Turn = { role: "user" | "assistant"; text: string };

/** Opération préparée par l'assistant, jamais enregistrée sans confirmation. */
export type Proposal =
  | {
      id: string;
      type: "entry";
      kind: "income" | "expense";
      amount: number;
      category: string;
      label: string | null;
      memberId: string | null;
      memberName: string | null;
      occurredOn: string;
    }
  | {
      id: string;
      type: "payment";
      contributionId: string;
      contributionTitle: string;
      memberId: string;
      memberName: string;
      amount: number;
      occurredOn: string;
    }
  | { id: string; type: "delete"; entryId: string; summary: string };
