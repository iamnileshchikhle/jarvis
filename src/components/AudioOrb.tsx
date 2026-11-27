import { useEffect, useRef } from "react";
import type { ConnectionState } from "../types";

interface AudioOrbProps {
  connectionState: ConnectionState;
  isCommandBusy: boolean;
  wakeWordEnabled: boolean;
  wakeWordListening: boolean;
  wakeWordHeard: string;
  getAudioAnalysers: () => {
    inputAnalyser: AnalyserNode | null;
    outputAnalyser: AnalyserNode | null;
  };
  onToggleVoice: () => void;
}

const ORB_STATUS_TEXT: Record<ConnectionState, string> = {
  offline: "SYSTEMS STANDBY · CLICK TO CONNECT",
  connecting: "INITIALIZING LIVE AUDIO LINK",
  listening: "SYSTEMS ONLINE · LISTENING",
  speaking: "J.A.R.V.I.S. RESPONDING",
  executing: "EXECUTING TOOL DIRECTIVE",
  error: "LINK DISRUPTED · CLICK TO RETRY",
};

export function AudioOrb({
  connectionState,
  isCommandBusy,
  wakeWordEnabled,
  wakeWordListening,
  wakeWordHeard,
  getAudioAnalysers,
  onToggleVoice,
}: AudioOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<ConnectionState>(connectionState);
  const busyRef = useRef<boolean>(isCommandBusy);
  const wakeListeningRef = useRef<boolean>(wakeWordListening);

  useEffect(() => {
    stateRef.current = connectionState;
  }, [connectionState]);

  useEffect(() => {
    busyRef.current = isCommandBusy;
  }, [isCommandBusy]);

  useEffect(() => {
    wakeListeningRef.current = wakeWordListening;
  }, [wakeWordListening]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let smoothedEnergy = 0.08;
    const smoothedBars = new Float32Array(7).fill(0.18);
    const freqBuffer = new Uint8Array(128);
    let rotation = 0;

    const render = (timeMs: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvas.clientWidth || 320;
      if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const t = timeMs * 0.001;
      const currentState = stateRef.current;
      const isBusy = busyRef.current;

      const { inputAnalyser, outputAnalyser } = getAudioAnalysers();
      const activeAnalyser =
        currentState === "speaking" && outputAnalyser
          ? outputAnalyser
          : inputAnalyser || outputAnalyser;

      let rawEnergy = 0.05;
      const barTargets = [0.22, 0.42, 0.72, 0.95, 0.68, 0.4, 0.2];

      if (
        activeAnalyser &&
        (currentState === "listening" ||
          currentState === "speaking" ||
          (currentState === "offline" && wakeListeningRef.current))
      ) {
        activeAnalyser.getByteFrequencyData(freqBuffer);
        let sum = 0;
        const sampleLen = 42;
        for (let i = 1; i <= sampleLen; i++) {
          sum += freqBuffer[i];
        }
        rawEnergy = Math.min(1, sum / (sampleLen * 145));

        for (let b = 0; b < 7; b++) {
          const binIndex = 2 + b * 4;
          const val =
            (freqBuffer[binIndex] + freqBuffer[binIndex + 1]) / (2 * 215);
          barTargets[b] = Math.max(0.16, Math.min(1, val * 1.28));
        }
      } else if (currentState === "connecting" || currentState === "executing" || isBusy) {
        rawEnergy = 0.34 + Math.sin(t * 5.2) * 0.14;
        for (let b = 0; b < 7; b++) {
          barTargets[b] = 0.28 + Math.abs(Math.sin(t * 4.5 + b * 0.7)) * 0.62;
        }
      } else {
        // Gentle idle breathing
        rawEnergy = 0.09 + Math.sin(t * 1.6) * 0.035;
        for (let b = 0; b < 7; b++) {
          const centerWeight = 1 - Math.abs(b - 3) * 0.22;
          barTargets[b] =
            (0.24 + Math.sin(t * 2.1 + b * 0.65) * 0.1) * centerWeight;
        }
      }

      smoothedEnergy += (rawEnergy - smoothedEnergy) * 0.16;
      for (let b = 0; b < 7; b++) {
        smoothedBars[b] += (barTargets[b] - smoothedBars[b]) * 0.22;
      }

      const speedMultiplier =
        currentState === "speaking"
          ? 1.85
          : currentState === "executing" || isBusy
            ? 2.2
            : currentState === "listening"
              ? 1.15
              : 0.45;
      rotation += 0.0045 * speedMultiplier;

      const isAmber = currentState === "executing" || isBusy;
      const isError = currentState === "error";
      const primaryRgb = isError
        ? "251, 113, 133"
        : isAmber
          ? "56, 224, 244"
          : "34, 211, 238";
      const secondaryRgb = isAmber ? "245, 158, 11" : "6, 182, 212";

      // Ambient radial cyan bloom
      const outerRadius = size * 0.48;
      const glow = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, outerRadius);
      glow.addColorStop(0, `rgba(${primaryRgb}, ${0.22 + smoothedEnergy * 0.25})`);
      glow.addColorStop(0.55, `rgba(${secondaryRgb}, ${0.08 + smoothedEnergy * 0.12})`);
      glow.addColorStop(1, "rgba(4, 7, 13, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
      ctx.fill();

      // Outermost dotted HUD calibration ring
      const rOuter = size * 0.445 + smoothedEnergy * 5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation * 0.4);
      ctx.strokeStyle = `rgba(${primaryRgb}, 0.28)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Segmented mechanical HUD arc ring (outer)
      const rSegOuter = size * 0.405 + smoothedEnergy * 4;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-rotation * 0.7);
      ctx.strokeStyle = `rgba(${primaryRgb}, ${0.52 + smoothedEnergy * 0.35})`;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 12; i++) {
        const start = (i * Math.PI * 2) / 12 + 0.08;
        const end = start + Math.PI / 8.5;
        ctx.beginPath();
        ctx.arc(0, 0, rSegOuter, start, end);
        ctx.stroke();
      }
      ctx.restore();

      // Secondary inner arc ring
      const rSegInner = size * 0.345 + smoothedEnergy * 3;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation * 1.1);
      ctx.strokeStyle = `rgba(${secondaryRgb}, ${0.42 + smoothedEnergy * 0.35})`;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const start = (i * Math.PI * 2) / 6 + 0.14;
        const end = start + Math.PI / 4.2;
        ctx.beginPath();
        ctx.arc(0, 0, rSegInner, start, end);
        ctx.stroke();
      }
      ctx.restore();

      // Cardinal crosshair ticks (N, E, S, W) + 12 radial spokes matching reference HUD
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI * 2) / 12;
        const isCardinal = i % 3 === 0;
        const innerTick = size * (isCardinal ? 0.23 : 0.245);
        const outerTick = size * (isCardinal ? 0.42 : 0.31);
        ctx.strokeStyle = `rgba(${primaryRgb}, ${isCardinal ? 0.65 : 0.32})`;
        ctx.lineWidth = isCardinal ? 1.6 : 1.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * innerTick, Math.sin(angle) * innerTick);
        ctx.lineTo(Math.cos(angle) * outerTick, Math.sin(angle) * outerTick);
        ctx.stroke();
      }
      ctx.restore();

      // Geometric dual-triangle hexagram reticle (inspired by reference HUD)
      const triRadius = size * 0.295 + smoothedEnergy * 4;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation * 0.35);
      ctx.strokeStyle = `rgba(${primaryRgb}, ${0.22 + smoothedEnergy * 0.24})`;
      ctx.lineWidth = 1.1;
      for (const offset of [0, Math.PI]) {
        ctx.beginPath();
        for (let v = 0; v < 3; v++) {
          const angle = offset - Math.PI / 2 + (v * Math.PI * 2) / 3;
          const x = Math.cos(angle) * triRadius;
          const y = Math.sin(angle) * triRadius;
          if (v === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();

      // Core obsidian housing circle
      const coreOuterR = size * 0.195 + smoothedEnergy * 4;
      const coreInnerR = size * 0.165 + smoothedEnergy * 2.5;

      ctx.beginPath();
      ctx.arc(cx, cy, coreOuterR, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(4, 11, 20, 0.92)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(${primaryRgb}, ${0.72 + smoothedEnergy * 0.28})`;
      ctx.shadowColor = `rgba(${primaryRgb}, 0.75)`;
      ctx.shadowBlur = 14 + smoothedEnergy * 18;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Subtle inner core ring
      ctx.beginPath();
      ctx.arc(cx, cy, coreInnerR, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(${primaryRgb}, 0.26)`;
      ctx.stroke();

      // Central 7-bar reactive vertical audio waveform equalizer
      const barCount = 7;
      const barWidth = Math.max(3, size * 0.015);
      const barGap = Math.max(4, size * 0.018);
      const totalWidth = barCount * barWidth + (barCount - 1) * barGap;
      const startX = cx - totalWidth / 2;
      const maxBarHeight = coreInnerR * 1.18;

      ctx.fillStyle = `rgba(186, 248, 255, ${0.88 + smoothedEnergy * 0.12})`;
      ctx.shadowColor = `rgba(${primaryRgb}, 0.85)`;
      ctx.shadowBlur = 10;

      for (let i = 0; i < barCount; i++) {
        const h = Math.max(8, smoothedBars[i] * maxBarHeight);
        const x = startX + i * (barWidth + barGap);
        const y = cy - h / 2;
        const r = barWidth / 2;

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, r);
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      ctx.restore();

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [getAudioAnalysers]);

  const isActive =
    connectionState === "listening" ||
    connectionState === "speaking" ||
    connectionState === "executing";

  const isWakeArmed = connectionState === "offline" && wakeWordEnabled;

  const statusText = isWakeArmed
    ? wakeWordListening
      ? 'STANDBY MODE · SAY "JARVIS ACTIVATE"'
      : 'ARMING STANDBY SENSOR...'
    : ORB_STATUS_TEXT[connectionState];

  return (
    <div className="flex flex-col items-center justify-center select-none max-w-full min-h-0">
      <button
        type="button"
        onClick={onToggleVoice}
        aria-label={
          isActive
            ? "Disconnect J.A.R.V.I.S. live voice stream"
            : "Connect J.A.R.V.I.S. live voice stream"
        }
        className="group relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/80 transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985] cursor-pointer shrink-0"
      >
        <canvas
          ref={canvasRef}
          className="w-[min(210px,27vh)] h-[min(210px,27vh)] sm:w-[min(244px,30vh)] sm:h-[min(244px,30vh)] lg:w-[min(276px,33vh)] lg:h-[min(276px,33vh)] xl:w-[min(308px,36vh)] xl:h-[min(308px,36vh)] block"
        />
      </button>

      <div className="mt-1.5 flex flex-col items-center gap-1 max-w-full px-2 shrink-0">
        <button
          type="button"
          onClick={onToggleVoice}
          className={`flex items-center gap-2 px-3.5 py-1 rounded-md border text-[11px] font-mono tracking-[0.12em] transition-colors cursor-pointer max-w-full ${
            isActive
              ? "bg-cyan-950/55 border-cyan-400/50 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.16)]"
              : isWakeArmed
                ? "bg-emerald-950/40 border-emerald-400/45 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.14)]"
                : connectionState === "error"
                  ? "bg-rose-950/50 border-rose-500/45 text-rose-200"
                  : "bg-[#081322]/90 border-[#1A3954] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200"
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              isActive
                ? "bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
                : isWakeArmed
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : connectionState === "error"
                    ? "bg-rose-400"
                    : "bg-slate-500"
            }`}
          />
          <span className="truncate">{statusText}</span>
        </button>

        <p className="text-[11px] font-mono tabular-nums text-slate-400/85 tracking-wider max-w-full truncate text-center">
          {isActive
            ? 'LIVE AUDIO ACTIVE · SAY "STANDBY JARVIS" TO SILENCE'
            : isWakeArmed
              ? wakeWordHeard
                ? `STANDBY HEARING: "${wakeWordHeard}"`
                : wakeWordListening
                  ? "SILENT STANDBY · IGNORING CHATTER UNTIL ACTIVATED"
                  : "CONNECTING STANDBY SENSOR..."
              : "CLICK ORB OR MIC TO ENGAGE LIVE VOICE"}
        </p>
      </div>
    </div>
  );
}
