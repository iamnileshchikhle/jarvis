/**
 * Cross-browser & iframe-safe Standby / Wake-Word / Voice Protocol engine.
 * Streams 16 kHz PCM audio over /api/wake (Gemini Live Transcription: gemini-3.5-transcribe-live)
 * and ignores all ambient speech until an Activation Phrase or Trained Protocol Command is spoken.
 */

import type { CustomVoiceCommand, VoiceProtocolConfig } from "../types";
import { MicCaptureEngine } from "./audioUtils";

export const DEFAULT_VOICE_PROTOCOLS: VoiceProtocolConfig = {
  activationPhrases: [
    "jarvis activate",
    "hey jarvis",
    "wake up jarvis",
    "jarvis online",
  ],
  standbyPhrases: [
    "standby jarvis",
    "jarvis standby",
    "go to standby",
    "jarvis sleep",
  ],
  customCommands: [
    {
      id: "proto-house-party",
      phrase: "house party protocol",
      directive:
        "Run a full system status diagnostic and list all open active directives.",
    },
    {
      id: "proto-morning-brief",
      phrase: "morning briefing",
      directive:
        "Check system telemetry and summarize my current active directives.",
    },
  ],
};

function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .replace(/j\.?\s*a\.?\s*r\.?\s*v\.?\s*i\.?\s*s\.?/g, "jarvis")
    .replace(/\b(jarves|jarvas|jar vis|garvis)\b/g, "jarvis")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isWakeWordSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function playTwoToneChime(freqA: number, freqB: number): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const notes = [
      { freq: freqA, start: 0, dur: 0.09 },
      { freq: freqB, start: 0.08, dur: 0.14 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.start + note.dur
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 380);
  } catch {
    // Ignore audio context chime errors
  }
}

export function playWakeChime(): void {
  playTwoToneChime(659.25, 987.77);
}

export function playStandbyChime(): void {
  playTwoToneChime(880, 523.25);
}

export function matchStandbyPhrase(
  rawText: string,
  protocols: VoiceProtocolConfig
): boolean {
  const norm = normalizePhrase(rawText);
  if (!norm) return false;
  return protocols.standbyPhrases.some((phrase) => {
    const p = normalizePhrase(phrase);
    return p.length >= 3 && norm.includes(p);
  });
}

export function matchCustomCommand(
  rawText: string,
  protocols: VoiceProtocolConfig
): CustomVoiceCommand | null {
  const norm = normalizePhrase(rawText);
  if (!norm) return null;
  for (const cmd of protocols.customCommands) {
    const p = normalizePhrase(cmd.phrase);
    if (p.length >= 3 && norm.includes(p)) {
      return cmd;
    }
  }
  return null;
}

export interface WakeMatchResult {
  matched: boolean;
  triggerLabel?: string;
  trailingCommand?: string;
  customCommand?: CustomVoiceCommand;
}

export function matchWakeOrProtocol(
  rawText: string,
  protocols: VoiceProtocolConfig
): WakeMatchResult {
  const norm = normalizePhrase(rawText);
  if (!norm) return { matched: false };

  // 1. Check custom trained protocol macros first (e.g. "house party protocol")
  const custom = matchCustomCommand(rawText, protocols);
  if (custom) {
    return {
      matched: true,
      triggerLabel: custom.phrase,
      customCommand: custom,
      trailingCommand: custom.directive,
    };
  }

  // 2. Check built-in direct voice commands from standby
  if (norm.includes("jarvis diagnostics") || norm.includes("jarvis system status")) {
    return {
      matched: true,
      triggerLabel: "JARVIS Diagnostics",
      trailingCommand: "Run a full system status diagnostic.",
    };
  }

  // 3. Check trained activation phrases (e.g. "jarvis activate", "hey jarvis")
  for (const phrase of protocols.activationPhrases) {
    const p = normalizePhrase(phrase);
    if (p.length < 3) continue;
    const idx = norm.indexOf(p);
    if (idx !== -1) {
      const after = norm.slice(idx + p.length).trim();
      return {
        matched: true,
        triggerLabel: phrase,
        trailingCommand: after.length >= 3 ? after : undefined,
      };
    }
  }

  return { matched: false };
}

export class WakeWordEngine {
  private micEngine: MicCaptureEngine | null = null;
  private ws: WebSocket | null = null;
  private active = false;
  private triggered = false;
  private reconnectTimer: number | null = null;
  private rollingTranscript = "";
  private trailingWaitTimer: number | null = null;
  private pendingMatch: WakeMatchResult | null = null;
  private protocols: VoiceProtocolConfig;

  private readonly onWake: (match: WakeMatchResult) => void;
  private readonly onStatusChange?: (listening: boolean) => void;
  private readonly onHeardText?: (text: string) => void;
  private readonly onError?: (err: unknown) => void;

  constructor(options: {
    protocols: VoiceProtocolConfig;
    onWake: (match: WakeMatchResult) => void;
    onStatusChange?: (listening: boolean) => void;
    onHeardText?: (text: string) => void;
    onError?: (err: unknown) => void;
  }) {
    this.protocols = options.protocols;
    this.onWake = options.onWake;
    this.onStatusChange = options.onStatusChange;
    this.onHeardText = options.onHeardText;
    this.onError = options.onError;
  }

  public updateProtocols(protocols: VoiceProtocolConfig): void {
    this.protocols = protocols;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.micEngine?.getAnalyser() ?? null;
  }

  public async start(): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.triggered = false;
    this.rollingTranscript = "";
    this.pendingMatch = null;

    try {
      const mic = new MicCaptureEngine();
      await mic.start((pcmBase64) => {
        if (
          this.ws?.readyState === WebSocket.OPEN &&
          this.active &&
          !this.triggered
        ) {
          this.ws.send(JSON.stringify({ type: "audio", data: pcmBase64 }));
        }
      });

      if (!this.active) {
        await mic.stop();
        return;
      }

      this.micEngine = mic;
      this.openWakeSocket();
    } catch (err) {
      this.active = false;
      this.onStatusChange?.(false);
      this.onError?.(err);
    }
  }

  private openWakeSocket(): void {
    if (!this.active || this.triggered) return;

    this.closeSocketOnly();
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/wake`);
    this.ws = ws;

    ws.onmessage = (event) => {
      if (!this.active || this.triggered) return;
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === "wake_ready") {
          this.onStatusChange?.(true);
          return;
        }

        if (msg.type === "interim_transcript" && typeof msg.text === "string") {
          const chunk = msg.text.trim();
          if (chunk) {
            this.onHeardText?.(chunk);
            this.evaluateTranscript(chunk, false);
          }
          return;
        }

        if (msg.type === "transcript" && typeof msg.text === "string") {
          const chunk = msg.text.trim();
          if (chunk) {
            this.rollingTranscript = `${this.rollingTranscript} ${chunk}`
              .trim()
              .slice(-180);
            this.onHeardText?.(chunk);
            this.evaluateTranscript(this.rollingTranscript, true);
          }
          return;
        }

        if (msg.type === "error") {
          console.error("[WakeWordEngine WS error]", msg.message);
          this.onStatusChange?.(false);
          this.scheduleReconnect();
          return;
        }

        if (msg.type === "session_closed") {
          this.onStatusChange?.(false);
          this.scheduleReconnect();
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onerror = () => {
      if (!this.active || this.triggered) return;
      this.onStatusChange?.(false);
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
      }
      if (this.active && !this.triggered) {
        this.onStatusChange?.(false);
        this.scheduleReconnect();
      }
    };
  }

  private evaluateTranscript(text: string, isFinal: boolean): void {
    const match = matchWakeOrProtocol(text, this.protocols);
    if (!match.matched) return;

    this.pendingMatch = match;

    // Fire immediately for custom macros or final transcript
    if (isFinal || match.customCommand) {
      this.fireWake(match);
      return;
    }

    // Brief 450ms window after interim activation phrase to capture any trailing spoken command
    if (this.trailingWaitTimer === null) {
      this.trailingWaitTimer = window.setTimeout(() => {
        if (this.pendingMatch) {
          this.fireWake(this.pendingMatch);
        }
      }, 450);
    }
  }

  private fireWake(match: WakeMatchResult): void {
    if (this.triggered || !this.active) return;
    this.triggered = true;
    this.clearTimers();
    playWakeChime();

    void this.stop().then(() => {
      this.onWake(match);
    });
  }

  private scheduleReconnect(): void {
    if (!this.active || this.triggered) return;
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.active && !this.triggered) {
        this.openWakeSocket();
      }
    }, 1200);
  }

  private closeSocketOnly(): void {
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close();
      } catch {
        // Ignore
      }
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.trailingWaitTimer !== null) {
      window.clearTimeout(this.trailingWaitTimer);
      this.trailingWaitTimer = null;
    }
  }

  public async stop(): Promise<void> {
    this.active = false;
    this.clearTimers();
    this.closeSocketOnly();
    if (this.micEngine) {
      const mic = this.micEngine;
      this.micEngine = null;
      await mic.stop();
    }
    this.pendingMatch = null;
    this.rollingTranscript = "";
    this.onStatusChange?.(false);
    this.onHeardText?.("");
  }
}
