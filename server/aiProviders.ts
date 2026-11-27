import type {
  AiProviderId,
  ProviderStatusInfo,
  ServerConfigStatus,
} from "../src/types.ts";
import { getAppBaseUrl, isMicrosoftOAuthConfigured } from "./integrations.ts";

export interface ProviderMessage {
  role: "user" | "assistant";
  text: string;
}

export interface ProviderToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ProviderToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export function getServerConfigStatus(): ServerConfigStatus {
  const providers: ProviderStatusInfo[] = [
    {
      id: "gemini",
      label: "Google Gemini",
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      defaultModel: "gemini-4-hydrogen",
      models: ["gemini-4-hydrogen", "gemini-2.5-flash"],
      envVar: "GEMINI_API_KEY",
      supportsLiveVoice: true,
    },
    {
      id: "openai",
      label: "OpenAI (ChatGPT)",
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      defaultModel: "gpt-4o-mini",
      models: ["gpt-4o-mini", "gpt-4o", "o3-mini"],
      envVar: "OPENAI_API_KEY",
      supportsLiveVoice: false,
    },
    {
      id: "claude",
      label: "Anthropic Claude",
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      defaultModel: "claude-sonnet-4-20250514",
      models: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
      envVar: "ANTHROPIC_API_KEY",
      supportsLiveVoice: false,
    },
  ];

  return {
    providers,
    microsoftConfigured: isMicrosoftOAuthConfigured(),
    appUrl: getAppBaseUrl(),
  };
}

export function normalizeProviderId(raw?: unknown): AiProviderId {
  if (raw === "openai" || raw === "claude" || raw === "gemini") {
    return raw;
  }
  return "gemini";
}

export async function runOpenAiConversation(params: {
  model?: string;
  systemInstruction: string;
  history: ProviderMessage[];
  userText: string;
  visionFrameBase64?: string | null;
  tools: ProviderToolSpec[];
  executeTool: (
    call: ProviderToolCall
  ) => Promise<Record<string, unknown>>;
}): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Add OPENAI_API_KEY in AI Studio Settings > Secrets, or switch back to Google Gemini."
    );
  }

  const allowedModels = new Set(["gpt-4o-mini", "gpt-4o", "o3-mini"]);
  const model =
    params.model && allowedModels.has(params.model)
      ? params.model
      : "gpt-4o-mini";

  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: params.systemInstruction },
  ];

  for (const turn of params.history.slice(-8)) {
    if (turn.text.trim()) {
      messages.push({ role: turn.role, content: turn.text.trim() });
    }
  }

  if (params.visionFrameBase64) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: params.userText },
        {
          type: "image_url",
          image_url: {
            url: `data:image/jpeg;base64,${params.visionFrameBase64}`,
          },
        },
      ],
    });
  } else {
    messages.push({ role: "user", content: params.userText });
  }

  const openAiTools = params.tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  for (let step = 0; step < 4; step++) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        tools: openAiTools,
      }),
    });

    const json = (await res.json()) as {
      error?: { message?: string };
      choices?: Array<{
        message?: {
          role?: string;
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };

    if (!res.ok) {
      throw new Error(
        json.error?.message || `OpenAI API returned status ${res.status}.`
      );
    }

    const msg = json.choices?.[0]?.message;
    const toolCalls = msg?.tool_calls ?? [];

    if (toolCalls.length === 0) {
      return (msg?.content ?? "").trim();
    }

    messages.push({
      role: "assistant",
      content: msg?.content ?? null,
      tool_calls: toolCalls,
    });

    for (const call of toolCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(call.function.arguments || "{}") as Record<
          string,
          unknown
        >;
      } catch {
        parsedArgs = {};
      }
      const result = await params.executeTool({
        id: call.id,
        name: call.function.name,
        args: parsedArgs,
      });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }

  return "Directive executed, sir. Details are logged on your HUD.";
}

export async function runClaudeConversation(params: {
  model?: string;
  systemInstruction: string;
  history: ProviderMessage[];
  userText: string;
  visionFrameBase64?: string | null;
  tools: ProviderToolSpec[];
  executeTool: (
    call: ProviderToolCall
  ) => Promise<Record<string, unknown>>;
}): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not configured. Add ANTHROPIC_API_KEY in AI Studio Settings > Secrets, or switch back to Google Gemini."
    );
  }

  const allowedModels = new Set([
    "claude-sonnet-4-20250514",
    "claude-3-5-haiku-latest",
  ]);
  const model =
    params.model && allowedModels.has(params.model)
      ? params.model
      : "claude-sonnet-4-20250514";

  const messages: Array<Record<string, unknown>> = [];
  for (const turn of params.history.slice(-8)) {
    if (turn.text.trim()) {
      messages.push({ role: turn.role, content: turn.text.trim() });
    }
  }

  if (params.visionFrameBase64) {
    messages.push({
      role: "user",
      content: [
        {
          type: "image",
          source: {
            type: "base64",
            media_type: "image/jpeg",
            data: params.visionFrameBase64,
          },
        },
        { type: "text", text: params.userText },
      ],
    });
  } else {
    messages.push({ role: "user", content: params.userText });
  }

  const claudeTools = params.tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));

  for (let step = 0; step < 4; step++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 512,
        system: params.systemInstruction,
        messages,
        tools: claudeTools,
      }),
    });

    const json = (await res.json()) as {
      error?: { message?: string };
      content?: Array<
        | { type: "text"; text: string }
        | {
            type: "tool_use";
            id: string;
            name: string;
            input: Record<string, unknown>;
          }
      >;
    };

    if (!res.ok) {
      throw new Error(
        json.error?.message || `Anthropic API returned status ${res.status}.`
      );
    }

    const blocks = json.content ?? [];
    const toolUses = blocks.filter(
      (
        b
      ): b is {
        type: "tool_use";
        id: string;
        name: string;
        input: Record<string, unknown>;
      } => b.type === "tool_use"
    );

    if (toolUses.length === 0) {
      const textReply = blocks
        .filter((b): b is { type: "text"; text: string } => b.type === "text")
        .map((b) => b.text)
        .join(" ")
        .trim();
      return textReply;
    }

    messages.push({ role: "assistant", content: blocks });

    const toolResults: Array<Record<string, unknown>> = [];
    for (const call of toolUses) {
      const result = await params.executeTool({
        id: call.id,
        name: call.name,
        args: call.input ?? {},
      });
      toolResults.push({
        type: "tool_result",
        tool_use_id: call.id,
        content: JSON.stringify(result),
      });
    }
    messages.push({ role: "user", content: toolResults });
  }

  return "Directive executed, sir. Details are logged on your HUD.";
}
