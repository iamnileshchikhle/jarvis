import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocket, WebSocketServer } from "ws";
import { LiveServerMessage, Modality } from "@google/genai";
import { getServerConfigStatus } from "./server/aiProviders.ts";
import {
  completeMicrosoftOAuthCallback,
  createMicrosoftAuthUrl,
  fetchGoogleEmails,
  fetchGoogleSchedule,
  fetchMicrosoftSchedule,
  revokeMicrosoftSession,
} from "./server/integrations.ts";
import {
  JARVIS_FUNCTION_DECLARATIONS,
  JARVIS_SYSTEM_INSTRUCTION,
  executeJarvisTool,
  extractFriendlyError,
  formatToolInvocationLabel,
  getGeminiLiveClient,
  processTextCommand,
  sanitizeSpokenText,
  summarizeEmailsWithAi,
  type SessionContextSnapshot,
} from "./server/jarvisTools.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

interface LiveClientPacket {
  type: "audio" | "video" | "text" | "context_sync";
  data?: string;
  text?: string;
  tasks?: SessionContextSnapshot["tasks"];
  telemetry?: SessionContextSnapshot["telemetry"];
  googleAccessToken?: string | null;
  msSessionToken?: string | null;
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function extractBearerToken(headerValue?: string): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "online",
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      timestamp: Date.now(),
    });
  });

  app.get("/api/ping", (_req, res) => {
    res.json({ ok: true, serverTime: Date.now() });
  });

  app.get("/api/config/status", (_req, res) => {
    res.json(getServerConfigStatus());
  });

  // Google Workspace Gmail & Calendar/Tasks proxy routes (client passes in-memory OAuth Bearer token)
  app.get("/api/workspace/emails", async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required to read Gmail." });
      return;
    }
    try {
      const unreadOnly = req.query.unreadOnly === "true";
      const maxResults = Number(req.query.maxResults || 8);
      const emails = await fetchGoogleEmails(token, { unreadOnly, maxResults });
      res.json({ emails });
    } catch (err) {
      const message = extractFriendlyError(err);
      res.status(502).json({ error: message });
    }
  });

  app.post("/api/workspace/emails/summary", async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: "Google sign-in required to summarize Gmail." });
      return;
    }
    try {
      const unreadOnly = Boolean(req.body?.unreadOnly);
      const emails = await fetchGoogleEmails(token, {
        unreadOnly,
        maxResults: 6,
      });
      const summary = await summarizeEmailsWithAi(emails);
      res.json({ summary, emails });
    } catch (err) {
      const message = extractFriendlyError(err);
      res.status(502).json({ error: message });
    }
  });

  app.get("/api/workspace/schedule", async (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res
        .status(401)
        .json({ error: "Google sign-in required to check Google Calendar & Tasks." });
      return;
    }
    try {
      const hoursAhead = Number(req.query.hoursAhead || 36);
      const schedule = await fetchGoogleSchedule(token, hoursAhead);
      res.json(schedule);
    } catch (err) {
      const message = extractFriendlyError(err);
      res.status(502).json({ error: message });
    }
  });

  // Microsoft Graph OAuth (3P Popup flow per iframe OAuth guidelines)
  app.get("/api/auth/microsoft/url", (_req, res) => {
    try {
      const result = createMicrosoftAuthUrl();
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: extractFriendlyError(err) });
    }
  });

  const handleMicrosoftCallback = async (
    req: express.Request,
    res: express.Response
  ) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const errorDesc =
      typeof req.query.error_description === "string"
        ? req.query.error_description
        : typeof req.query.error === "string"
          ? req.query.error
          : "";

    if (errorDesc || !code) {
      const safeMsg = escapeHtml(
        errorDesc || "Microsoft authorization was cancelled."
      );
      res.status(400).send(`<!doctype html>
<html><body style="font-family:system-ui;background:#04070d;color:#e6f4f9;padding:24px;">
<p>${safeMsg}</p>
<script>
if (window.opener) {
  window.opener.postMessage({ type: "MICROSOFT_OAUTH_ERROR", error: ${safeJsonForScript(errorDesc || "Authorization cancelled")} }, "*");
  setTimeout(function(){ window.close(); }, 600);
}
</script></body></html>`);
      return;
    }

    try {
      const session = await completeMicrosoftOAuthCallback(code, state);
      res.send(`<!doctype html>
<html><body style="font-family:system-ui;background:#04070d;color:#e6f4f9;padding:24px;">
<p>Microsoft Calendar connected. This window will close automatically.</p>
<script>
if (window.opener) {
  window.opener.postMessage({
    type: "MICROSOFT_OAUTH_SUCCESS",
    sessionToken: ${safeJsonForScript(session.sessionToken)},
    email: ${safeJsonForScript(session.email)},
    displayName: ${safeJsonForScript(session.displayName)}
  }, "*");
  window.close();
} else {
  window.location.href = "/";
}
</script></body></html>`);
    } catch (err) {
      const errMsg = extractFriendlyError(err);
      res.status(500).send(`<!doctype html>
<html><body style="font-family:system-ui;background:#04070d;color:#fda4af;padding:24px;">
<p>${escapeHtml(errMsg)}</p>
<script>
if (window.opener) {
  window.opener.postMessage({ type: "MICROSOFT_OAUTH_ERROR", error: ${safeJsonForScript(errMsg)} }, "*");
}
</script></body></html>`);
    }
  };

  app.get(
    ["/auth/microsoft/callback", "/auth/microsoft/callback/"],
    (req, res) => {
      void handleMicrosoftCallback(req, res);
    }
  );

  app.post("/api/microsoft/logout", (req, res) => {
    const token = extractBearerToken(req.headers.authorization);
    if (token) {
      revokeMicrosoftSession(token);
    }
    res.json({ ok: true });
  });

  app.get("/api/microsoft/schedule", async (req, res) => {
    const msToken = extractBearerToken(req.headers.authorization);
    if (!msToken) {
      res.status(401).json({ error: "Microsoft Calendar is not connected." });
      return;
    }
    try {
      const hoursAhead = Number(req.query.hoursAhead || 36);
      const schedule = await fetchMicrosoftSchedule(msToken, hoursAhead);
      res.json(schedule);
    } catch (err) {
      res.status(502).json({ error: extractFriendlyError(err) });
    }
  });

  app.post("/api/command", async (req, res) => {
    try {
      const {
        text,
        history,
        tasks,
        telemetry,
        visionFrameBase64,
        provider,
        model,
      } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Command text is required." });
        return;
      }

      const googleAccessToken = extractBearerToken(req.headers.authorization);
      const rawMsHeader = req.headers["x-microsoft-session"];
      const msSessionToken =
        typeof rawMsHeader === "string" && rawMsHeader.trim()
          ? rawMsHeader.trim()
          : null;

      const result = await processTextCommand({
        text,
        history,
        tasks,
        telemetry,
        visionFrameBase64,
        provider,
        model,
        googleAccessToken,
        msSessionToken,
      });

      res.json(result);
    } catch (err) {
      const message = extractFriendlyError(err);
      console.error("[JARVIS /api/command error]", err);
      res.status(500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const wakeWss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (request, socket, head) => {
    try {
      const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
      if (url.pathname === "/api/live") {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request);
        });
      } else if (url.pathname === "/api/wake") {
        wakeWss.handleUpgrade(request, socket, head, (ws) => {
          wakeWss.emit("connection", ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs: WebSocket) => {
    const context: SessionContextSnapshot = {
      tasks: [],
      telemetry: undefined,
      googleAccessToken: null,
      msSessionToken: null,
    };

    let liveSession: Awaited<
      ReturnType<ReturnType<typeof getGeminiLiveClient>["live"]["connect"]>
    > | null = null;
    let isClosing = false;
    let readySent = false;
    const pendingPackets: LiveClientPacket[] = [];

    const dispatchPacket = (packet: LiveClientPacket) => {
      if (isClosing) return;

      if (packet.type === "context_sync") {
        if (Array.isArray(packet.tasks)) {
          context.tasks = packet.tasks;
        }
        if (packet.telemetry) {
          context.telemetry = packet.telemetry;
        }
        if (packet.googleAccessToken !== undefined) {
          context.googleAccessToken = packet.googleAccessToken;
        }
        if (packet.msSessionToken !== undefined) {
          context.msSessionToken = packet.msSessionToken;
        }
        return;
      }

      if (!liveSession) {
        if (packet.type === "text" || packet.type === "video") {
          pendingPackets.push(packet);
        }
        return;
      }

      if (packet.type === "audio" && packet.data) {
        liveSession.sendRealtimeInput({
          audio: {
            data: packet.data,
            mimeType: "audio/pcm;rate=16000",
          },
        });
        return;
      }

      if (packet.type === "video" && packet.data) {
        liveSession.sendRealtimeInput({
          video: {
            data: packet.data,
            mimeType: "image/jpeg",
          },
        });
        return;
      }

      if (packet.type === "text" && packet.text?.trim()) {
        liveSession.sendClientContent({
          turns: [{ role: "user", parts: [{ text: packet.text.trim() }] }],
          turnComplete: true,
        });
      }
    };

    clientWs.on("message", (raw) => {
      if (isClosing) return;
      try {
        const packet = JSON.parse(raw.toString()) as LiveClientPacket;
        dispatchPacket(packet);
      } catch (err) {
        console.error("[JARVIS WS message parse error]", err);
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      context.googleAccessToken = null;
      context.msSessionToken = null;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    });

    const notifyReady = () => {
      if (!readySent && !isClosing && liveSession) {
        readySent = true;
        sendWsJson(clientWs, { type: "session_ready" });
        while (pendingPackets.length > 0) {
          const queued = pendingPackets.shift();
          if (queued) dispatchPacket(queued);
        }
      }
    };

    try {
      const ai = getGeminiLiveClient();

      liveSession = await ai.live.connect({
        model: "gemini-3.8-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Charon" },
            },
          },
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
          tools: [{ functionDeclarations: JARVIS_FUNCTION_DECLARATIONS }],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            // Wait until liveSession promise resolves before notifying ready
          },
          onmessage: (message: LiveServerMessage) => {
            if (isClosing) return;

            const serverContent = message.serverContent;
            if (serverContent?.interrupted) {
              sendWsJson(clientWs, { type: "interrupted" });
            }

            if (serverContent?.inputTranscription?.text) {
              sendWsJson(clientWs, {
                type: "input_transcript",
                text: serverContent.inputTranscription.text,
              });
            }

            if (serverContent?.outputTranscription?.text) {
              const cleaned = sanitizeSpokenText(
                serverContent.outputTranscription.text
              );
              if (cleaned) {
                sendWsJson(clientWs, {
                  type: "output_transcript",
                  text: cleaned,
                });
              }
            }

            const parts = serverContent?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                sendWsJson(clientWs, {
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            if (serverContent?.turnComplete) {
              sendWsJson(clientWs, { type: "turn_complete" });
            }

            const functionCalls = message.toolCall?.functionCalls ?? [];
            if (functionCalls.length > 0) {
              void (async () => {
                const functionResponses = [];

                for (const call of functionCalls) {
                  const callId =
                    call.id ||
                    `live-tool-${Date.now()}-${Math.random()
                      .toString(36)
                      .slice(2, 6)}`;
                  const name = call.name ?? "unknown";
                  const args = (call.args as Record<string, unknown>) ?? {};

                  sendWsJson(clientWs, {
                    type: "tool_start",
                    id: callId,
                    toolName: name,
                    invocationLabel: formatToolInvocationLabel(name, args),
                  });

                  try {
                    const outcome = await executeJarvisTool(
                      callId,
                      name,
                      args,
                      context
                    );

                    sendWsJson(clientWs, {
                      type: "tool_result",
                      logEntry: outcome.logEntry,
                      taskMutation: outcome.taskMutation,
                      draftPayload: outcome.draftPayload,
                      telemetryRequested: outcome.telemetryRequested,
                      modeAction: outcome.modeAction,
                    });

                    functionResponses.push({
                      id: call.id,
                      name,
                      response: outcome.toolResponsePayload,
                    });
                  } catch (toolErr) {
                    const errMsg =
                      toolErr instanceof Error
                        ? toolErr.message
                        : "Tool execution failed.";
                    sendWsJson(clientWs, {
                      type: "tool_result",
                      logEntry: {
                        id: callId,
                        timestamp: new Date().toLocaleTimeString("en-US", {
                          hour12: false,
                        }),
                        toolName: name,
                        invocationLabel: formatToolInvocationLabel(name, args),
                        status: "error",
                        summary: errMsg,
                      },
                    });
                    functionResponses.push({
                      id: call.id,
                      name,
                      response: { error: errMsg },
                    });
                  }
                }

                if (liveSession && !isClosing && functionResponses.length > 0) {
                  liveSession.sendToolResponse({ functionResponses });
                }
              })();
            }
          },
          onerror: (event: unknown) => {
            if (isClosing) return;
            const msg =
              event instanceof Error
                ? event.message
                : typeof event === "object" &&
                    event !== null &&
                    "message" in event
                  ? String((event as { message: unknown }).message)
                  : "Gemini Live connection encountered an error.";
            console.error("[JARVIS Live onerror]", event);
            sendWsJson(clientWs, { type: "error", message: msg });
          },
          onclose: (event: unknown) => {
            if (!isClosing) {
              const reason =
                typeof event === "object" &&
                event !== null &&
                "reason" in event &&
                (event as { reason?: string }).reason
                  ? String((event as { reason?: string }).reason)
                  : "Live audio session closed.";
              sendWsJson(clientWs, { type: "session_closed", reason });
            }
          },
        },
      });
      notifyReady();
    } catch (err) {
      isClosing = true;
      const message =
        err instanceof Error
          ? err.message
          : "Unable to connect to Gemini Live API.";
      console.error("[JARVIS Live connect error]", err);
      sendWsJson(clientWs, { type: "error", message });
      clientWs.close();
      return;
    }
  });

  wakeWss.on("connection", async (clientWs: WebSocket) => {
    let transcribeSession: Awaited<
      ReturnType<ReturnType<typeof getGeminiLiveClient>["live"]["connect"]>
    > | null = null;
    let isClosing = false;

    clientWs.on("message", (raw) => {
      if (isClosing || !transcribeSession) return;
      try {
        const packet = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
        };
        if (packet.type === "audio" && packet.data) {
          transcribeSession.sendRealtimeInput({
            audio: {
              data: packet.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        }
      } catch {
        // Ignore malformed packets
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      try {
        transcribeSession?.close();
      } catch {
        // Ignore
      }
      transcribeSession = null;
    });

    try {
      const ai = getGeminiLiveClient();
      transcribeSession = await ai.live.connect({
        model: "gemini-3.5-transcribe-live",
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: [],
          },
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isClosing) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              sendWsJson(clientWs, {
                type: "interim_transcript",
                text: content.interimInputTranscription.text,
              });
            }
            if (content?.inputTranscription?.text) {
              sendWsJson(clientWs, {
                type: "transcript",
                text: content.inputTranscription.text,
              });
            }
          },
          onerror: (event: unknown) => {
            if (isClosing) return;
            const msg =
              event instanceof Error
                ? event.message
                : typeof event === "object" &&
                    event !== null &&
                    "message" in event
                  ? String((event as { message: unknown }).message)
                  : "Wake-word transcription error.";
            console.error("[JARVIS Wake onerror]", event);
            sendWsJson(clientWs, { type: "error", message: msg });
          },
          onclose: () => {
            if (!isClosing) {
              sendWsJson(clientWs, { type: "session_closed" });
            }
          },
        },
      });
      if (!isClosing) {
        sendWsJson(clientWs, { type: "wake_ready" });
      }
    } catch (err) {
      isClosing = true;
      const message = extractFriendlyError(err);
      console.error("[JARVIS Wake connect error]", err);
      sendWsJson(clientWs, { type: "error", message });
      clientWs.close();
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`J.A.R.V.I.S. server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start J.A.R.V.I.S. server:", err);
  process.exit(1);
});
