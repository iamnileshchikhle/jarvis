import { Camera, Mic, Monitor, ShieldAlert, X } from "lucide-react";
import type { PermissionPromptState } from "../types";

interface PermissionNoticeModalProps {
  prompt: PermissionPromptState | null;
  onConfirm: () => void;
  onDismiss: () => void;
}

export function PermissionNoticeModal({
  prompt,
  onConfirm,
  onDismiss,
}: PermissionNoticeModalProps) {
  if (!prompt) return null;

  const Icon = prompt.isDenied
    ? ShieldAlert
    : prompt.kind === "microphone"
      ? Mic
      : prompt.kind === "camera"
        ? Camera
        : Monitor;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="permission-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
    >
      <div className="w-full max-w-md hud-panel rounded-xl border-cyan-400/45 shadow-[0_0_40px_rgba(6,182,212,0.18)] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#16344D] bg-[#060E1A]">
          <div className="flex items-center gap-2.5">
            <Icon
              className={`w-4 h-4 ${
                prompt.isDenied ? "text-amber-400" : "text-cyan-400"
              }`}
            />
            <h3
              id="permission-modal-title"
              className="text-sm font-semibold tracking-[0.1em] uppercase text-slate-100"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {prompt.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close permission prompt"
            className="p-1 rounded text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            {prompt.message}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#16344D] bg-[#060E1A]">
          <button
            type="button"
            onClick={onDismiss}
            className="px-3.5 py-2 rounded-md text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
          >
            {prompt.isDenied ? "Close" : "Cancel"}
          </button>

          {!prompt.isDenied && (
            <button
              type="button"
              onClick={onConfirm}
              className="px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-[#031018] text-xs font-semibold transition-colors cursor-pointer"
            >
              Allow Access
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
