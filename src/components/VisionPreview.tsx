import { useEffect, useRef } from "react";
import { Camera, Monitor, X } from "lucide-react";
import type { VisionMode } from "../types";

interface VisionPreviewProps {
  visionMode: VisionMode;
  stream: MediaStream | null;
  lastFrameTimestamp: number | null;
  onStop: () => void;
}

export function VisionPreview({
  visionMode,
  stream,
  lastFrameTimestamp,
  onStop,
}: VisionPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      void el.play().catch(() => {});
    }
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  if (visionMode === "off" || !stream) return null;

  return (
    <div className="w-full max-w-[260px] hud-panel rounded-lg overflow-hidden border-emerald-400/45 shadow-[0_0_24px_rgba(16,185,129,0.14)]">
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[#143044] bg-[#050C16]">
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-300">
          {visionMode === "camera" ? (
            <Camera className="w-3.5 h-3.5" />
          ) : (
            <Monitor className="w-3.5 h-3.5" />
          )}
          <span>
            {visionMode === "camera" ? "Webcam Feed" : "Screen Share"} · 1 FPS
          </span>
        </div>

        <button
          type="button"
          onClick={onStop}
          aria-label="Stop vision stream"
          className="p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="relative bg-black aspect-video">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="w-full h-full object-cover"
        />
        <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[10px] font-mono text-cyan-200 bg-black/65 px-2 py-0.5 rounded">
          <span>Optical Stream Live</span>
          <span className="tabular-nums text-emerald-300">
            {lastFrameTimestamp ? "Synced" : "Capturing"}
          </span>
        </div>
      </div>
    </div>
  );
}
