import crypto from "crypto";
import type {
  CalendarEventItem,
  EmailMessageItem,
  ExternalTaskItem,
} from "../src/types.ts";

interface MicrosoftTokenRecord {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email: string;
  displayName: string;
}

interface PendingOAuthState {
  createdAt: number;
}

// Server-side in-memory stores (tokens never exposed to client storage)
const msSessionStore = new Map<string, MicrosoftTokenRecord>();
const msOAuthStates = new Map<string, PendingOAuthState>();

const STATE_TTL_MS = 10 * 60 * 1000;

function cleanupExpiredStates(): void {
  const now = Date.now();
  for (const [key, value] of msOAuthStates.entries()) {
    if (now - value.createdAt > STATE_TTL_MS) {
      msOAuthStates.delete(key);
    }
  }
}

export function sanitizeExternalHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function getAppBaseUrl(): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, "");
  }
  return `http://localhost:${process.env.PORT || 3000}`;
}

export function isMicrosoftOAuthConfigured(): boolean {
  return Boolean(
    process.env.MICROSOFT_CLIENT_ID?.trim() &&
      process.env.MICROSOFT_CLIENT_SECRET?.trim()
  );
}

export function createMicrosoftAuthUrl(): { url: string; redirectUri: string } {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error(
      "MICROSOFT_CLIENT_ID is not configured. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Settings > Secrets."
    );
  }
  cleanupExpiredStates();
  const state = crypto.randomBytes(24).toString("hex");
  msOAuthStates.set(state, { createdAt: Date.now() });

  const redirectUri = `${getAppBaseUrl()}/auth/microsoft/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: "openid profile email offline_access User.Read Calendars.Read Tasks.Read",
    state,
    prompt: "select_account",
  });

  return {
    url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`,
    redirectUri,
  };
}

export async function completeMicrosoftOAuthCallback(
  code: string,
  state: string
): Promise<{ sessionToken: string; email: string; displayName: string }> {
  cleanupExpiredStates();
  if (!state || !msOAuthStates.has(state)) {
    throw new Error("Invalid or expired OAuth state parameter.");
  }
  msOAuthStates.delete(state);

  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Microsoft OAuth credentials are not configured on the server.");
  }

  const redirectUri = `${getAppBaseUrl()}/auth/microsoft/callback`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    scope: "openid profile email offline_access User.Read Calendars.Read Tasks.Read",
  });

  const tokenRes = await fetch(
    "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    }
  );

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || "Microsoft token exchange failed."
    );
  }

  // Fetch user profile
  let email = "Microsoft Account";
  let displayName = "Microsoft User";
  try {
    const profileRes = await fetch("https://graph.microsoft.com/v1.0/me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as {
        mail?: string;
        userPrincipalName?: string;
        displayName?: string;
      };
      email = profile.mail || profile.userPrincipalName || email;
      displayName = profile.displayName || displayName;
    }
  } catch {
    // Profile fetch optional
  }

  const sessionToken = crypto.randomBytes(32).toString("hex");
  msSessionStore.set(sessionToken, {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
    email,
    displayName,
  });

  return { sessionToken, email, displayName };
}

export function revokeMicrosoftSession(sessionToken: string): void {
  msSessionStore.delete(sessionToken);
}

async function getValidMicrosoftAccessToken(
  sessionToken: string
): Promise<string | null> {
  const record = msSessionStore.get(sessionToken);
  if (!record) return null;

  if (Date.now() < record.expiresAt - 60_000) {
    return record.accessToken;
  }

  if (!record.refreshToken) {
    msSessionStore.delete(sessionToken);
    return null;
  }

  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  try {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: record.refreshToken,
      scope: "openid profile email offline_access User.Read Calendars.Read Tasks.Read",
    });

    const res = await fetch(
      "https://login.microsoftonline.com/common/oauth2/v2.0/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    );
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!res.ok || !data.access_token) {
      msSessionStore.delete(sessionToken);
      return null;
    }
    record.accessToken = data.access_token;
    if (data.refresh_token) record.refreshToken = data.refresh_token;
    record.expiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
    return record.accessToken;
  } catch {
    return null;
  }
}

function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  target: string
): string {
  if (!Array.isArray(headers)) return "";
  const match = headers.find(
    (h) => h.name?.toLowerCase() === target.toLowerCase()
  );
  return match?.value?.trim() ?? "";
}

export async function fetchGoogleEmails(
  googleAccessToken: string,
  options?: { unreadOnly?: boolean; maxResults?: number }
): Promise<EmailMessageItem[]> {
  const maxResults = Math.min(Math.max(options?.maxResults ?? 6, 1), 15);
  const query = options?.unreadOnly ? "in:inbox is:unread" : "in:inbox";
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent(query)}`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${googleAccessToken}` },
  });

  if (listRes.status === 401 || listRes.status === 403) {
    throw new Error("Google Gmail authorization expired or missing. Please sign in with Google again.");
  }
  if (!listRes.ok) {
    throw new Error(`Gmail API returned status ${listRes.status}.`);
  }

  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };
  const messageRefs = listJson.messages ?? [];
  if (messageRefs.length === 0) return [];

  const details = await Promise.all(
    messageRefs.slice(0, maxResults).map(async (ref) => {
      const msgUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`;
      const msgRes = await fetch(msgUrl, {
        headers: { Authorization: `Bearer ${googleAccessToken}` },
      });
      if (!msgRes.ok) return null;
      const msgJson = (await msgRes.json()) as {
        id: string;
        snippet?: string;
        labelIds?: string[];
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      };
      const headers = msgJson.payload?.headers;
      return {
        id: msgJson.id,
        from: getHeaderValue(headers, "From") || "Unknown Sender",
        subject: getHeaderValue(headers, "Subject") || "(No subject)",
        snippet: (msgJson.snippet ?? "").trim(),
        date: getHeaderValue(headers, "Date") || "",
        unread: Array.isArray(msgJson.labelIds)
          ? msgJson.labelIds.includes("UNREAD")
          : false,
      } satisfies EmailMessageItem;
    })
  );

  return details.filter((item): item is EmailMessageItem => item !== null);
}

export async function fetchGoogleSchedule(
  googleAccessToken: string,
  hoursAhead = 36
): Promise<{ events: CalendarEventItem[]; tasks: ExternalTaskItem[] }> {
  const now = new Date();
  const end = new Date(now.getTime() + hoursAhead * 3600_000);

  const calUrl = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(now.toISOString())}&timeMax=${encodeURIComponent(end.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=15`;

  const [calRes, listsRes] = await Promise.all([
    fetch(calUrl, {
      headers: { Authorization: `Bearer ${googleAccessToken}` },
    }),
    fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=5", {
      headers: { Authorization: `Bearer ${googleAccessToken}` },
    }),
  ]);

  if (calRes.status === 401 || listsRes.status === 401) {
    throw new Error("Google Workspace session expired. Please sign in with Google again.");
  }

  const events: CalendarEventItem[] = [];
  if (calRes.ok) {
    const calJson = (await calRes.json()) as {
      items?: Array<{
        id: string;
        summary?: string;
        location?: string;
        hangoutLink?: string;
        htmlLink?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
    };
    for (const item of calJson.items ?? []) {
      const startIso = item.start?.dateTime || item.start?.date;
      if (!startIso) continue;
      events.push({
        id: `gcal-${item.id}`,
        source: "google",
        title: item.summary?.trim() || "Untitled Meeting",
        startIso,
        endIso: item.end?.dateTime || item.end?.date,
        location: item.location?.trim() || undefined,
        joinUrl: sanitizeExternalHttpUrl(item.hangoutLink || item.htmlLink),
      });
    }
  }

  const tasks: ExternalTaskItem[] = [];
  if (listsRes.ok) {
    const listsJson = (await listsRes.json()) as {
      items?: Array<{ id: string; title?: string }>;
    };
    const taskLists = (listsJson.items ?? []).slice(0, 3);
    const taskFetches = await Promise.all(
      taskLists.map(async (list) => {
        const tUrl = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(list.id)}/tasks?showCompleted=false&maxResults=15`;
        const tRes = await fetch(tUrl, {
          headers: { Authorization: `Bearer ${googleAccessToken}` },
        });
        if (!tRes.ok) return [];
        const tJson = (await tRes.json()) as {
          items?: Array<{
            id: string;
            title?: string;
            due?: string;
            status?: string;
          }>;
        };
        return (tJson.items ?? [])
          .filter((t) => Boolean(t.title?.trim()))
          .map(
            (t): ExternalTaskItem => ({
              id: `gtask-${t.id}`,
              source: "google",
              title: t.title!.trim(),
              dueIso: t.due,
              listTitle: list.title || "Google Tasks",
              completed: t.status === "completed",
            })
          );
      })
    );
    for (const group of taskFetches) {
      tasks.push(...group);
    }
  }

  return { events, tasks };
}

export async function fetchMicrosoftSchedule(
  msSessionToken: string,
  hoursAhead = 36
): Promise<{ events: CalendarEventItem[]; tasks: ExternalTaskItem[] }> {
  const accessToken = await getValidMicrosoftAccessToken(msSessionToken);
  if (!accessToken) {
    throw new Error("Microsoft Calendar session expired. Please reconnect Microsoft in Settings.");
  }

  const now = new Date();
  const end = new Date(now.getTime() + hoursAhead * 3600_000);
  const calUrl = `https://graph.microsoft.com/v1.0/me/calendarview?startDateTime=${encodeURIComponent(now.toISOString())}&endDateTime=${encodeURIComponent(end.toISOString())}&$top=15&$orderby=start/dateTime`;

  const [calRes, todoListsRes] = await Promise.all([
    fetch(calUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Prefer: 'outlook.timezone="UTC"',
      },
    }),
    fetch("https://graph.microsoft.com/v1.0/me/todo/lists?$top=3", {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  if (calRes.status === 401) {
    throw new Error("Microsoft session expired. Please reconnect Microsoft in Settings.");
  }

  const events: CalendarEventItem[] = [];
  if (calRes.ok) {
    const calJson = (await calRes.json()) as {
      value?: Array<{
        id: string;
        subject?: string;
        start?: { dateTime?: string };
        end?: { dateTime?: string };
        location?: { displayName?: string };
        onlineMeeting?: { joinUrl?: string };
        webLink?: string;
      }>;
    };
    for (const item of calJson.value ?? []) {
      const rawStart = item.start?.dateTime;
      if (!rawStart) continue;
      const startIso = rawStart.endsWith("Z") ? rawStart : `${rawStart}Z`;
      const rawEnd = item.end?.dateTime;
      const endIso = rawEnd
        ? rawEnd.endsWith("Z")
          ? rawEnd
          : `${rawEnd}Z`
        : undefined;
      events.push({
        id: `mscal-${item.id}`,
        source: "microsoft",
        title: item.subject?.trim() || "Untitled Meeting",
        startIso,
        endIso,
        location: item.location?.displayName?.trim() || undefined,
        joinUrl: sanitizeExternalHttpUrl(
          item.onlineMeeting?.joinUrl || item.webLink
        ),
      });
    }
  }

  const tasks: ExternalTaskItem[] = [];
  if (todoListsRes.ok) {
    const listsJson = (await todoListsRes.json()) as {
      value?: Array<{ id: string; displayName?: string }>;
    };
    const lists = (listsJson.value ?? []).slice(0, 3);
    const taskGroups = await Promise.all(
      lists.map(async (list) => {
        const tUrl = `https://graph.microsoft.com/v1.0/me/todo/lists/${encodeURIComponent(list.id)}/tasks?$filter=status ne 'completed'&$top=15`;
        const tRes = await fetch(tUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!tRes.ok) return [];
        const tJson = (await tRes.json()) as {
          value?: Array<{
            id: string;
            title?: string;
            status?: string;
            dueDateTime?: { dateTime?: string };
          }>;
        };
        return (tJson.value ?? [])
          .filter((t) => Boolean(t.title?.trim()))
          .map(
            (t): ExternalTaskItem => ({
              id: `mstask-${t.id}`,
              source: "microsoft",
              title: t.title!.trim(),
              dueIso: t.dueDateTime?.dateTime
                ? t.dueDateTime.dateTime.endsWith("Z")
                  ? t.dueDateTime.dateTime
                  : `${t.dueDateTime.dateTime}Z`
                : undefined,
              listTitle: list.displayName || "Microsoft To Do",
              completed: t.status === "completed",
            })
          );
      })
    );
    for (const group of taskGroups) {
      tasks.push(...group);
    }
  }

  return { events, tasks };
}
