import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionForm, SubmitButton } from "@/components/form";
import { getFamilyContext } from "@/lib/data";
import { addItem, clearBought, deleteItem, toggleItem } from "./actions";

export const metadata: Metadata = { title: "Courses" };

type Item = { id: string; name: string; quantity: string | null; bought: boolean };

function ItemRow({ item }: { item: Item }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <form action={toggleItem}>
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="bought" value={String(item.bought)} />
        <button
          aria-label={item.bought ? `Remettre « ${item.name} » dans la liste` : `Marquer « ${item.name} » comme acheté`}
          className={`flex h-6 w-6 items-center justify-center rounded-md border-2 text-xs text-white transition ${
            item.bought ? "border-emerald-500 bg-emerald-500" : "border-stone-300 hover:border-emerald-500"
          }`}
        >
          {item.bought ? "✓" : ""}
        </button>
      </form>
      <span className={`min-w-0 flex-1 break-words ${item.bought ? "text-stone-400 line-through" : ""}`}>
        {item.name}
      </span>
      {item.quantity && (
        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{item.quantity}</span>
      )}
      <form action={deleteItem}>
        <input type="hidden" name="id" value={item.id} />
        <button className="btn-icon" aria-label={`Supprimer « ${item.name} »`}>
          ✕
        </button>
      </form>
    </li>
  );
}

export default async function ShoppingPage() {
  const { supabase, familyId } = await getFamilyContext();
  const { data } = await supabase
    .from("shopping_items")
    .select("id, name, quantity, bought")
    .eq("family_id", familyId)
    .order("created_at", { ascending: true })
    .returns<Item[]>();
  const items = data ?? [];
  const toBuy = items.filter((i) => !i.bought);
  const bought = items.filter((i) => i.bought);

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={20} />
      <h1 className="page-title">Liste de courses</h1>

      <ActionForm action={addItem} className="card grid grid-cols-[1fr_6rem] gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
        <div>
          <label htmlFor="name" className="label">
            Article
          </label>
          <input id="name" name="name" required maxLength={120} placeholder="Ex. Riz" className="input" />
        </div>
        <div>
          <label htmlFor="quantity" className="label">
            Quantité
          </label>
          <input id="quantity" name="quantity" maxLength={40} placeholder="Ex. 5 kg" className="input" />
        </div>
        <SubmitButton className="btn-primary col-span-2 sm:col-span-1" pendingText="Ajout…">
          Ajouter
        </SubmitButton>
      </ActionForm>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">
          À acheter ({toBuy.length})
        </h2>
        {toBuy.length === 0 ? (
          <p className="card text-center text-stone-500">La liste est vide.</p>
        ) : (
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {toBuy.map((item) => (
              <ItemRow key={item.id} item={item} />
            ))}
          </ul>
        )}
      </section>

      {bought.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Dans le panier ({bought.length})
            </h2>
            <form action={clearBought}>
              <SubmitButton className="btn-secondary py-1 text-xs" pendingText="…">
                Retirer les articles achetés
              </SubmitButton>
            </form>
          </div>
          <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
            {bought.map((item) => (
              <ItemRow key={item.id} item={item} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
