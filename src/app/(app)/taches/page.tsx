import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { ActionForm, SubmitButton } from "@/components/form";
import { Icon } from "@/components/icons";
import { Ring } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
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
  const [{ data }, { count: openCount }, { count: doneCount }] = await Promise.all([
    query
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .returns<Task[]>(),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("family_id", familyId).eq("done", false),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("family_id", familyId).eq("done", true),
  ]);
  const open = openCount ?? 0;
  const done = doneCount ?? 0;
  const ratio = open + done > 0 ? done / (open + done) : 0;
  const tasks = data ?? [];
  const byId = new Map(members.map((m) => [m.id, m]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tâches"
        subtitle="Partagez les corvées et suivez ce qui avance."
        icon="tasks"
        tone="mint"
        actions={
          <div className="card flex items-center gap-3 px-3 py-2 sm:px-3 sm:py-2">
            <Ring value={ratio} size={52} stroke={6} label={`${Math.round(ratio * 100)}%`} />
            <div className="text-xs leading-tight">
              <p className="font-display text-base font-bold text-stone-900">{open}</p>
              <p className="text-stone-500">à faire · {done} faite{done > 1 ? "s" : ""}</p>
            </div>
          </div>
        }
      />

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
            className={filter === f.key ? "chip-active" : "chip"}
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
        <div className="card">
          <EmptyState icon={filter === "terminees" ? "check" : "sparkles"} title={filter === "terminees" ? "Aucune tâche terminée" : "Rien à faire pour l’instant"}>
            {filter === "terminees" ? "Les tâches cochées apparaîtront ici." : "Profitez-en, ou ajoutez une tâche ci-dessus."}
          </EmptyState>
        </div>
      ) : (
        <ul className="card divide-y divide-stone-100 p-0 sm:p-0">
          {tasks.map((task) => {
            const assignee = task.assigned_to ? byId.get(task.assigned_to) : undefined;
            const overdue = !task.done && task.due_date !== null && task.due_date < today;
            return (
              <li key={task.id} className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-stone-50 ${overdue ? "border-l-4 border-l-red-400" : ""}`}>
                <form action={toggleTask}>
                  <input type="hidden" name="id" value={task.id} />
                  <input type="hidden" name="done" value={String(task.done)} />
                  <button
                    aria-label={task.done ? `Marquer « ${task.title} » à faire` : `Marquer « ${task.title} » comme faite`}
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-white transition active:scale-90 ${
                      task.done ? "border-emerald-500 bg-emerald-500" : "border-stone-300 hover:border-emerald-500 hover:bg-emerald-50"
                    }`}
                  >
                    {task.done && <Icon name="check" className="h-4 w-4" strokeWidth={2.6} />}
                  </button>
                </form>
                <div className="min-w-0 flex-1">
                  <p className={`break-words ${task.done ? "text-stone-400 line-through" : ""}`}>{task.title}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
                    {assignee && (
                      <span className="inline-flex items-center gap-1">
                        <Icon name="user" className="h-3.5 w-3.5" /> {assignee.display_name}
                      </span>
                    )}
                    {task.due_date && (
                      <span
                        className={`badge ${overdue ? "bg-red-100 text-red-700" : task.due_date === today ? "bg-amber-100 text-amber-800" : "bg-stone-100 text-stone-600"}`}
                      >
                        <Icon name="calendar" className="h-3 w-3" />
                        {task.due_date === today ? "Aujourd’hui" : formatDueDate(task.due_date)}
                        {overdue && " · en retard"}
                      </span>
                    )}
                  </p>
                </div>
                {assignee && <Avatar id={assignee.id} name={assignee.display_name} size="sm" />}
                <form action={deleteTask}>
                  <input type="hidden" name="id" value={task.id} />
                  <button className="btn-icon text-stone-400 hover:text-red-600" aria-label={`Supprimer « ${task.title} »`}>
                    <Icon name="trash" className="h-4.5 w-4.5" />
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
