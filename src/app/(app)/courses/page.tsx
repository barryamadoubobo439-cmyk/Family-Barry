import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionForm, SubmitButton } from "@/components/form";
import { Icon } from "@/components/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getFamilyContext } from "@/lib/data";
import { addItem, clearBought, deleteItem, toggleItem } from "./actions";

export const metadata: Metadata = { title: "Courses" };

type Item = { id: string; name: string; quantity: string | null; bought: boolean };

function ItemRow({ item }: { item: Item }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-stone-50">
      <form action={toggleItem}>
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="bought" value={String(item.bought)} />
        <button
          aria-label={item.bought ? `Remettre « ${item.name} » dans la liste` : `Marquer « ${item.name} » comme acheté`}
          className={`flex h-7 w-7 items-center justify-center rounded-lg border-2 text-white transition active:scale-90 ${
            item.bought ? "border-emerald-500 bg-emerald-500" : "border-stone-300 hover:border-emerald-500 hover:bg-emerald-50"
          }`}
        >
          {item.bought && <Icon name="check" className="h-4 w-4" strokeWidth={2.6} />}
        </button>
      </form>
      <span className={`min-w-0 flex-1 break-words ${item.bought ? "text-stone-400 line-through" : ""}`}>
        {item.name}
      </span>
      {item.quantity && (
        <span className="badge bg-brand-50 text-brand-700">{item.quantity}</span>
      )}
      <form action={deleteItem}>
        <input type="hidden" name="id" value={item.id} />
        <button className="btn-icon text-stone-400 hover:text-red-600" aria-label={`Supprimer « ${item.name} »`}>
          <Icon name="close" className="h-4 w-4" />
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
      <PageHeader
        title="Liste de courses"
        subtitle="Une liste partagée, à jour pour toute la famille."
        icon="cart"
        tone="sun"
        actions={
          items.length > 0 ? (
            <span className="chip pointer-events-none">
              <Icon name="cart" className="h-4 w-4 text-brand-600" />
              {bought.length}/{items.length} dans le panier
            </span>
          ) : undefined
        }
      />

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
        <h2 className="section-title mb-2">
          À acheter <span className="badge bg-brand-100 text-brand-700">{toBuy.length}</span>
        </h2>
        {toBuy.length === 0 ? (
          <div className="card">
            <EmptyState icon="cart" title="La liste est vide">
              Ajoutez un article : il apparaîtra chez tout le monde.
            </EmptyState>
          </div>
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
            <h2 className="section-title">
              Dans le panier <span className="badge bg-emerald-100 text-emerald-700">{bought.length}</span>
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
