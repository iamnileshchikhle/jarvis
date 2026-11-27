import { ExternalLink, Mail, Trash2 } from "lucide-react";
import type { ActionLogEntry, DraftMessagePayload } from "../types";

interface ActionLogPanelProps {
  entries: ActionLogEntry[];
  onClearLog: () => void;
  onOpenDraft: (draft: DraftMessagePayload) => void;
}

const STATUS_META: Record<
  ActionLogEntry["status"],
  { label: string; className: string }
> = {
  running: {
    label: "Running",
    className: "text-amber-300",
  },
  completed: {
    label: "Complete",
    className: "text-emerald-400",
  },
  error: {
    label: "Error",
    className: "text-rose-400",
  },
};

export function ActionLogPanel({
  entries,
  onClearLog,
  onOpenDraft,
}: ActionLogPanelProps) {
  return (
    <section
      aria-label="Action and Tool Log"
      className="hud-panel rounded-lg p-3.5 flex flex-col h-full min-h-[260px] lg:min-h-0 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#13293D] shrink-0">
        <div>
          <h2
            className="text-xs font-semibold tracking-[0.14em] uppercase text-cyan-300 whitespace-nowrap"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Action &amp; Tool Log
          </h2>
          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
            Live Function Calls · {entries.length} logged
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClearLog}
            aria-label="Clear action log"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/10 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto hud-scrollbar mt-3 space-y-3 pr-1">
        {entries.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
            <p className="text-xs font-mono text-slate-400 mb-1.5">
              Awaiting tool directives
            </p>
            <p className="text-xs text-slate-500 leading-relaxed max-w-[230px]">
              Ask J.A.R.V.I.S. to check diagnostics, add a directive, search the
              live web, or draft a message.
            </p>
          </div>
        ) : (
          entries.map((entry) => {
            const statusMeta = STATUS_META[entry.status];
            return (
              <article
                key={entry.id}
                className="pb-3 border-b border-[#112638] last:border-b-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums mb-1">
                  <span className="text-slate-500">{entry.timestamp}</span>
                  <span className={`font-medium ${statusMeta.className}`}>
                    {statusMeta.label}
                  </span>
                </div>

                <div className="font-mono text-xs text-cyan-200 break-words leading-snug mb-1.5">
                  <span className="text-cyan-500 mr-1.5">&gt;</span>
                  {entry.invocationLabel}
                </div>

                {entry.summary && (
                  <p className="text-xs text-slate-300/90 leading-relaxed">
                    {entry.summary}
                  </p>
                )}

                {entry.sources && entry.sources.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="text-[11px] font-mono text-slate-400">
                      Grounded Sources ({entry.sources.length})
                    </div>
                    {entry.sources.map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-2 p-2 rounded bg-[#050C16] border border-[#153149] hover:border-cyan-400/55 transition-colors group"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-slate-200 group-hover:text-cyan-200 font-medium truncate">
                            {src.title}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                            {src.domain}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-cyan-400/75 group-hover:text-cyan-300 shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                )}

                {entry.draftPayload && (
                  <button
                    type="button"
                    onClick={() => onOpenDraft(entry.draftPayload!)}
                    className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-500/12 border border-cyan-400/35 text-xs font-medium text-cyan-200 hover:bg-cyan-500/22 transition-colors cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Open Draft Preview</span>
                  </button>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
