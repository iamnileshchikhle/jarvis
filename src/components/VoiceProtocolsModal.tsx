import { useEffect, useState, type FormEvent } from "react";
import { Plus, RotateCcw, SlidersHorizontal, Trash2, X } from "lucide-react";
import type { VoiceProtocolConfig } from "../types";

interface VoiceProtocolsModalProps {
  isOpen: boolean;
  protocols: VoiceProtocolConfig;
  onClose: () => void;
  onUpdateProtocols: (next: VoiceProtocolConfig) => void;
  onResetProtocols: () => void;
}

export function VoiceProtocolsModal({
  isOpen,
  protocols,
  onClose,
  onUpdateProtocols,
  onResetProtocols,
}: VoiceProtocolsModalProps) {
  const [newActivation, setNewActivation] = useState("");
  const [newStandby, setNewStandby] = useState("");
  const [newMacroPhrase, setNewMacroPhrase] = useState("");
  const [newMacroDirective, setNewMacroDirective] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const addActivationPhrase = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newActivation.trim().toLowerCase();
    if (!cleaned || protocols.activationPhrases.includes(cleaned)) return;
    onUpdateProtocols({
      ...protocols,
      activationPhrases: [...protocols.activationPhrases, cleaned],
    });
    setNewActivation("");
  };

  const removeActivationPhrase = (phrase: string) => {
    if (protocols.activationPhrases.length <= 1) return;
    onUpdateProtocols({
      ...protocols,
      activationPhrases: protocols.activationPhrases.filter((p) => p !== phrase),
    });
  };

  const addStandbyPhrase = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newStandby.trim().toLowerCase();
    if (!cleaned || protocols.standbyPhrases.includes(cleaned)) return;
    onUpdateProtocols({
      ...protocols,
      standbyPhrases: [...protocols.standbyPhrases, cleaned],
    });
    setNewStandby("");
  };

  const removeStandbyPhrase = (phrase: string) => {
    if (protocols.standbyPhrases.length <= 1) return;
    onUpdateProtocols({
      ...protocols,
      standbyPhrases: protocols.standbyPhrases.filter((p) => p !== phrase),
    });
  };

  const addCustomMacro = (e: FormEvent) => {
    e.preventDefault();
    const phrase = newMacroPhrase.trim().toLowerCase();
    const directive = newMacroDirective.trim();
    if (!phrase || !directive) return;
    onUpdateProtocols({
      ...protocols,
      customCommands: [
        {
          id: `proto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          phrase,
          directive,
        },
        ...protocols.customCommands,
      ],
    });
    setNewMacroPhrase("");
    setNewMacroDirective("");
  };

  const removeCustomMacro = (id: string) => {
    onUpdateProtocols({
      ...protocols,
      customCommands: protocols.customCommands.filter((c) => c.id !== id),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="protocols-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col hud-panel rounded-xl border-cyan-400/45 shadow-[0_0_48px_rgba(6,182,212,0.2)] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#16344D] bg-[#060E1A] shrink-0">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            <h3
              id="protocols-modal-title"
              className="text-sm font-semibold tracking-[0.12em] uppercase text-cyan-200"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Voice Protocols &amp; Command Training
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice protocols"
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto hud-scrollbar p-5 space-y-6">
          <p className="text-xs text-slate-300 leading-relaxed">
            In <span className="text-cyan-300 font-medium">Standby Mode</span>,
            J.A.R.V.I.S. stays silent and ignores normal conversation until you
            speak an Activation Phrase or a trained Voice Protocol below. Say a
            Standby Phrase anytime during a live session to put him back into
            silent standby.
          </p>

          {/* Activation & Standby Phrases Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <h4 className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                Activation Phrases (Wake from Standby)
              </h4>

              <div className="space-y-1.5">
                {protocols.activationPhrases.map((phrase) => (
                  <div
                    key={phrase}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-[#050C16] border border-[#153149] text-xs font-mono text-slate-200"
                  >
                    <span className="truncate">&ldquo;{phrase}&rdquo;</span>
                    {protocols.activationPhrases.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeActivationPhrase(phrase)}
                        aria-label={`Remove ${phrase}`}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={addActivationPhrase} className="flex gap-1.5">
                <input
                  type="text"
                  value={newActivation}
                  onChange={(e) => setNewActivation(e.target.value)}
                  placeholder='e.g. "jarvis engage"'
                  className="flex-1 min-w-0 bg-[#050A12] border border-[#16324A] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70"
                />
                <button
                  type="submit"
                  aria-label="Add activation phrase"
                  className="px-2.5 py-1.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 hover:bg-cyan-500/25 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
                Standby Phrases (Stop Listening)
              </h4>

              <div className="space-y-1.5">
                {protocols.standbyPhrases.map((phrase) => (
                  <div
                    key={phrase}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-[#050C16] border border-[#153149] text-xs font-mono text-slate-200"
                  >
                    <span className="truncate">&ldquo;{phrase}&rdquo;</span>
                    {protocols.standbyPhrases.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeStandbyPhrase(phrase)}
                        aria-label={`Remove ${phrase}`}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={addStandbyPhrase} className="flex gap-1.5">
                <input
                  type="text"
                  value={newStandby}
                  onChange={(e) => setNewStandby(e.target.value)}
                  placeholder='e.g. "mute jarvis"'
                  className="flex-1 min-w-0 bg-[#050A12] border border-[#16324A] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70"
                />
                <button
                  type="submit"
                  aria-label="Add standby phrase"
                  className="px-2.5 py-1.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 hover:bg-cyan-500/25 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          {/* Custom Trained Protocol Commands */}
          <div className="pt-4 border-t border-[#142D42] space-y-3">
            <div>
              <h4 className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                Trained Voice Commands (Work Even From Standby)
              </h4>
              <p className="text-xs text-slate-400 mt-0.5">
                Train a custom trigger phrase and the exact directive J.A.R.V.I.S.
                should execute immediately upon hearing it.
              </p>
            </div>

            <form
              onSubmit={addCustomMacro}
              className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2"
            >
              <input
                type="text"
                value={newMacroPhrase}
                onChange={(e) => setNewMacroPhrase(e.target.value)}
                placeholder='Trigger phrase (e.g. "protocol alpha")'
                className="bg-[#050A12] border border-[#16324A] rounded px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70"
              />
              <input
                type="text"
                value={newMacroDirective}
                onChange={(e) => setNewMacroDirective(e.target.value)}
                placeholder="Directive for J.A.R.V.I.S. to execute..."
                className="bg-[#050A12] border border-[#16324A] rounded px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/70"
              />
              <button
                type="submit"
                disabled={!newMacroPhrase.trim() || !newMacroDirective.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-950/60 disabled:text-cyan-700 text-[#031018] text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Train</span>
              </button>
            </form>

            <div className="space-y-2">
              {protocols.customCommands.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No custom voice commands trained yet.
                </p>
              ) : (
                protocols.customCommands.map((cmd) => (
                  <div
                    key={cmd.id}
                    className="flex items-start justify-between gap-3 p-3 rounded bg-[#050C16] border border-[#153149]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-cyan-300">
                        &ldquo;{cmd.phrase}&rdquo;
                      </div>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                        {cmd.directive}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCustomMacro(cmd.id)}
                      aria-label={`Delete protocol ${cmd.phrase}`}
                      className="p-1 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Built-in HUD Voice Controls Reference */}
          <div className="pt-4 border-t border-[#142D42]">
            <h4 className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Built-In Live Voice Commands
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-300">
              <div>
                <span className="font-mono text-cyan-300">Standby JARVIS</span>{" "}
                — Silence &amp; enter standby
              </div>
              <div>
                <span className="font-mono text-cyan-300">JARVIS Activate</span>{" "}
                — Wake &amp; start listening
              </div>
              <div>
                <span className="font-mono text-cyan-300">JARVIS Diagnostics</span>{" "}
                — Run system telemetry scan
              </div>
              <div>
                <span className="font-mono text-cyan-300">Turn camera on / off</span>{" "}
                — Toggle webcam vision
              </div>
              <div>
                <span className="font-mono text-cyan-300">Share my screen</span>{" "}
                — Start screen vision feed
              </div>
              <div>
                <span className="font-mono text-cyan-300">Clear action log</span>{" "}
                — Reset right-panel tool log
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[#16344D] bg-[#060E1A] shrink-0">
          <button
            type="button"
            onClick={onResetProtocols}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs text-slate-400 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-[#031018] text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
