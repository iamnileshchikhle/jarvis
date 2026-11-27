import { useEffect, useState } from "react";
import { AlertTriangle, Bell, Radio, Settings } from "lucide-react";
import type { AiProviderId, ConnectionState, SystemTelemetry } from "../types";

interface TopHudBarProps {
  connectionState: ConnectionState;
  telemetry: SystemTelemetry;
  aiProvider: AiProviderId;
  googleConnected: boolean;
  msConnected: boolean;
  alertCount: number;
  onOpenSettings: () => void;
}

const STATE_LABEL: Record<ConnectionState, string> = {
  offline: "Standby Mode",
  connecting: "Linking Live Audio",
  listening: "Live Voice Active",
  speaking: "Transmitting Audio",
  executing: "Executing Directive",
  error: "Link Interrupted",
};

const PROVIDER_LABEL: Record<AiProviderId, string> = {
  gemini: "Gemini",
  openai: "OpenAI",
  claude: "Claude",
};

export function TopHudBar({
  connectionState,
  telemetry,
  aiProvider,
  googleConnected,
  msConnected,
  alertCount,
  onOpenSettings,
}: TopHudBarProps) {
  const [clockText, setClockText] = useState("");

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const time = now.toLocaleTimeString("en-US", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      const tz =
        Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
          .formatToParts(now)
          .find((part) => part.type === "timeZoneName")?.value ?? "LOC";
      setClockText(`${time} ${tz}`);
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isLive =
    connectionState === "listening" ||
    connectionState === "speaking" ||
    connectionState === "executing";

  const connectedCount = (googleConnected ? 1 : 0) + (msConnected ? 1 : 0);

  return (
    <header className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5 border-b border-[#142D42] bg-[#040810]/95 backdrop-blur-sm shrink-0 z-20">
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <span
            aria-hidden="true"
            className={`w-2.5 h-2.5 rounded-full transition-colors ${
              isLive
                ? "bg-cyan-400 shadow-[0_0_10px_#22d3ee]"
                : connectionState === "error"
                  ? "bg-rose-400 shadow-[0_0_10px_#fb7185]"
                  : "bg-cyan-500/60"
            }`}
          />
          <span
            className="text-sm sm:text-base font-bold tracking-[0.18em] text-[#E8F8FC] whitespace-nowrap"
            style={{ fontFamily: "var(--font-display)" }}
          >
            J.A.R.V.I.S.
          </span>
        </div>

        <span
          className="hidden sm:inline-block h-4 w-px bg-[#18354D] shrink-0"
          aria-hidden="true"
        />

        <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-400 truncate">
          <Radio
            className={`w-3.5 h-3.5 shrink-0 ${
              isLive ? "text-cyan-400" : "text-slate-500"
            }`}
          />
          <span className={isLive ? "text-cyan-300 truncate" : "text-slate-400 truncate"}>
            {STATE_LABEL[connectionState]}
          </span>
          <span className="hidden lg:inline text-slate-600">·</span>
          <span className="hidden lg:inline text-cyan-300/80 whitespace-nowrap">
            Engine: {PROVIDER_LABEL[aiProvider]}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4 shrink-0 font-mono tabular-nums text-xs">
        <div
          className={`hidden md:flex items-center gap-1.5 whitespace-nowrap ${
            telemetry.latencyElevated ? "text-amber-400" : "text-slate-400"
          }`}
        >
          {telemetry.latencyElevated && (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          <span>
            {telemetry.latencyElevated
              ? `Latency ${telemetry.networkLatencyMs} ms`
              : `RTT ${telemetry.networkLatencyMs} ms`}
          </span>
        </div>

        <span
          className="hidden md:inline-block h-3.5 w-px bg-[#18354D]"
          aria-hidden="true"
        />

        <time className="hidden sm:inline text-cyan-300/90 font-medium whitespace-nowrap">
          {clockText}
        </time>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open J.A.R.V.I.S. Settings"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#1A3B56] bg-[#081322] hover:border-cyan-400/60 hover:text-cyan-200 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Settings className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-sans text-xs font-medium">Settings</span>
          {connectedCount > 0 && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-emerald-400"
              title={`${connectedCount} account(s) connected`}
            />
          )}
          {alertCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
              <Bell className="w-3 h-3" />
              {alertCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
