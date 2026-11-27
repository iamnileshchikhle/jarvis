import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActionLogEntry,
  AiProviderId,
  AssistantModeAction,
  CaptionEntry,
  ConnectionState,
  DirectiveTask,
  DraftMessagePayload,
  HudAlertItem,
  PermissionPromptState,
  SystemTelemetry,
  TaskMutationEvent,
  VisionMode,
  VoiceProtocolConfig,
} from "../types";
import { AudioPlaybackEngine, MicCaptureEngine } from "../utils/audioUtils";
import {
  DEFAULT_VOICE_PROTOCOLS,
  isWakeWordSupported,
  matchCustomCommand,
  matchStandbyPhrase,
  matchWakeOrProtocol,
  playStandbyChime,
  playWakeChime,
  WakeWordEngine,
} from "../utils/wakeWordEngine";

const TASKS_STORAGE_KEY = "jarvis_hud_directives_v1";
const LOGS_STORAGE_KEY = "jarvis_hud_action_log_v1";
const WAKE_WORD_STORAGE_KEY = "jarvis_hud_wake_word_v1";
const PROTOCOLS_STORAGE_KEY = "jarvis_hud_protocols_v1";

const DEFAULT_DIRECTIVES: DirectiveTask[] = [
  {
    id: "dir-seed-1",
    title: "Review Q4 telemetry anomaly report",
    completed: false,
    createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
    updatedAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
  },
  {
    id: "dir-seed-2",
    title: "Prepare briefing notes for Pepper",
    completed: false,
    createdAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
  },
  {
    id: "dir-seed-3",
    title: "Calibrate voice neural audio buffers",
    completed: true,
    createdAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 3600_000).toISOString(),
  },
];

function formatNowTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function loadStoredTasks(): DirectiveTask[] {
  try {
    const raw = localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return DEFAULT_DIRECTIVES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_DIRECTIVES;
  } catch {
    return DEFAULT_DIRECTIVES;
  }
}

function loadStoredLogs(): ActionLogEntry[] {
  try {
    const raw = localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

interface PerformanceWithMemory extends Performance {
  memory?: {
    usedJSHeapSize: number;
    totalJSHeapSize: number;
    jsHeapSizeLimit: number;
  };
}

interface NavigatorWithMemory extends Navigator {
  deviceMemory?: number;
}

export interface UseJarvisSessionOptions {
  aiProvider?: AiProviderId;
  aiModel?: string;
  getIntegrationTokens?: () => {
    googleAccessToken: string | null;
    msSessionToken: string | null;
  };
}

export function useJarvisSession(options?: UseJarvisSessionOptions) {
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("offline");
  const [micActive, setMicActive] = useState(false);
  const [wakeWordSupported] = useState<boolean>(() => isWakeWordSupported());
  const [wakeWordEnabled, setWakeWordEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WAKE_WORD_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [wakeWordListening, setWakeWordListening] = useState(false);
  const [wakeWordHeard, setWakeWordHeard] = useState("");
  const [protocols, setProtocols] = useState<VoiceProtocolConfig>(() => {
    try {
      const raw = localStorage.getItem(PROTOCOLS_STORAGE_KEY);
      if (!raw) return DEFAULT_VOICE_PROTOCOLS;
      const parsed = JSON.parse(raw) as Partial<VoiceProtocolConfig>;
      return {
        activationPhrases:
          Array.isArray(parsed.activationPhrases) &&
          parsed.activationPhrases.length > 0
            ? parsed.activationPhrases
            : DEFAULT_VOICE_PROTOCOLS.activationPhrases,
        standbyPhrases:
          Array.isArray(parsed.standbyPhrases) &&
          parsed.standbyPhrases.length > 0
            ? parsed.standbyPhrases
            : DEFAULT_VOICE_PROTOCOLS.standbyPhrases,
        customCommands: Array.isArray(parsed.customCommands)
          ? parsed.customCommands
          : DEFAULT_VOICE_PROTOCOLS.customCommands,
      };
    } catch {
      return DEFAULT_VOICE_PROTOCOLS;
    }
  });
  const [visionMode, setVisionMode] = useState<VisionMode>("off");
  const [visionStream, setVisionStream] = useState<MediaStream | null>(null);
  const [isCommandBusy, setIsCommandBusy] = useState(false);

  const [tasks, setTasks] = useState<DirectiveTask[]>(loadStoredTasks);
  const [actionLog, setActionLog] = useState<ActionLogEntry[]>(loadStoredLogs);
  const [captions, setCaptions] = useState<CaptionEntry[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionPrompt, setPermissionPrompt] =
    useState<PermissionPromptState | null>(null);

  const [activeDraft, setActiveDraft] = useState<DraftMessagePayload | null>(
    null
  );
  const [telemetryPulse, setTelemetryPulse] = useState(false);
  const [directivesPulse, setDirectivesPulse] = useState(false);
  const [lastFrameTimestamp, setLastFrameTimestamp] = useState<number | null>(
    null
  );

  const [telemetry, setTelemetry] = useState<SystemTelemetry>(() => {
    const cores =
      typeof navigator !== "undefined" && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 8;
    const totalGb =
      typeof navigator !== "undefined" &&
      (navigator as NavigatorWithMemory).deviceMemory
        ? Math.max(8, (navigator as NavigatorWithMemory).deviceMemory! * 2)
        : 32;
    return {
      cpuLoadPct: 24.6,
      cpuCores: cores,
      cpuClockGhz: 4.2,
      ramUsedGb: Number((totalGb * 0.48).toFixed(1)),
      ramTotalGb: totalGb,
      ramPercent: 48.0,
      jsHeapMb: null,
      networkLatencyMs: 22,
      networkJitterMs: 3,
      latencyElevated: false,
      voiceEnginePct: 18,
      visionFeedActive: false,
      visionSource: "off",
      activeDirectivesCount: 2,
      updatedAt: formatNowTime(),
    };
  });

  // Mutable refs to avoid stale closures in audio/video/WS callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const micEngineRef = useRef<MicCaptureEngine | null>(null);
  const playbackEngineRef = useRef<AudioPlaybackEngine | null>(null);
  const wakeEngineRef = useRef<WakeWordEngine | null>(null);
  const pendingWakeCommandRef = useRef<string | null>(null);
  const protocolsRef = useRef<VoiceProtocolConfig>(protocols);
  const standbyTimerRef = useRef<number | null>(null);
  const pendingStandbyRef = useRef<boolean>(false);
  const liveTranscriptWindowRef = useRef<string>("");
  const tasksRef = useRef<DirectiveTask[]>(tasks);
  const telemetryRef = useRef<SystemTelemetry>(telemetry);
  const visionModeRef = useRef<VisionMode>(visionMode);
  const visionStreamRef = useRef<MediaStream | null>(null);
  const visionVideoElRef = useRef<HTMLVideoElement | null>(null);
  const visionIntervalRef = useRef<number | null>(null);
  const latestVisionFrameRef = useRef<string | null>(null);
  const captionsRef = useRef<CaptionEntry[]>(captions);
  const connectionStateRef = useRef<ConnectionState>(connectionState);
  const lastRttRef = useRef<number>(22);
  const pendingPermissionActionRef = useRef<(() => Promise<void>) | null>(null);
  const aiProviderRef = useRef<AiProviderId>(options?.aiProvider ?? "gemini");
  const aiModelRef = useRef<string>(options?.aiModel ?? "gemini-4-hydrogen");
  const getIntegrationTokensRef = useRef(options?.getIntegrationTokens);

  useEffect(() => {
    aiProviderRef.current = options?.aiProvider ?? "gemini";
    aiModelRef.current = options?.aiModel ?? "gemini-4-hydrogen";
    getIntegrationTokensRef.current = options?.getIntegrationTokens;
  }, [options?.aiProvider, options?.aiModel, options?.getIntegrationTokens]);

  useEffect(() => {
    tasksRef.current = tasks;
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore storage quota errors
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "context_sync",
          tasks,
          telemetry: telemetryRef.current,
        })
      );
    }
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(actionLog.slice(0, 50)));
    } catch {
      // Ignore storage quota errors
    }
  }, [actionLog]);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    visionModeRef.current = visionMode;
  }, [visionMode]);

  useEffect(() => {
    captionsRef.current = captions;
  }, [captions]);

  useEffect(() => {
    connectionStateRef.current = connectionState;
  }, [connectionState]);

  useEffect(() => {
    protocolsRef.current = protocols;
    wakeEngineRef.current?.updateProtocols(protocols);
    try {
      localStorage.setItem(PROTOCOLS_STORAGE_KEY, JSON.stringify(protocols));
    } catch {
      // Ignore storage errors
    }
  }, [protocols]);

  const appendOrUpdateCaption = useCallback(
    (speaker: "user" | "jarvis", chunkText: string, appendChunk = false) => {
      const cleaned = chunkText.trim();
      if (!cleaned) return;
      setCaptions((prev) => {
        const last = prev[prev.length - 1];
        if (appendChunk && last && last.speaker === speaker && !last.isFinal) {
          const needsSpace =
            !last.text.endsWith(" ") &&
            !cleaned.startsWith(" ") &&
            !/^[.,!?;:'"]/.test(cleaned);
          const merged = `${last.text}${needsSpace ? " " : ""}${cleaned}`;
          return [
            ...prev.slice(0, -1),
            { ...last, text: merged, timestamp: formatNowTime() },
          ];
        }
        const entry: CaptionEntry = {
          id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          speaker,
          text: cleaned,
          timestamp: formatNowTime(),
          isFinal: !appendChunk,
        };
        return [...prev.slice(-11), entry];
      });
    },
    []
  );

  const finalizeCaptions = useCallback(() => {
    setCaptions((prev) =>
      prev.map((c) => (c.isFinal ? c : { ...c, isFinal: true }))
    );
  }, []);

  const triggerTelemetryHighlight = useCallback(() => {
    setTelemetryPulse(true);
    window.setTimeout(() => setTelemetryPulse(false), 2200);
  }, []);

  const triggerDirectivesHighlight = useCallback(() => {
    setDirectivesPulse(true);
    window.setTimeout(() => setDirectivesPulse(false), 1800);
  }, []);

  // Poll real network latency & browser telemetry every 2 seconds
  useEffect(() => {
    let active = true;

    const sampleTelemetry = async () => {
      let rttMs = lastRttRef.current;
      try {
        const start = performance.now();
        await fetch("/api/ping", { cache: "no-store" });
        rttMs = Math.max(1, Math.round(performance.now() - start));
      } catch {
        rttMs = Math.min(240, lastRttRef.current + 18);
      }

      if (!active) return;

      const jitter = Math.abs(rttMs - lastRttRef.current);
      lastRttRef.current = rttMs;

      const perfMem = (performance as PerformanceWithMemory).memory;
      const jsHeapMb = perfMem
        ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024))
        : null;

      const cores = navigator.hardwareConcurrency || 8;
      const totalGb = (navigator as NavigatorWithMemory).deviceMemory
        ? Math.max(8, (navigator as NavigatorWithMemory).deviceMemory! * 2)
        : 32;

      const isLive =
        connectionStateRef.current === "listening" ||
        connectionStateRef.current === "speaking" ||
        connectionStateRef.current === "executing";
      const hasVision = visionModeRef.current !== "off";

      setTelemetry((prev) => {
        const baseLoad = 16 + (isLive ? 14 : 0) + (hasVision ? 12 : 0);
        const drift = (Math.random() - 0.48) * 5.2;
        const cpuLoadPct = Number(
          Math.max(8, Math.min(89, prev.cpuLoadPct * 0.65 + (baseLoad + drift) * 0.35)).toFixed(1)
        );
        const ramPctBase = jsHeapMb
          ? Math.min(88, Math.max(24, 38 + (jsHeapMb / 512) * 28))
          : Math.min(84, Math.max(32, prev.ramPercent + (Math.random() - 0.5) * 1.4));
        const ramPercent = Number(ramPctBase.toFixed(1));
        const ramUsedGb = Number(((totalGb * ramPercent) / 100).toFixed(1));
        const voiceEnginePct =
          connectionStateRef.current === "speaking"
            ? 94
            : connectionStateRef.current === "listening"
              ? 78
              : connectionStateRef.current === "executing"
                ? 88
                : 12;

        const next: SystemTelemetry = {
          cpuLoadPct,
          cpuCores: cores,
          cpuClockGhz: Number((3.8 + (cpuLoadPct / 100) * 1.1).toFixed(2)),
          ramUsedGb,
          ramTotalGb: totalGb,
          ramPercent,
          jsHeapMb,
          networkLatencyMs: rttMs,
          networkJitterMs: jitter,
          latencyElevated: rttMs >= 65 || jitter >= 25,
          voiceEnginePct,
          visionFeedActive: hasVision,
          visionSource: visionModeRef.current,
          activeDirectivesCount: tasksRef.current.filter((t) => !t.completed)
            .length,
          updatedAt: formatNowTime(),
        };

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "context_sync",
              telemetry: next,
            })
          );
        }

        return next;
      });
    };

    void sampleTelemetry();
    const intervalId = window.setInterval(() => {
      void sampleTelemetry();
    }, 2000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const stopVision = useCallback(() => {
    if (visionIntervalRef.current !== null) {
      window.clearInterval(visionIntervalRef.current);
      visionIntervalRef.current = null;
    }
    if (visionStreamRef.current) {
      for (const track of visionStreamRef.current.getTracks()) {
        track.onended = null;
        track.stop();
      }
      visionStreamRef.current = null;
    }
    if (visionVideoElRef.current) {
      visionVideoElRef.current.srcObject = null;
      visionVideoElRef.current = null;
    }
    latestVisionFrameRef.current = null;
    setVisionStream(null);
    setVisionMode("off");
    setLastFrameTimestamp(null);
  }, []);

  const startVisionCaptureLoop = useCallback((stream: MediaStream) => {
    const hiddenVideo = document.createElement("video");
    hiddenVideo.srcObject = stream;
    hiddenVideo.muted = true;
    hiddenVideo.playsInline = true;
    void hiddenVideo.play().catch(() => {});
    visionVideoElRef.current = hiddenVideo;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    const captureFrame = () => {
      if (!ctx || !hiddenVideo.videoWidth || !hiddenVideo.videoHeight) return;
      const maxDim = 768;
      const scale = Math.min(
        1,
        maxDim / Math.max(hiddenVideo.videoWidth, hiddenVideo.videoHeight)
      );
      canvas.width = Math.max(1, Math.round(hiddenVideo.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(hiddenVideo.videoHeight * scale));
      ctx.drawImage(hiddenVideo, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
      const base64 = dataUrl.split(",")[1];
      if (!base64) return;

      latestVisionFrameRef.current = base64;
      setLastFrameTimestamp(Date.now());

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "video", data: base64 }));
      }
    };

    // Capture 1 frame per second max per Live API guideline
    visionIntervalRef.current = window.setInterval(captureFrame, 1000);
    window.setTimeout(captureFrame, 350);
  }, []);

  const activateCamera = useCallback(async () => {
    setErrorMessage(null);
    setPermissionPrompt(null);
    stopVision();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: false,
      });

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => stopVision();
      }

      visionStreamRef.current = stream;
      setVisionStream(stream);
      setVisionMode("camera");
      startVisionCaptureLoop(stream);
    } catch (err) {
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      setPermissionPrompt({
        kind: "camera",
        title: denied ? "Camera Access Denied" : "Camera Unavailable",
        message: denied
          ? "Browser camera permission was declined. Enable camera access in your browser site settings and try again."
          : "No active camera device could be accessed in this browser session.",
        isDenied: true,
      });
    }
  }, [startVisionCaptureLoop, stopVision]);

  const activateScreenShare = useCallback(async () => {
    setErrorMessage(null);
    setPermissionPrompt(null);
    stopVision();
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("Screen capture is not supported in this browser.");
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 10 } },
        audio: false,
      });

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => stopVision();
      }

      visionStreamRef.current = stream;
      setVisionStream(stream);
      setVisionMode("screen");
      startVisionCaptureLoop(stream);
    } catch (err) {
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "AbortError");
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setPermissionPrompt({
        kind: "screen",
        title: denied ? "Screen Share Permission Declined" : "Screen Share Unavailable",
        message: denied
          ? "Screen sharing was cancelled or blocked by browser permissions. Grant display capture access to let J.A.R.V.I.S. view your screen."
          : err instanceof Error
            ? err.message
            : "Unable to start screen capture.",
        isDenied: true,
      });
    }
  }, [startVisionCaptureLoop, stopVision]);

  const toggleCamera = useCallback(() => {
    if (visionModeRef.current === "camera") {
      stopVision();
      return;
    }
    pendingPermissionActionRef.current = activateCamera;
    setPermissionPrompt({
      kind: "camera",
      title: "Enable Webcam Vision",
      message:
        "J.A.R.V.I.S. will sample 1 frame per second from your webcam so you can ask visual questions in real time. You can stop the feed at any moment.",
      isDenied: false,
    });
  }, [activateCamera, stopVision]);

  const toggleScreenShare = useCallback(() => {
    if (visionModeRef.current === "screen") {
      stopVision();
      return;
    }
    pendingPermissionActionRef.current = activateScreenShare;
    setPermissionPrompt({
      kind: "screen",
      title: "Share Screen with J.A.R.V.I.S.",
      message:
        "Choose a window, tab, or display to stream at 1 frame per second so J.A.R.V.I.S. can see what you are working on and assist live.",
      isDenied: false,
    });
  }, [activateScreenShare, stopVision]);

  const disconnectVoice = useCallback(async () => {
    if (standbyTimerRef.current !== null) {
      window.clearTimeout(standbyTimerRef.current);
      standbyTimerRef.current = null;
    }
    pendingStandbyRef.current = false;
    liveTranscriptWindowRef.current = "";

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (micEngineRef.current) {
      await micEngineRef.current.stop();
      micEngineRef.current = null;
    }
    if (playbackEngineRef.current) {
      playbackEngineRef.current.interrupt();
    }
    setMicActive(false);
    setConnectionState("offline");
    finalizeCaptions();
  }, [finalizeCaptions]);

  const enterStandbyMode = useCallback(
    async (withLog = true) => {
      if (standbyTimerRef.current !== null) {
        window.clearTimeout(standbyTimerRef.current);
        standbyTimerRef.current = null;
      }
      pendingStandbyRef.current = false;

      setWakeWordEnabled(true);
      try {
        localStorage.setItem(WAKE_WORD_STORAGE_KEY, "true");
      } catch {
        // Ignore
      }

      if (withLog) {
        setActionLog((prev) =>
          [
            {
              id: `standby-${Date.now()}`,
              timestamp: formatNowTime(),
              toolName: "set_assistant_mode" as const,
              invocationLabel: 'set_assistant_mode("standby")',
              status: "completed" as const,
              summary: 'Entered silent standby · awaiting "JARVIS Activate"',
            },
            ...prev,
          ].slice(0, 50)
        );
      }

      playStandbyChime();
      await disconnectVoice();
    },
    [disconnectVoice]
  );

  const scheduleStandbyAfterReply = useCallback(
    (delayMs = 2400) => {
      pendingStandbyRef.current = true;
      setWakeWordEnabled(true);
      try {
        localStorage.setItem(WAKE_WORD_STORAGE_KEY, "true");
      } catch {
        // Ignore
      }
      if (standbyTimerRef.current !== null) {
        window.clearTimeout(standbyTimerRef.current);
      }
      standbyTimerRef.current = window.setTimeout(() => {
        standbyTimerRef.current = null;
        if (pendingStandbyRef.current) {
          void enterStandbyMode(false);
        }
      }, delayMs);
    },
    [enterStandbyMode]
  );

  const clearMemory = useCallback(() => {
    liveTranscriptWindowRef.current = "";
    setCaptions([]);
    setActionLog((prev) =>
      [
        {
          id: `memory-${Date.now()}`,
          timestamp: formatNowTime(),
          toolName: "set_assistant_mode" as const,
          invocationLabel: 'set_assistant_mode("clear_memory")',
          status: "completed" as const,
          summary: "Cleared conversation history and AI context window",
        },
        ...prev,
      ].slice(0, 50)
    );
    // If a live session is active, close it so the next turn starts with zero prior Gemini Live memory
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      void disconnectVoice();
    }
  }, [disconnectVoice]);

  const applyModeAction = useCallback(
    (mode: AssistantModeAction, fromLiveVoice: boolean) => {
      switch (mode) {
        case "standby":
          if (fromLiveVoice) {
            scheduleStandbyAfterReply(2600);
          } else {
            void enterStandbyMode(false);
          }
          break;
        case "camera_on":
          if (visionModeRef.current !== "camera") {
            void activateCamera();
          }
          break;
        case "camera_off":
          if (visionModeRef.current === "camera") {
            stopVision();
          }
          break;
        case "screen_on":
          if (visionModeRef.current !== "screen") {
            void activateScreenShare();
          }
          break;
        case "screen_off":
          if (visionModeRef.current === "screen") {
            stopVision();
          }
          break;
        case "clear_log":
          setActionLog([]);
          break;
        case "clear_memory":
          liveTranscriptWindowRef.current = "";
          setCaptions([]);
          break;
      }
    },
    [
      activateCamera,
      activateScreenShare,
      enterStandbyMode,
      scheduleStandbyAfterReply,
      stopVision,
    ]
  );

  const connectVoice = useCallback(async () => {
    setErrorMessage(null);
    setPermissionPrompt(null);
    setConnectionState("connecting");

    try {
      if (!playbackEngineRef.current) {
        playbackEngineRef.current = new AudioPlaybackEngine((isSpeaking) => {
          setConnectionState((prev) => {
            if (prev === "offline" || prev === "error" || prev === "connecting") {
              return prev;
            }
            if (prev === "executing") return prev;
            return isSpeaking ? "speaking" : "listening";
          });
        });
      }
      playbackEngineRef.current.init();

      const micEngine = new MicCaptureEngine();
      await micEngine.start((pcmBase64) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: "audio", data: pcmBase64 })
          );
        }
      });
      micEngineRef.current = micEngine;
      setMicActive(true);

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        const tokens = getIntegrationTokensRef.current?.();
        ws.send(
          JSON.stringify({
            type: "context_sync",
            tasks: tasksRef.current,
            telemetry: telemetryRef.current,
            googleAccessToken: tokens?.googleAccessToken ?? null,
            msSessionToken: tokens?.msSessionToken ?? null,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === "session_ready") {
            setConnectionState("listening");
            if (pendingWakeCommandRef.current) {
              const queuedText = pendingWakeCommandRef.current;
              pendingWakeCommandRef.current = null;
              ws.send(JSON.stringify({ type: "text", text: queuedText }));
            }
            return;
          }

          if (msg.type === "audio" && msg.data) {
            playbackEngineRef.current?.enqueuePcm24kBase64(msg.data);
            return;
          }

          if (msg.type === "interrupted") {
            playbackEngineRef.current?.interrupt();
            finalizeCaptions();
            setConnectionState("listening");
            return;
          }

          if (msg.type === "input_transcript" && msg.text) {
            appendOrUpdateCaption("user", msg.text, true);
            liveTranscriptWindowRef.current =
              `${liveTranscriptWindowRef.current} ${msg.text}`
                .trim()
                .slice(-140);

            if (
              !pendingStandbyRef.current &&
              matchStandbyPhrase(
                liveTranscriptWindowRef.current,
                protocolsRef.current
              )
            ) {
              liveTranscriptWindowRef.current = "";
              scheduleStandbyAfterReply(2000);
            }
            return;
          }

          if (msg.type === "output_transcript" && msg.text) {
            appendOrUpdateCaption("jarvis", msg.text, true);
            return;
          }

          if (msg.type === "turn_complete") {
            finalizeCaptions();
            liveTranscriptWindowRef.current = "";
            if (pendingStandbyRef.current) {
              scheduleStandbyAfterReply(1400);
            }
            setConnectionState((prev) =>
              prev === "executing" ? "listening" : prev
            );
            return;
          }

          if (msg.type === "tool_start") {
            setConnectionState("executing");
            const pendingEntry: ActionLogEntry = {
              id: msg.id,
              timestamp: formatNowTime(),
              toolName: msg.toolName,
              invocationLabel: msg.invocationLabel,
              status: "running",
              summary: "Executing tool call...",
            };
            setActionLog((prev) => [pendingEntry, ...prev].slice(0, 50));
            return;
          }

          if (msg.type === "tool_result" && msg.logEntry) {
            const completedEntry = msg.logEntry as ActionLogEntry;
            setActionLog((prev) => {
              const exists = prev.some((e) => e.id === completedEntry.id);
              if (exists) {
                return prev.map((e) =>
                  e.id === completedEntry.id ? completedEntry : e
                );
              }
              return [completedEntry, ...prev].slice(0, 50);
            });

            if (msg.taskMutation) {
              const mutation = msg.taskMutation as TaskMutationEvent;
              if (Array.isArray(mutation.tasks)) {
                setTasks(mutation.tasks);
                triggerDirectivesHighlight();
              }
            }

            if (msg.draftPayload) {
              setActiveDraft(msg.draftPayload as DraftMessagePayload);
            }

            if (msg.telemetryRequested) {
              triggerTelemetryHighlight();
            }

            if (msg.modeAction) {
              applyModeAction(msg.modeAction as AssistantModeAction, true);
            }

            setConnectionState("listening");
            return;
          }

          if (msg.type === "error") {
            setErrorMessage(
              msg.message || "Gemini Live audio link encountered an error."
            );
            setConnectionState("error");
            return;
          }

          if (msg.type === "session_closed") {
            void disconnectVoice();
          }
        } catch {
          // Ignore malformed packets
        }
      };

      ws.onerror = () => {
        setErrorMessage(
          "WebSocket connection to J.A.R.V.I.S. Live server failed."
        );
        setConnectionState("error");
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          void disconnectVoice();
        }
      };
    } catch (err) {
      await disconnectVoice();
      const denied =
        err instanceof DOMException &&
        (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
      setPermissionPrompt({
        kind: "microphone",
        title: denied ? "Microphone Permission Required" : "Microphone Unavailable",
        message: denied
          ? "Microphone access was blocked. Allow microphone permission in your browser settings to speak with J.A.R.V.I.S. in real time, or use the text command bar below."
          : err instanceof Error
            ? err.message
            : "Could not access microphone audio stream.",
        isDenied: true,
      });
    }
  }, [
    appendOrUpdateCaption,
    applyModeAction,
    disconnectVoice,
    finalizeCaptions,
    scheduleStandbyAfterReply,
    triggerDirectivesHighlight,
    triggerTelemetryHighlight,
  ]);

  const toggleVoiceSession = useCallback(async () => {
    if (
      connectionStateRef.current !== "offline" &&
      connectionStateRef.current !== "error"
    ) {
      await disconnectVoice();
      return;
    }

    // Check if microphone permission is already granted to avoid redundant modal
    let alreadyGranted = false;
    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({
          name: "microphone" as PermissionName,
        });
        alreadyGranted = perm.state === "granted";
      }
    } catch {
      alreadyGranted = false;
    }

    if (alreadyGranted) {
      await connectVoice();
      return;
    }

    pendingPermissionActionRef.current = connectVoice;
    setPermissionPrompt({
      kind: "microphone",
      title: "Enable Live Microphone Stream",
      message:
        "J.A.R.V.I.S. streams 16 kHz microphone audio to Gemini Live API for natural two-way conversation with instant voice interruption.",
      isDenied: false,
    });
  }, [connectVoice, disconnectVoice]);

  const toggleWakeWord = useCallback(() => {
    if (!wakeWordSupported) {
      setErrorMessage(
        "Microphone access is unavailable in this browser environment."
      );
      return;
    }

    setErrorMessage(null);

    // Unlock 24kHz playback AudioContext synchronously inside user click gesture
    if (!playbackEngineRef.current) {
      playbackEngineRef.current = new AudioPlaybackEngine((isSpeaking) => {
        setConnectionState((prev) => {
          if (prev === "offline" || prev === "error" || prev === "connecting") {
            return prev;
          }
          if (prev === "executing") return prev;
          return isSpeaking ? "speaking" : "listening";
        });
      });
    }
    playbackEngineRef.current.init();

    setWakeWordEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(WAKE_WORD_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, [wakeWordSupported]);

  // Run /api/wake live transcription listener whenever enabled and live session is offline
  useEffect(() => {
    if (!wakeWordEnabled || !wakeWordSupported || connectionState !== "offline") {
      if (wakeEngineRef.current) {
        const existing = wakeEngineRef.current;
        wakeEngineRef.current = null;
        void existing.stop();
      }
      return;
    }

    const engine = new WakeWordEngine({
      protocols: protocolsRef.current,
      onWake: (match) => {
        setWakeWordHeard("");
        const triggerDisplay = match.triggerLabel || "JARVIS Activate";

        if (match.customCommand) {
          pendingWakeCommandRef.current = match.customCommand.directive;
          appendOrUpdateCaption(
            "user",
            `${match.customCommand.phrase} → ${match.customCommand.directive}`,
            false
          );
          setActionLog((prev) =>
            [
              {
                id: `protocol-${Date.now()}`,
                timestamp: formatNowTime(),
                toolName: "system" as const,
                invocationLabel: `protocol("${match.customCommand!.phrase}")`,
                status: "completed" as const,
                summary: `Triggered trained command: ${match.customCommand!.directive}`,
              },
              ...prev,
            ].slice(0, 50)
          );
        } else if (match.trailingCommand) {
          pendingWakeCommandRef.current = match.trailingCommand;
          appendOrUpdateCaption(
            "user",
            `${triggerDisplay}: ${match.trailingCommand}`,
            false
          );
        } else {
          pendingWakeCommandRef.current =
            'I just woke you from standby by saying "JARVIS Activate". Give a brief one-sentence British confirmation that you are online and listening.';
          appendOrUpdateCaption("user", triggerDisplay, false);
        }
        void connectVoice();
      },
      onStatusChange: (listening) => {
        setWakeWordListening(listening);
      },
      onHeardText: (text) => {
        setWakeWordHeard(text);
      },
      onError: (err) => {
        setWakeWordEnabled(false);
        setWakeWordListening(false);
        setWakeWordHeard("");
        try {
          localStorage.setItem(WAKE_WORD_STORAGE_KEY, "false");
        } catch {
          // Ignore
        }
        const denied =
          err instanceof DOMException &&
          (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
        setPermissionPrompt({
          kind: "microphone",
          title: denied
            ? "Microphone Access Required for Standby Mode"
            : "Standby Microphone Unavailable",
          message: denied
            ? 'Allow microphone permission in your browser to use hands-free Standby & "JARVIS Activate" commands.'
            : err instanceof Error
              ? err.message
              : "Could not access microphone for standby sensor.",
          isDenied: true,
        });
      },
    });

    wakeEngineRef.current = engine;
    void engine.start();

    return () => {
      if (wakeEngineRef.current === engine) {
        wakeEngineRef.current = null;
      }
      void engine.stop();
    };
  }, [
    appendOrUpdateCaption,
    connectVoice,
    connectionState,
    wakeWordEnabled,
    wakeWordSupported,
  ]);

  const confirmPermissionPrompt = useCallback(async () => {
    const action = pendingPermissionActionRef.current;
    pendingPermissionActionRef.current = null;
    setPermissionPrompt(null);
    if (action) {
      await action();
    }
  }, []);

  const dismissPermissionPrompt = useCallback(() => {
    pendingPermissionActionRef.current = null;
    setPermissionPrompt(null);
  }, []);

  const sendTextCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isCommandBusy) return;

      setErrorMessage(null);

      // Direct local protocol shortcuts from text bar
      if (/^(clear|reset|wipe|forget)\s+(the\s+)?(memory|conversation|chat|history)$/i.test(text)) {
        clearMemory();
        return;
      }

      if (matchStandbyPhrase(text, protocolsRef.current)) {
        appendOrUpdateCaption("user", text, false);
        appendOrUpdateCaption(
          "jarvis",
          'Entering standby mode, sir. Say "JARVIS Activate" whenever you require assistance.',
          false
        );
        await enterStandbyMode(true);
        return;
      }

      if (
        connectionStateRef.current === "offline" &&
        matchWakeOrProtocol(text, protocolsRef.current).matched &&
        !matchCustomCommand(text, protocolsRef.current)
      ) {
        const wakeMatch = matchWakeOrProtocol(text, protocolsRef.current);
        appendOrUpdateCaption("user", text, false);
        playWakeChime();
        if (wakeMatch.trailingCommand) {
          pendingWakeCommandRef.current = wakeMatch.trailingCommand;
        } else {
          pendingWakeCommandRef.current =
            'I just activated you with "JARVIS Activate". Give a brief one-sentence British confirmation that you are online and listening.';
        }
        await connectVoice();
        return;
      }

      // Expand trained custom command macro if typed
      const customMacro = matchCustomCommand(text, protocolsRef.current);
      const effectiveText = customMacro ? customMacro.directive : text;

      appendOrUpdateCaption(
        "user",
        customMacro ? `${customMacro.phrase} → ${customMacro.directive}` : text,
        false
      );

      // If Live voice session is connected, inject text directly into Live stream
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "text", text: effectiveText }));
        return;
      }

      // Otherwise execute via full-stack /api/command endpoint
      setIsCommandBusy(true);
      setConnectionState("executing");

      try {
        const history = captionsRef.current.slice(-8).map((c) => ({
          role: c.speaker === "user" ? ("user" as const) : ("model" as const),
          text: c.text,
        }));

        const tokens = getIntegrationTokensRef.current?.();
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (tokens?.googleAccessToken) {
          headers.Authorization = `Bearer ${tokens.googleAccessToken}`;
        }
        if (tokens?.msSessionToken) {
          headers["X-Microsoft-Session"] = tokens.msSessionToken;
        }

        const res = await fetch("/api/command", {
          method: "POST",
          headers,
          body: JSON.stringify({
            text: effectiveText,
            history,
            tasks: tasksRef.current,
            telemetry: telemetryRef.current,
            visionFrameBase64: latestVisionFrameRef.current,
            provider: aiProviderRef.current,
            model: aiModelRef.current,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Command execution failed.");
        }

        if (Array.isArray(data.actionLogs) && data.actionLogs.length > 0) {
          setActionLog((prev) =>
            [...data.actionLogs.reverse(), ...prev].slice(0, 50)
          );
        }

        if (Array.isArray(data.updatedTasks)) {
          setTasks(data.updatedTasks);
          triggerDirectivesHighlight();
        }

        if (data.draftPayload) {
          setActiveDraft(data.draftPayload);
        }

        if (data.telemetryRequested) {
          triggerTelemetryHighlight();
        }

        if (data.modeAction) {
          applyModeAction(data.modeAction as AssistantModeAction, false);
        }

        if (data.replyText) {
          appendOrUpdateCaption("jarvis", data.replyText, false);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to communicate with J.A.R.V.I.S. server.";
        setErrorMessage(msg);
      } finally {
        setIsCommandBusy(false);
        setConnectionState((prev) =>
          wsRef.current?.readyState === WebSocket.OPEN ? prev : "offline"
        );
      }
    },
    [
      appendOrUpdateCaption,
      applyModeAction,
      clearMemory,
      connectVoice,
      enterStandbyMode,
      isCommandBusy,
      triggerDirectivesHighlight,
      triggerTelemetryHighlight,
    ]
  );

  const resetProtocols = useCallback(() => {
    setProtocols(DEFAULT_VOICE_PROTOCOLS);
  }, []);

  // Manual CRUD handlers for Active Directives
  const addManualTask = useCallback((title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    const newTask: DirectiveTask = {
      id: `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: trimmed,
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setTasks((prev) => [newTask, ...prev]);
    setActionLog((prev) =>
      [
        {
          id: `manual-${Date.now()}`,
          timestamp: formatNowTime(),
          toolName: "manage_tasks" as const,
          invocationLabel: `manage_tasks("add", "${trimmed}")`,
          status: "completed" as const,
          summary: `Added directive manually: ${trimmed}`,
        },
        ...prev,
      ].slice(0, 50)
    );
  }, []);

  const toggleTaskCompleted = useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id
          ? {
              ...task,
              completed: !task.completed,
              updatedAt: new Date().toISOString(),
            }
          : task
      )
    );
  }, []);

  const removeTask = useCallback((id: string) => {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }, []);

  const clearActionLog = useCallback(() => {
    setActionLog([]);
  }, []);

  const clearTasks = useCallback(() => {
    setTasks([]);
  }, []);

  const syncTokensToLive = useCallback(
    (googleAccessToken: string | null, msSessionToken: string | null) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "context_sync",
            googleAccessToken,
            msSessionToken,
          })
        );
      }
    },
    []
  );

  const announceHudAlert = useCallback(
    (alert: HudAlertItem, announceByVoice: boolean) => {
      setActionLog((prev) =>
        [
          {
            id: `alert-${alert.id}-${Date.now()}`,
            timestamp: alert.timestamp,
            toolName:
              alert.kind === "email"
                ? ("get_email_summary" as const)
                : ("get_calendar_schedule" as const),
            invocationLabel: `alert.${alert.kind}("${alert.source}")`,
            status: "completed" as const,
            summary: `${alert.title} · ${alert.detail}`,
          },
          ...prev,
        ].slice(0, 50)
      );

      appendOrUpdateCaption("jarvis", `${alert.title}. ${alert.detail}`, false);

      if (announceByVoice && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "text",
            text: `Announce this incoming alert briefly to the user in one concise British sentence: ${alert.title}. ${alert.detail}`,
          })
        );
      }
    },
    [appendOrUpdateCaption]
  );

  const factoryReset = useCallback(() => {
    liveTranscriptWindowRef.current = "";
    setCaptions([]);
    setActionLog([]);
    setTasks([]);
    setProtocols(DEFAULT_VOICE_PROTOCOLS);
    setWakeWordEnabled(false);
    try {
      localStorage.removeItem(TASKS_STORAGE_KEY);
      localStorage.removeItem(LOGS_STORAGE_KEY);
      localStorage.removeItem(PROTOCOLS_STORAGE_KEY);
      localStorage.removeItem(WAKE_WORD_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      void disconnectVoice();
    }
  }, [disconnectVoice]);

  const getAudioAnalysers = useCallback(() => {
    return {
      inputAnalyser:
        micEngineRef.current?.getAnalyser() ??
        wakeEngineRef.current?.getAnalyser() ??
        null,
      outputAnalyser: playbackEngineRef.current?.getAnalyser() ?? null,
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      void wakeEngineRef.current?.stop();
      stopVision();
      void disconnectVoice();
      void playbackEngineRef.current?.dispose();
    };
  }, [disconnectVoice, stopVision]);

  return {
    connectionState,
    micActive,
    wakeWordEnabled,
    wakeWordListening,
    wakeWordHeard,
    wakeWordSupported,
    protocols,
    setProtocols,
    resetProtocols,
    visionMode,
    visionStream,
    lastFrameTimestamp,
    isCommandBusy,
    tasks,
    actionLog,
    captions,
    telemetry,
    telemetryPulse,
    directivesPulse,
    activeDraft,
    setActiveDraft,
    errorMessage,
    setErrorMessage,
    permissionPrompt,
    confirmPermissionPrompt,
    dismissPermissionPrompt,
    toggleVoiceSession,
    toggleWakeWord,
    enterStandbyMode,
    toggleCamera,
    toggleScreenShare,
    stopVision,
    sendTextCommand,
    addManualTask,
    toggleTaskCompleted,
    removeTask,
    clearActionLog,
    clearTasks,
    clearMemory,
    factoryReset,
    syncTokensToLive,
    announceHudAlert,
    getAudioAnalysers,
  };
}
