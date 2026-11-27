import { useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AudioLines,
  Calendar,
  Camera,
  CameraOff,
  Globe,
  Mail,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Moon,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import type { ConnectionState, VisionMode } from "../types";

interface CommandDockProps {
  connectionState: ConnectionState;
  micActive: boolean;
  wakeWordEnabled: boolean;
  wakeWordSupported: boolean;
  visionMode: VisionMode;
  isCommandBusy: boolean;
  onToggleVoice: () => void;
  onToggleWakeWord: () => void;
  onEnterStandby: () => void;
  onOpenProtocols: () => void;
  onOpenSettings: () => void;
  onToggleCamera: () => void;
  onToggleScreen: () => void;
  onSendCommand: (text: string) => void;
}

export function CommandDock({
  connectionState,
  micActive,
  wakeWordEnabled,
  wakeWordSupported,
  visionMode,
  isCommandBusy,
  onToggleVoice,
  onToggleWakeWord,
  onEnterStandby,
  onOpenProtocols,
  onOpenSettings,
  onToggleCamera,
  onToggleScreen,
  onSendCommand,
}: CommandDockProps) {
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isLiveConnected =
    connectionState === "listening" ||
    connectionState === "speaking" ||
    connectionState === "executing";

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    setInputValue("");
    onSendCommand(trimmed);
  };

  const prefillCommand = (template: string) => {
    setInputValue(template);
    inputRef.current?.focus();
  };

  return (
    <footer className="px-4 sm:px-6 pb-3 pt-1.5 shrink-0 z-20">
      <div className="max-w-4xl mx-auto">
        {/* Compact Quick Action Shortcuts */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
          {isLiveConnected ? (
            <button
              type="button"
              onClick={onEnterStandby}
              title='Put J.A.R.V.I.S. into silent standby until you say "JARVIS Activate"'
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-400/45 bg-amber-950/35 text-[11px] text-amber-200 hover:bg-amber-900/45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Moon className="w-3 h-3 text-amber-300" />
              <span>Standby JARVIS</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleWakeWord}
              aria-pressed={wakeWordEnabled}
              title={
                wakeWordSupported
                  ? 'Arm silent Standby Mode (only wakes on "JARVIS Activate" or trained commands)'
                  : "Microphone access is required for Standby Mode"
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                wakeWordEnabled
                  ? "bg-emerald-950/55 border-emerald-400/55 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.16)]"
                  : "bg-[#081220]/90 border-[#16344D] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200"
              }`}
            >
              <AudioLines
                className={`w-3 h-3 ${
                  wakeWordEnabled ? "text-emerald-400" : "text-cyan-400"
                }`}
              />
              <span>
                {wakeWordEnabled ? "Standby: Armed" : "Arm Standby"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenProtocols}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#081220]/90 border border-[#16344D] text-[11px] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3 h-3 text-cyan-400" />
            <span>Train Commands</span>
          </button>

          <button
            type="button"
            disabled={isCommandBusy}
            onClick={() => onSendCommand("Summarize my recent emails.")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#081220]/90 border border-[#16344D] text-[11px] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Mail className="w-3 h-3 text-cyan-400" />
            <span>Summarize Mail</span>
          </button>

          <button
            type="button"
            disabled={isCommandBusy}
            onClick={() =>
              onSendCommand(
                "Check my upcoming meetings and calendar tasks for today."
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#081220]/90 border border-[#16344D] text-[11px] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Calendar className="w-3 h-3 text-cyan-400" />
            <span>Schedule</span>
          </button>

          <button
            type="button"
            disabled={isCommandBusy}
            onClick={() => onSendCommand("Run a full system status diagnostic.")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#081220]/90 border border-[#16344D] text-[11px] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Activity className="w-3 h-3 text-cyan-400" />
            <span>Diagnostics</span>
          </button>

          <button
            type="button"
            disabled={isCommandBusy}
            onClick={() =>
              prefillCommand("Look up the latest updates on ")
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#081220]/90 border border-[#16344D] text-[11px] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Globe className="w-3 h-3 text-cyan-400" />
            <span>Web Search</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#081220]/90 border border-[#16344D] text-[11px] text-slate-200 hover:border-cyan-400/55 hover:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3 h-3 text-cyan-400" />
            <span>Settings</span>
          </button>
        </div>

        {/* Luminous Obsidian Command Bar */}
        <form
          onSubmit={handleSubmit}
          className="hud-command-glow max-w-3xl mx-auto flex items-center gap-2 p-1.5 rounded-full bg-[#060E19]/95"
        >
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={
              micActive ? "Stop live microphone" : "Start live microphone"
            }
            title={
              micActive ? "Disconnect live voice" : "Connect live voice stream"
            }
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              micActive || isLiveConnected
                ? "bg-cyan-400 text-[#031018] shadow-[0_0_20px_rgba(34,211,238,0.65)]"
                : "bg-cyan-500/15 border border-cyan-400/45 text-cyan-300 hover:bg-cyan-400 hover:text-[#031018]"
            }`}
          >
            {micActive ? (
              <Mic className="w-4 h-4 stroke-[2.25]" />
            ) : (
              <MicOff className="w-4 h-4" />
            )}
          </button>

          <div className="flex-1 flex items-center min-w-0 px-2">
            <span
              className="text-cyan-400/70 font-mono text-sm mr-2 select-none"
              aria-hidden="true"
            >
              &gt;
            </span>
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={isCommandBusy}
              placeholder={
                isLiveConnected
                  ? "Speak naturally or type a directive..."
                  : "Issue a directive, check mail/calendar, or ask J.A.R.V.I.S..."
              }
              aria-label="Command input"
              className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
            />
          </div>

          <button
            type="button"
            onClick={onToggleCamera}
            aria-label={
              visionMode === "camera"
                ? "Stop webcam vision"
                : "Enable webcam vision"
            }
            title={
              visionMode === "camera" ? "Stop webcam feed" : "Stream webcam"
            }
            className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
              visionMode === "camera"
                ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-300"
                : "bg-[#091524] border-[#1A3852] text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200"
            }`}
          >
            {visionMode === "camera" ? (
              <Camera className="w-3.5 h-3.5" />
            ) : (
              <CameraOff className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleScreen}
            aria-label={
              visionMode === "screen"
                ? "Stop screen sharing"
                : "Share screen with J.A.R.V.I.S."
            }
            title={
              visionMode === "screen"
                ? "Stop screen share"
                : "Share screen for visual assistance"
            }
            className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
              visionMode === "screen"
                ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-300"
                : "bg-[#091524] border-[#1A3852] text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200"
            }`}
          >
            {visionMode === "screen" ? (
              <Monitor className="w-3.5 h-3.5" />
            ) : (
              <MonitorOff className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="submit"
            disabled={isCommandBusy || !inputValue.trim()}
            className="px-4 py-1.5 rounded-full bg-cyan-400 hover:bg-cyan-300 disabled:bg-cyan-950/70 disabled:text-cyan-600 text-[#031018] text-xs font-bold tracking-[0.12em] uppercase transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {isCommandBusy ? "Working" : "Send"}
          </button>
        </form>
      </div>
    </footer>
  );
}
