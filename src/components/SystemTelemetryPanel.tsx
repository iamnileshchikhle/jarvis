import type { SystemTelemetry } from "../types";

interface SystemTelemetryPanelProps {
  telemetry: SystemTelemetry;
  highlighted: boolean;
}

export function SystemTelemetryPanel({
  telemetry,
  highlighted,
}: SystemTelemetryPanelProps) {
  const latencyBarPct = Math.min(
    100,
    Math.max(10, Math.round((telemetry.networkLatencyMs / 120) * 100))
  );

  return (
    <section
      aria-label="System Telemetry"
      className={`hud-panel rounded-lg p-3.5 transition-colors duration-300 ${
        highlighted
          ? "border-cyan-400/80 shadow-[0_0_24px_rgba(34,211,238,0.18)]"
          : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2
          className="text-xs font-semibold tracking-[0.14em] uppercase text-cyan-300 whitespace-nowrap"
          style={{ fontFamily: "var(--font-display)" }}
        >
          System Telemetry
        </h2>
        <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
          Live · 2000ms
        </span>
      </div>

      <div className="space-y-3 divide-y divide-[#12293D]">
        {/* CPU Load */}
        <div className="pt-0.5">
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
              CPU Load
            </span>
            <span className="text-sm font-mono font-semibold tabular-nums text-cyan-300">
              {telemetry.cpuLoadPct.toFixed(1)}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#0D1E30] overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-500"
              style={{ width: `${Math.min(100, telemetry.cpuLoadPct)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>{telemetry.cpuCores} Logical Cores</span>
            <span>{telemetry.cpuClockGhz.toFixed(2)} GHz</span>
          </div>
        </div>

        {/* RAM Usage */}
        <div className="pt-3">
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
              Memory Allocation
            </span>
            <span className="text-sm font-mono font-semibold tabular-nums text-cyan-300">
              {telemetry.ramUsedGb} / {telemetry.ramTotalGb} GB
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#0D1E30] overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-500"
              style={{ width: `${Math.min(100, telemetry.ramPercent)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>{telemetry.ramPercent.toFixed(1)}% Allocated</span>
            <span>
              {telemetry.jsHeapMb !== null
                ? `Heap ${telemetry.jsHeapMb} MB`
                : "Browser Sandbox"}
            </span>
          </div>
        </div>

        {/* Network Latency */}
        <div
          className={`pt-3 rounded transition-colors ${
            telemetry.latencyElevated ? "bg-amber-500/[0.05] -mx-2 px-2 pb-2" : ""
          }`}
        >
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
              Network Latency
            </span>
            <span
              className={`text-sm font-mono font-semibold tabular-nums ${
                telemetry.latencyElevated ? "text-amber-400" : "text-cyan-300"
              }`}
            >
              {telemetry.networkLatencyMs} ms
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#0D1E30] overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                telemetry.latencyElevated ? "bg-amber-400" : "bg-cyan-400"
              }`}
              style={{ width: `${latencyBarPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>Jitter {telemetry.networkJitterMs} ms</span>
            <span
              className={
                telemetry.latencyElevated
                  ? "text-amber-400 font-medium"
                  : "text-emerald-400"
              }
            >
              {telemetry.latencyElevated ? "Elevated" : "Nominal"}
            </span>
          </div>
        </div>

        {/* Active Subsystems */}
        <div className="pt-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-slate-300">
            <span>Subsystems</span>
            <span className="text-cyan-300 tabular-nums">
              {telemetry.visionFeedActive ? "03 Active" : "02 Ready"}
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-300">Voice Neural Engine</span>
              <span className="font-mono tabular-nums text-[11px] text-cyan-300">
                {telemetry.voiceEnginePct}%
              </span>
            </div>
            <div className="h-1 w-full rounded-full bg-[#0D1E30] overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all duration-500"
                style={{ width: `${telemetry.voiceEnginePct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-300">Optical Vision Feed</span>
              <span
                className={`font-mono text-[11px] ${
                  telemetry.visionFeedActive ? "text-emerald-400" : "text-slate-500"
                }`}
              >
                {telemetry.visionSource === "camera"
                  ? "Webcam · 1 FPS"
                  : telemetry.visionSource === "screen"
                    ? "Screen · 1 FPS"
                    : "Idle"}
              </span>
            </div>
            <div className="h-1 w-full rounded-full bg-[#0D1E30] overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  telemetry.visionFeedActive ? "bg-emerald-400 w-3/4" : "bg-slate-700 w-1/6"
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
