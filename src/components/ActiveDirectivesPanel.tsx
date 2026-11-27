import { useState, type FormEvent } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import type { DirectiveTask } from "../types";

interface ActiveDirectivesPanelProps {
  tasks: DirectiveTask[];
  highlighted: boolean;
  onAddTask: (title: string) => void;
  onToggleTask: (id: string) => void;
  onRemoveTask: (id: string) => void;
}

export function ActiveDirectivesPanel({
  tasks,
  highlighted,
  onAddTask,
  onToggleTask,
  onRemoveTask,
}: ActiveDirectivesPanelProps) {
  const [newTitle, setNewTitle] = useState("");
  const [filter, setFilter] = useState<"active" | "all">("all");

  const activeCount = tasks.filter((t) => !t.completed).length;
  const visibleTasks =
    filter === "active" ? tasks.filter((t) => !t.completed) : tasks;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddTask(newTitle);
    setNewTitle("");
  };

  return (
    <section
      aria-label="Active Directives"
      className={`hud-panel rounded-lg p-3.5 transition-colors duration-300 ${
        highlighted ? "border-cyan-400/80 shadow-[0_0_24px_rgba(34,211,238,0.16)]" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <h2
            className="text-xs font-semibold tracking-[0.14em] uppercase text-cyan-300 whitespace-nowrap"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Active Directives
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            · {activeCount} open
          </span>
        </div>

        <div className="flex items-center gap-1 bg-[#050B14] p-0.5 rounded border border-[#142D42] shrink-0">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
              filter === "all"
                ? "bg-cyan-500/20 text-cyan-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilter("active")}
            className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
              filter === "active"
                ? "bg-cyan-500/20 text-cyan-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Open
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5 mb-2.5">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add directive..."
          aria-label="New directive title"
          className="flex-1 min-w-0 bg-[#050A12] border border-[#16324A] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70"
        />
        <button
          type="submit"
          aria-label="Add directive"
          className="p-1.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 hover:bg-cyan-500/25 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="space-y-1.5 max-h-[168px] overflow-y-auto hud-scrollbar pr-0.5">
        {visibleTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-3 text-center">
            {filter === "active"
              ? "All directives complete."
              : "No directives logged. Ask J.A.R.V.I.S. to add a task."}
          </p>
        ) : (
          visibleTasks.map((task) => (
            <div
              key={task.id}
              className="group flex items-start gap-2.5 px-2.5 py-2 rounded bg-[#060D18]/90 border border-[#13293D]/80 hover:border-cyan-500/35 transition-colors"
            >
              <button
                type="button"
                onClick={() => onToggleTask(task.id)}
                aria-label={
                  task.completed
                    ? `Mark "${task.title}" incomplete`
                    : `Mark "${task.title}" complete`
                }
                className={`mt-0.5 w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  task.completed
                    ? "bg-emerald-500/25 border-emerald-400 text-emerald-300"
                    : "border-cyan-500/45 hover:border-cyan-300 bg-transparent"
                }`}
              >
                {task.completed && <Check className="w-3 h-3 stroke-[2.5]" />}
              </button>

              <span
                className={`flex-1 text-xs leading-relaxed break-words ${
                  task.completed
                    ? "line-through text-slate-500"
                    : "text-slate-200"
                }`}
              >
                {task.title}
              </span>

              <button
                type="button"
                onClick={() => onRemoveTask(task.id)}
                aria-label={`Delete "${task.title}"`}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-slate-500 hover:text-rose-400 transition-opacity cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
