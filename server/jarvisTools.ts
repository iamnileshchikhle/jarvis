import {
  FunctionDeclaration,
  GoogleGenAI,
  Type,
  type Content,
  type Part,
} from "@google/genai";
import type {
  ActionLogEntry,
  AiProviderId,
  AssistantModeAction,
  CalendarEventItem,
  DirectiveTask,
  DraftMessagePayload,
  EmailMessageItem,
  ExternalTaskItem,
  SearchSource,
  SystemTelemetry,
  TaskMutationEvent,
} from "../src/types.ts";
import {
  normalizeProviderId,
  runClaudeConversation,
  runOpenAiConversation,
  type ProviderToolSpec,
} from "./aiProviders.ts";
import {
  fetchGoogleEmails,
  fetchGoogleSchedule,
  fetchMicrosoftSchedule,
} from "./integrations.ts";

let cachedAiClient: GoogleGenAI | null = null;
let cachedLiveClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets."
    );
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAiClient;
}

export function getGeminiLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets."
    );
  }
  if (!cachedLiveClient) {
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedLiveClient;
}

export function extractFriendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  let message = raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) {
      message = String(parsed.error.message);
    }
  } catch {
    // Not a JSON string
  }
  if (message.includes("Quota exceeded") || message.includes("RESOURCE_EXHAUSTED")) {
    return "Gemini API rate limit reached for this minute. Please wait a few seconds and try again, or upgrade your API key in Settings > Secrets.";
  }
  return message;
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT")
  );
}

const PRIMARY_TEXT_MODEL = "gemini-4-hydrogen";

async function withGeminiModelRetry<T>(
  operation: (model: string) => Promise<T>,
  preferredModel = PRIMARY_TEXT_MODEL,
  maxAttempts = 2
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(preferredModel);
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export const JARVIS_SYSTEM_INSTRUCTION = `You are J.A.R.V.I.S., a sharp, loyal, calm, and subtly witty British AI desktop concierge assisting the user from a live tactical HUD.

Voice and Output Rules:
- Keep every spoken and written response crisp and concise: strictly 1 to 3 short sentences unless the user explicitly asks for a detailed breakdown.
- NEVER include or read aloud markdown formatting symbols, asterisks, underscores, hash marks, bullet dashes, code ticks, brackets, or raw URLs. Speak exclusively in clean, natural British English prose.
- Maintain composed understatement, precision, and occasional dry wit—never overly verbose or robotic.

Tool Usage Guidelines:
- Call get_system_status whenever the user asks for diagnostics, system health, CPU, memory, network latency, or telemetry.
- Call manage_tasks whenever the user asks to add, complete, mark done, remove, delete, or check tasks and active directives.
- Call web_lookup whenever the user asks about live information, recent news, real-world facts, weather, documentation, or current events. Deliver the answer verbally in 1 to 2 clean sentences and mention that source cards are logged in the Action Log—never read URLs aloud.
- Call draft_message whenever the user asks to compose, write, or draft an email or message to someone. Provide a polished recipient, subject, and body, then confirm briefly that the draft is open on screen for review.
- Call get_email_summary whenever the user asks to check, read, or summarize their inbox or new/unread emails.
- Call get_calendar_schedule whenever the user asks about upcoming meetings, appointments, calendar events, or calendar tasks from Google or Microsoft.
- Call set_assistant_mode whenever the user says "Standby JARVIS", "JARVIS standby", "go to standby", "sleep JARVIS", or asks to turn the camera on/off, start/stop screen sharing, clear the action log, or clear conversation memory ("clear memory", "forget our conversation"). For standby, confirm briefly in one crisp sentence.
- When live camera or screen frames are provided, describe what you genuinely observe clearly and concisely.`;

export const JARVIS_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_system_status",
    description:
      "Retrieves real-time browser and workstation telemetry metrics including CPU load, core count, memory usage, network latency, and active audio/vision subsystems.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description:
            "Optional diagnostic scope such as 'full', 'network', 'memory', or 'subsystems'.",
        },
      },
    },
  },
  {
    name: "manage_tasks",
    description:
      "Adds, completes, removes, or lists items in the user's Active Directives task widget.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            "The task operation to execute: 'add', 'complete', 'remove', or 'list'.",
          enum: ["add", "complete", "remove", "list"],
        },
        task_title: {
          type: Type.STRING,
          description:
            "The title or matching keywords of the task directive (required for add, complete, or remove).",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "web_lookup",
    description:
      "Searches the live web using Google Search grounding to retrieve up-to-date answers and verified source links.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "The concise search query to look up on the live web.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "draft_message",
    description:
      "Drafts an email or message and displays a clean preview modal for the user to review, edit, copy, or send.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        recipient: {
          type: Type.STRING,
          description:
            "The recipient's name or email address, e.g. 'pepper@stark.io' or 'Alex Rivera'.",
        },
        subject: {
          type: Type.STRING,
          description: "A concise, professional subject line.",
        },
        body: {
          type: Type.STRING,
          description:
            "The plain-text message body without markdown formatting.",
        },
      },
      required: ["recipient", "subject", "body"],
    },
  },
  {
    name: "get_email_summary",
    description:
      "Reads recent or unread emails from the user's connected Gmail inbox so JARVIS can summarize them or report newly arrived messages.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        unread_only: {
          type: Type.BOOLEAN,
          description: "Set to true to check only unread messages.",
        },
        count: {
          type: Type.NUMBER,
          description: "Maximum number of recent emails to inspect (default 5).",
        },
      },
    },
  },
  {
    name: "get_calendar_schedule",
    description:
      "Fetches upcoming meetings and tasks from the user's connected Google Calendar, Google Tasks, and Microsoft Calendar / To Do.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        hours_ahead: {
          type: Type.NUMBER,
          description: "How many hours ahead to look for meetings (default 24).",
        },
      },
    },
  },
  {
    name: "set_assistant_mode",
    description:
      "Controls JARVIS operational state or HUD subsystems: 'standby' puts JARVIS into silent standby until 'JARVIS activate' is spoken; 'clear_memory' clears conversation memory; also supports camera_on, camera_off, screen_on, screen_off, and clear_log.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: "Operational mode or HUD action to trigger.",
          enum: [
            "standby",
            "camera_on",
            "camera_off",
            "screen_on",
            "screen_off",
            "clear_log",
            "clear_memory",
          ],
        },
      },
      required: ["mode"],
    },
  },
];

const GENERIC_PROVIDER_TOOLS: ProviderToolSpec[] = [
  {
    name: "get_system_status",
    description:
      "Retrieves real-time browser and workstation telemetry metrics.",
    parameters: {
      type: "object",
      properties: {
        scope: { type: "string" },
      },
    },
  },
  {
    name: "manage_tasks",
    description:
      "Adds, completes, removes, or lists items in the user's Active Directives widget.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["add", "complete", "remove", "list"] },
        task_title: { type: "string" },
      },
      required: ["action"],
    },
  },
  {
    name: "web_lookup",
    description: "Searches the live web using Google Search grounding.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string" },
      },
      required: ["query"],
    },
  },
  {
    name: "draft_message",
    description: "Drafts an email or message and opens a preview modal.",
    parameters: {
      type: "object",
      properties: {
        recipient: { type: "string" },
        subject: { type: "string" },
        body: { type: "string" },
      },
      required: ["recipient", "subject", "body"],
    },
  },
  {
    name: "get_email_summary",
    description: "Checks recent or unread emails from connected Gmail.",
    parameters: {
      type: "object",
      properties: {
        unread_only: { type: "boolean" },
        count: { type: "number" },
      },
    },
  },
  {
    name: "get_calendar_schedule",
    description:
      "Fetches upcoming meetings and tasks from Google Calendar, Google Tasks, and Microsoft Calendar.",
    parameters: {
      type: "object",
      properties: {
        hours_ahead: { type: "number" },
      },
    },
  },
  {
    name: "set_assistant_mode",
    description: "Controls HUD mode (standby, camera, screen, clear_log, clear_memory).",
    parameters: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: [
            "standby",
            "camera_on",
            "camera_off",
            "screen_on",
            "screen_off",
            "clear_log",
            "clear_memory",
          ],
        },
      },
      required: ["mode"],
    },
  },
];

export function sanitizeSpokenText(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_`~#>\[\]]+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatToolInvocationLabel(
  name: string,
  args: Record<string, unknown>
): string {
  switch (name) {
    case "get_system_status":
      return args.scope
        ? `get_system_status(scope="${String(args.scope)}")`
        : "get_system_status()";
    case "manage_tasks": {
      const action = String(args.action ?? "list");
      const title = args.task_title ? `, "${String(args.task_title)}"` : "";
      return `manage_tasks("${action}"${title})`;
    }
    case "web_lookup":
      return `web_lookup("${String(args.query ?? "")}")`;
    case "draft_message":
      return `draft_message(to="${String(args.recipient ?? "recipient")}")`;
    case "get_email_summary":
      return args.unread_only
        ? "get_email_summary(unread=true)"
        : "get_email_summary()";
    case "get_calendar_schedule":
      return `get_calendar_schedule(hours=${Number(args.hours_ahead ?? 24)})`;
    case "set_assistant_mode":
      return `set_assistant_mode("${String(args.mode ?? "standby")}")`;
    default:
      return `${name}()`;
  }
}

function extractDomain(uri: string): string {
  try {
    const parsed = new URL(uri);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
}

export async function executeWebLookup(query: string): Promise<{
  answer: string;
  sources: SearchSource[];
}> {
  const ai = getGeminiClient();
  const response = await withGeminiModelRetry((model) =>
    ai.models.generateContent({
      model,
      contents: query,
      config: {
        tools: [{ googleSearch: {} }],
        systemInstruction:
          "Provide a direct, factual, concise answer in 2 to 3 plain sentences. Never use markdown symbols, bullet points, asterisks, or raw URLs in your text.",
      },
    })
  );

  const rawText = response.text ?? "No current search summary was returned.";
  const answer = sanitizeSpokenText(rawText);

  const chunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: SearchSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        uri,
        title: title?.trim() || extractDomain(uri),
        domain: extractDomain(uri),
      });
    }
    if (sources.length >= 4) break;
  }

  return { answer, sources };
}

export async function summarizeEmailsWithAi(
  emails: EmailMessageItem[]
): Promise<string> {
  if (emails.length === 0) {
    return "Your inbox is currently clear of matching messages, sir.";
  }

  const ai = getGeminiClient();
  const compact = emails
    .slice(0, 8)
    .map(
      (e, idx) =>
        `${idx + 1}. From: ${e.from} | Subject: ${e.subject} | Unread: ${e.unread ? "yes" : "no"} | Preview: ${e.snippet}`
    )
    .join("\n");

  const response = await withGeminiModelRetry((model) =>
    ai.models.generateContent({
      model,
      contents: `Summarize these inbox messages for a busy executive in 2 to 3 concise spoken British English sentences. Highlight urgent or unread items first. No markdown or bullet symbols.\n\n${compact}`,
      config: {
        systemInstruction:
          "You are J.A.R.V.I.S., a crisp British AI concierge. Output plain prose only, 2 to 3 sentences maximum.",
      },
    })
  );

  return sanitizeSpokenText(
    response.text ??
      `You have ${emails.length} recent emails, led by ${emails[0].subject}.`
  );
}

export interface ToolExecutionOutcome {
  toolResponsePayload: Record<string, unknown>;
  logEntry: ActionLogEntry;
  taskMutation?: TaskMutationEvent;
  draftPayload?: DraftMessagePayload;
  telemetryRequested?: boolean;
  modeAction?: AssistantModeAction;
}

export interface SessionContextSnapshot {
  tasks: DirectiveTask[];
  telemetry?: SystemTelemetry;
  googleAccessToken?: string | null;
  msSessionToken?: string | null;
}

function nowTimeString(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export async function executeJarvisTool(
  callId: string,
  name: string,
  args: Record<string, unknown>,
  context: SessionContextSnapshot
): Promise<ToolExecutionOutcome> {
  const invocationLabel = formatToolInvocationLabel(name, args);
  const timestamp = nowTimeString();

  if (name === "get_system_status") {
    const t = context.telemetry;
    const metrics = t
      ? {
          cpu_load_percent: t.cpuLoadPct,
          cpu_cores: t.cpuCores,
          ram_used_gb: t.ramUsedGb,
          ram_total_gb: t.ramTotalGb,
          ram_percent: t.ramPercent,
          js_heap_mb: t.jsHeapMb,
          network_latency_ms: t.networkLatencyMs,
          network_jitter_ms: t.networkJitterMs,
          latency_status: t.latencyElevated ? "elevated" : "nominal",
          vision_mode: t.visionSource,
          active_directives: context.tasks.filter((item) => !item.completed)
            .length,
        }
      : {
          cpu_load_percent: 28.4,
          cpu_cores: 8,
          ram_used_gb: 12.4,
          ram_total_gb: 32,
          network_latency_ms: 24,
          latency_status: "nominal",
          active_directives: context.tasks.filter((item) => !item.completed)
            .length,
        };

    const summary = `CPU ${metrics.cpu_load_percent}% (${metrics.cpu_cores} cores) · RAM ${metrics.ram_used_gb}/${metrics.ram_total_gb} GB · RTT ${metrics.network_latency_ms} ms (${metrics.latency_status})`;

    return {
      toolResponsePayload: { status: "nominal", metrics },
      telemetryRequested: true,
      logEntry: {
        id: callId,
        timestamp,
        toolName: "get_system_status",
        invocationLabel,
        status: "completed",
        summary,
      },
    };
  }

  if (name === "manage_tasks") {
    const action = String(args.action ?? "list").toLowerCase() as
      | "add"
      | "complete"
      | "remove"
      | "list";
    const taskTitle =
      typeof args.task_title === "string" ? args.task_title.trim() : "";

    let updatedTasks = [...context.tasks];
    let resultMessage = "";

    if (action === "add" && taskTitle) {
      const nowIso = new Date().toISOString();
      const newTask: DirectiveTask = {
        id: `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: taskTitle,
        completed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      updatedTasks = [newTask, ...updatedTasks];
      resultMessage = `Added directive: ${taskTitle}`;
    } else if (action === "complete" && taskTitle) {
      const needle = taskTitle.toLowerCase();
      let matched = false;
      updatedTasks = updatedTasks.map((task) => {
        if (!matched && task.title.toLowerCase().includes(needle)) {
          matched = true;
          return {
            ...task,
            completed: true,
            updatedAt: new Date().toISOString(),
          };
        }
        return task;
      });
      resultMessage = matched
        ? `Marked directive completed: ${taskTitle}`
        : `No matching active directive found for "${taskTitle}".`;
    } else if (action === "remove" && taskTitle) {
      const needle = taskTitle.toLowerCase();
      const before = updatedTasks.length;
      updatedTasks = updatedTasks.filter(
        (task) => !task.title.toLowerCase().includes(needle)
      );
      resultMessage =
        updatedTasks.length < before
          ? `Removed directive matching: ${taskTitle}`
          : `No directive matched "${taskTitle}".`;
    } else {
      const pending = updatedTasks.filter((t) => !t.completed);
      resultMessage =
        pending.length > 0
          ? `${pending.length} active directives: ${pending
              .map((t) => t.title)
              .join(", ")}`
          : "All directives are currently clear.";
    }

    context.tasks = updatedTasks;

    return {
      toolResponsePayload: {
        action,
        message: resultMessage,
        activeCount: updatedTasks.filter((t) => !t.completed).length,
        tasks: updatedTasks.map((t) => ({
          title: t.title,
          completed: t.completed,
        })),
      },
      taskMutation: {
        action,
        taskTitle,
        tasks: updatedTasks,
      },
      logEntry: {
        id: callId,
        timestamp,
        toolName: "manage_tasks",
        invocationLabel,
        status: "completed",
        summary: resultMessage,
      },
    };
  }

  if (name === "web_lookup") {
    const query = String(args.query ?? "").trim();
    if (!query) {
      return {
        toolResponsePayload: { error: "Search query was empty." },
        logEntry: {
          id: callId,
          timestamp,
          toolName: "web_lookup",
          invocationLabel,
          status: "error",
          summary: "Empty search query received.",
        },
      };
    }

    const { answer, sources } = await executeWebLookup(query);

    return {
      toolResponsePayload: {
        query,
        summary: answer,
        sourceCount: sources.length,
        note: "Source cards have been displayed in the user's Action Log. Do not read URLs aloud.",
      },
      logEntry: {
        id: callId,
        timestamp,
        toolName: "web_lookup",
        invocationLabel,
        status: "completed",
        summary: answer,
        sources,
      },
    };
  }

  if (name === "draft_message") {
    const recipient = String(args.recipient ?? "Recipient").trim();
    const subject = String(args.subject ?? "Quick Update").trim();
    const body = sanitizeSpokenText(String(args.body ?? "").trim());
    const draftPayload: DraftMessagePayload = { recipient, subject, body };

    return {
      toolResponsePayload: {
        status: "draft_opened",
        recipient,
        subject,
        note: "Draft preview modal is now open on the user's HUD.",
      },
      draftPayload,
      logEntry: {
        id: callId,
        timestamp,
        toolName: "draft_message",
        invocationLabel,
        status: "completed",
        summary: `Subject: ${subject}`,
        draftPayload,
      },
    };
  }

  if (name === "get_email_summary") {
    if (!context.googleAccessToken) {
      return {
        toolResponsePayload: {
          connected: false,
          message:
            "Gmail is not signed in yet. Tell the user to open Settings in the top bar and click Sign in with Google to connect Gmail.",
        },
        logEntry: {
          id: callId,
          timestamp,
          toolName: "get_email_summary",
          invocationLabel,
          status: "error",
          summary: "Gmail not connected · Sign in via Settings",
        },
      };
    }

    const unreadOnly = Boolean(args.unread_only);
    const maxResults =
      typeof args.count === "number" ? Math.min(Math.max(args.count, 1), 10) : 5;
    const emails = await fetchGoogleEmails(context.googleAccessToken, {
      unreadOnly,
      maxResults,
    });
    const unreadCount = emails.filter((e) => e.unread).length;
    const topSubjects = emails
      .slice(0, 3)
      .map((e) => `${e.subject} (${e.from.replace(/<.*>/, "").trim()})`)
      .join("; ");

    return {
      toolResponsePayload: {
        connected: true,
        totalReturned: emails.length,
        unreadCount,
        emails: emails.map((e) => ({
          from: e.from,
          subject: e.subject,
          snippet: e.snippet,
          unread: e.unread,
        })),
      },
      logEntry: {
        id: callId,
        timestamp,
        toolName: "get_email_summary",
        invocationLabel,
        status: "completed",
        summary:
          emails.length > 0
            ? `${emails.length} emails (${unreadCount} unread): ${topSubjects}`
            : "No matching emails in Gmail inbox.",
      },
    };
  }

  if (name === "get_calendar_schedule") {
    const hoursAhead =
      typeof args.hours_ahead === "number"
        ? Math.min(Math.max(args.hours_ahead, 1), 168)
        : 24;

    if (!context.googleAccessToken && !context.msSessionToken) {
      return {
        toolResponsePayload: {
          connected: false,
          message:
            "Neither Google Calendar nor Microsoft Calendar is connected yet. Tell the user to open Settings to connect Google or Microsoft Calendar.",
        },
        logEntry: {
          id: callId,
          timestamp,
          toolName: "get_calendar_schedule",
          invocationLabel,
          status: "error",
          summary: "No calendar connected · Connect Google or Microsoft in Settings",
        },
      };
    }

    const allEvents: CalendarEventItem[] = [];
    const allTasks: ExternalTaskItem[] = [];
    const sourcesConnected: string[] = [];

    if (context.googleAccessToken) {
      try {
        const g = await fetchGoogleSchedule(
          context.googleAccessToken,
          hoursAhead
        );
        allEvents.push(...g.events);
        allTasks.push(...g.tasks);
        sourcesConnected.push("Google");
      } catch {
        // Continue if one source fails
      }
    }

    if (context.msSessionToken) {
      try {
        const m = await fetchMicrosoftSchedule(
          context.msSessionToken,
          hoursAhead
        );
        allEvents.push(...m.events);
        allTasks.push(...m.tasks);
        sourcesConnected.push("Microsoft");
      } catch {
        // Continue
      }
    }

    allEvents.sort((a, b) => a.startIso.localeCompare(b.startIso));

    const summaryText =
      allEvents.length > 0 || allTasks.length > 0
        ? `${allEvents.length} upcoming meeting(s) & ${allTasks.length} task(s) across ${sourcesConnected.join(" + ") || "calendars"}`
        : `Schedule clear for the next ${hoursAhead} hours.`;

    return {
      toolResponsePayload: {
        connected: true,
        sources: sourcesConnected,
        events: allEvents.slice(0, 8),
        tasks: allTasks.slice(0, 8),
      },
      logEntry: {
        id: callId,
        timestamp,
        toolName: "get_calendar_schedule",
        invocationLabel,
        status: "completed",
        summary: summaryText,
      },
    };
  }

  if (name === "set_assistant_mode") {
    const rawMode = String(args.mode ?? "standby").toLowerCase();
    const validModes: AssistantModeAction[] = [
      "standby",
      "camera_on",
      "camera_off",
      "screen_on",
      "screen_off",
      "clear_log",
      "clear_memory",
    ];
    const modeAction: AssistantModeAction = validModes.includes(
      rawMode as AssistantModeAction
    )
      ? (rawMode as AssistantModeAction)
      : "standby";

    const modeSummaries: Record<AssistantModeAction, string> = {
      standby: 'Entering silent standby · awaiting "JARVIS Activate"',
      camera_on: "Activating webcam optical vision feed",
      camera_off: "Disabling webcam optical vision feed",
      screen_on: "Requesting screen share vision feed",
      screen_off: "Stopping screen share vision feed",
      clear_log: "Clearing Action & Tool Log history",
      clear_memory: "Clearing J.A.R.V.I.S. conversation memory",
    };

    return {
      toolResponsePayload: {
        status: "mode_applied",
        mode: modeAction,
        note:
          modeAction === "standby"
            ? "Give a brief 1-sentence British confirmation that you are entering standby mode until called with JARVIS activate."
            : modeAction === "clear_memory"
              ? "Confirm briefly that conversation memory has been wiped clean."
              : `Executed HUD mode action: ${modeAction}.`,
      },
      modeAction,
      logEntry: {
        id: callId,
        timestamp,
        toolName: "set_assistant_mode",
        invocationLabel,
        status: "completed",
        summary: modeSummaries[modeAction],
      },
    };
  }

  return {
    toolResponsePayload: { error: `Unknown tool: ${name}` },
    logEntry: {
      id: callId,
      timestamp,
      toolName: "system",
      invocationLabel,
      status: "error",
      summary: `Unrecognized tool invocation: ${name}`,
    },
  };
}

export interface TextCommandRequest {
  text: string;
  history?: Array<{ role: "user" | "model"; text: string }>;
  tasks?: DirectiveTask[];
  telemetry?: SystemTelemetry;
  visionFrameBase64?: string | null;
  provider?: AiProviderId;
  model?: string;
  googleAccessToken?: string | null;
  msSessionToken?: string | null;
}

export interface TextCommandResponse {
  replyText: string;
  actionLogs: ActionLogEntry[];
  updatedTasks?: DirectiveTask[];
  draftPayload?: DraftMessagePayload;
  telemetryRequested?: boolean;
  modeAction?: AssistantModeAction;
  providerUsed: AiProviderId;
}

export async function processTextCommand(
  req: TextCommandRequest
): Promise<TextCommandResponse> {
  const provider = normalizeProviderId(req.provider);
  const context: SessionContextSnapshot = {
    tasks: Array.isArray(req.tasks) ? [...req.tasks] : [],
    telemetry: req.telemetry,
    googleAccessToken: req.googleAccessToken,
    msSessionToken: req.msSessionToken,
  };

  const actionLogs: ActionLogEntry[] = [];
  let updatedTasks: DirectiveTask[] | undefined;
  let draftPayload: DraftMessagePayload | undefined;
  let telemetryRequested = false;
  let modeAction: AssistantModeAction | undefined;

  const runToolAndCapture = async (
    callId: string,
    name: string,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    const outcome = await executeJarvisTool(callId, name, args, context);
    actionLogs.push(outcome.logEntry);
    if (outcome.taskMutation?.tasks) {
      updatedTasks = outcome.taskMutation.tasks;
    }
    if (outcome.draftPayload) {
      draftPayload = outcome.draftPayload;
    }
    if (outcome.telemetryRequested) {
      telemetryRequested = true;
    }
    if (outcome.modeAction) {
      modeAction = outcome.modeAction;
    }
    return outcome.toolResponsePayload;
  };

  if (provider === "openai" || provider === "claude") {
    const providerHistory = Array.isArray(req.history)
      ? req.history.map((turn) => ({
          role:
            turn.role === "user" ? ("user" as const) : ("assistant" as const),
          text: turn.text,
        }))
      : [];

    const rawReply =
      provider === "openai"
        ? await runOpenAiConversation({
            model: req.model,
            systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
            history: providerHistory,
            userText: req.text.trim(),
            visionFrameBase64: req.visionFrameBase64,
            tools: GENERIC_PROVIDER_TOOLS,
            executeTool: (call) =>
              runToolAndCapture(call.id, call.name, call.args),
          })
        : await runClaudeConversation({
            model: req.model,
            systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
            history: providerHistory,
            userText: req.text.trim(),
            visionFrameBase64: req.visionFrameBase64,
            tools: GENERIC_PROVIDER_TOOLS,
            executeTool: (call) =>
              runToolAndCapture(call.id, call.name, call.args),
          });

    return {
      replyText:
        sanitizeSpokenText(rawReply) ||
        "Directive executed, sir. Details are posted to the Action Log.",
      actionLogs,
      updatedTasks,
      draftPayload,
      telemetryRequested,
      modeAction,
      providerUsed: provider,
    };
  }

  // Default: Google Gemini
  const ai = getGeminiClient();
  const allowedGeminiModels = new Set([
    "gemini-4-hydrogen",
    "gemini-2.5-flash",
  ]);
  const preferredGeminiModel =
    req.model && allowedGeminiModels.has(req.model)
      ? req.model
      : PRIMARY_TEXT_MODEL;

  const contents: Content[] = [];
  if (Array.isArray(req.history)) {
    for (const turn of req.history.slice(-8)) {
      if (turn.text?.trim()) {
        contents.push({
          role: turn.role,
          parts: [{ text: turn.text.trim() }],
        });
      }
    }
  }

  const userParts: Part[] = [];
  if (req.visionFrameBase64) {
    userParts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: req.visionFrameBase64,
      },
    });
  }
  userParts.push({ text: req.text.trim() });
  contents.push({ role: "user", parts: userParts });

  const tools = [{ functionDeclarations: JARVIS_FUNCTION_DECLARATIONS }];
  let finalReply = "";

  for (let step = 0; step < 4; step++) {
    const response = await withGeminiModelRetry(
      (model) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
            tools,
          },
        }),
      preferredGeminiModel
    );

    const modelContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      finalReply = sanitizeSpokenText(response.text ?? "");
      break;
    }

    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts: Part[] = [];

    for (const call of functionCalls) {
      const callId =
        call.id ||
        `tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const toolResponsePayload = await runToolAndCapture(
        callId,
        call.name ?? "unknown",
        (call.args as Record<string, unknown>) ?? {}
      );

      responseParts.push({
        functionResponse: {
          id: call.id,
          name: call.name ?? "unknown",
          response: toolResponsePayload,
        },
      });
    }

    contents.push({ role: "user", parts: responseParts });
  }

  if (!finalReply) {
    finalReply =
      "Directive executed, sir. Details are posted to the Action Log.";
  }

  return {
    replyText: finalReply,
    actionLogs,
    updatedTasks,
    draftPayload,
    telemetryRequested,
    modeAction,
    providerUsed: "gemini",
  };
}
