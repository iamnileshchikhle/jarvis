import { useEffect, useRef } from "react";
import { RotateCcw } from "lucide-react";
import type { CaptionEntry } from "../types";

interface LiveCaptionsStripProps {
  captions: CaptionEntry[];
  onClearMemory: () => void;
}

export function LiveCaptionsStrip({
  captions,
  onClearMemory,
}: LiveCaptionsStripProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [captions]);

  return (
    <div
      aria-live="polite"
      className="w-full max-w-xl mx-auto rounded-lg border border-[#153149] bg-[#060D18]/90 overflow-hidden shrink-0"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#112638] bg-[#050A13]/90">
        <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-cyan-300/80">
          Conversation Feed · {captions.length} {captions.length === 1 ? "turn" : "turns"}
        </span>
        {captions.length > 0 && (
          <button
            type="button"
            onClick={onClearMemory}
            title="Clear conversation memory and start fresh"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/10 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Clear Memory</span>
          </button>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        className="h-[104px] sm:h-[116px] overflow-y-auto hud-scrollbar px-3.5 py-2 space-y-2"
      >
        {captions.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center px-2">
            <p className="text-xs text-slate-400 leading-relaxed">
              &ldquo;Good evening. Systems are standing by—speak freely or enter a
              directive below.&rdquo;
            </p>
          </div>
        ) : (
          captions.map((item) => (
            <div
              key={item.id}
              className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 items-baseline text-xs leading-relaxed"
            >
              <span
                className={`font-mono text-[10px] uppercase tracking-wider truncate ${
                  item.speaker === "jarvis" ? "text-cyan-300" : "text-slate-400"
                }`}
              >
                {item.speaker === "jarvis" ? "J.A.R.V.I.S." : "You"}
              </span>
              <p
                className={`min-w-0 break-words whitespace-pre-wrap ${
                  item.speaker === "jarvis" ? "text-slate-100" : "text-slate-300"
                }`}
              >
                {item.text}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
