import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { ActionForm, SubmitButton } from "@/components/form";
import { getFamilyContext } from "@/lib/data";
import { formatDueDate, getTimeZone, todayIn } from "@/lib/time";
import { addTask, clearDoneTasks, deleteTask, toggleTask } from "./actions";

export const metadata: Metadata = { title: "Tâches" };

type Task = {
  id: string;
  title: string;
  assigned_to: string | null;
  due_date: string | null;
  done: boolean;
};

const FILTERS = [
  { key: "a-faire", label: "À faire" },
  { key: "miennes", label: "Les miennes" },
  { key: "terminees", label: "Terminées" },
] as const;

export default async function TasksPage({ searchParams }: PageProps<"/taches">) {
  const { filtre } = await searchParams;
  const filter = FILTERS.find((f) => f.key === filtre)?.key ?? "a-faire";
  const { supabase, familyId, members, userId } = await getFamilyContext();
  const today = todayIn(await getTimeZone());

  let query = supabase
    .from("tasks")
    .select("id, title, assigned_to, due_date, done")
    .eq("family_id", familyId)
    .eq("done", filter === "terminees");
  if (filter === "miennes") query = query.eq("assigned_to", userId);
  const { data } = await query
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .returns<Task[]>();
  const tasks = data ?? [];
  const byId = new Map(members.map((m) => [m.id, m]));

  return (
    <div className="space-y-6">
      <h1 className="page-title">Tâches</h1>

      <ActionForm action={addTask} className="card grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <div>
          <label htmlFor="title" className="label">
            Nouvelle tâche
          </label>
          <input id="title" name="title" required maxLength={200} placeholder="Ex. Sortir les poubelles" className="input" />
        </div>
        <div>
          <label htmlFor="assigned_to" className="label">
            Pour
          </label>
          <select id="assigned_to" name="assigned_to" className="input" defaultValue="">
            <option value="">Tout le monde</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="due_date" className="label">
            Pour le
          </label>
          <input id="due_date" name="due_date" type="date" className="input" />
        </div>
        <SubmitButton pendingText="Ajout…">Ajouter</SubmitButton>
      </ActionForm>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "a-faire" ? "/taches" : `/taches?filtre=${f.key}`}
            aria-current={filter === f.key ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              filter === f.key ? "bg-brand-600 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"
            }`}
          >
            {f.label}
          </Link>
        ))}
        {filter === "terminees" && tasks.length > 0 && (
          <form action={clearDoneTasks} className="ml-auto">
            <SubmitButton className="btn-secondary py-1 text-xs" pendingText="…">
              Supprimer les tâches terminées
            </SubmitButton>
          </form>
        )}
      </div>

      {tasks.length === 0 ? (
        <p className="card text-center text-stone-500">
          {filter === "terminees" ? "Aucune tâche terminée." : "Rien à faire pour l’instant 🎉"}
        </p>
      ) : (
        <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
          {tasks.map((task) => {
            const assignee = task.assigned_to ? byId.get(task.assigned_to) : undefined;
            const overdue = !task.done && task.due_date !== null && task.due_date < today;
            return (
              <li key={task.id} className="flex items-center gap-3 px-4 py-3">
                <form action={toggleTask}>
                  <input type="hidden" name="id" value={task.id} />
                  <input type="hidden" name="done" value={String(task.done)} />
                  <button
                    aria-label={task.done ? `Marquer « ${task.title} » à faire` : `Marquer « ${task.title} » comme faite`}
                    className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs text-white transition ${
                      task.done ? "border-emerald-500 bg-emerald-500" : "border-stone-300 hover:border-emerald-500"
                    }`}
                  >
                    {task.done ? "✓" : ""}
                  </button>
                </form>
                <div className="min-w-0 flex-1">
                  <p className={`break-words ${task.done ? "text-stone-400 line-through" : ""}`}>{task.title}</p>
                  <p className="flex flex-wrap gap-x-3 text-xs text-stone-500">
                    {assignee && <span>👤 {assignee.display_name}</span>}
                    {task.due_date && (
                      <span className={overdue ? "font-semibold text-red-600" : ""}>
                        📆 {task.due_date === today ? "Aujourd’hui" : formatDueDate(task.due_date)}
                        {overdue && " (en retard)"}
                      </span>
                    )}
                  </p>
                </div>
                {assignee && <Avatar id={assignee.id} name={assignee.display_name} size="sm" />}
                <form action={deleteTask}>
                  <input type="hidden" name="id" value={task.id} />
                  <button className="btn-icon" aria-label={`Supprimer « ${task.title} »`}>
                    ✕
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
