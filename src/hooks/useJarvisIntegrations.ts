import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CalendarEventItem,
  EmailMessageItem,
  ExternalTaskItem,
  HudAlertItem,
  JarvisSettings,
  ServerConfigStatus,
} from "../types";
import {
  getGoogleAccessToken,
  initGoogleWorkspaceAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from "../utils/googleWorkspace";
import { playWakeChime } from "../utils/wakeWordEngine";

const SETTINGS_STORAGE_KEY = "jarvis_hud_settings_v1";

export const DEFAULT_JARVIS_SETTINGS: JarvisSettings = {
  aiProvider: "gemini",
  aiModel: "gemini-4-hydrogen",
  emailAlertsEnabled: true,
  emailPollSeconds: 120,
  calendarAlertsEnabled: true,
  meetingLeadMinutes: 15,
  taskAlertsEnabled: true,
  announceAlertsByVoice: true,
};

function loadSettings(): JarvisSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_JARVIS_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<JarvisSettings>;
    return {
      ...DEFAULT_JARVIS_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_JARVIS_SETTINGS;
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

interface UseJarvisIntegrationsOptions {
  onNotifyAlert?: (alert: HudAlertItem, announceByVoice: boolean) => void;
  onError?: (message: string) => void;
}

export function useJarvisIntegrations({
  onNotifyAlert,
  onError,
}: UseJarvisIntegrationsOptions) {
  const [settings, setSettings] = useState<JarvisSettings>(loadSettings);
  const [serverConfig, setServerConfig] = useState<ServerConfigStatus | null>(
    null
  );

  // Google Workspace state (access token held strictly in memory inside googleWorkspace.ts + ref)
  const [googleUser, setGoogleUser] = useState<{
    email: string | null;
    displayName: string | null;
  } | null>(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const googleTokenRef = useRef<string | null>(null);

  // Microsoft Graph state (session token held strictly in memory)
  const [msAccount, setMsAccount] = useState<{
    email: string;
    displayName: string;
  } | null>(null);
  const [msBusy, setMsBusy] = useState(false);
  const msSessionTokenRef = useRef<string | null>(null);

  // Data caches
  const [recentEmails, setRecentEmails] = useState<EmailMessageItem[]>([]);
  const [emailSummaryText, setEmailSummaryText] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);

  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [externalTasks, setExternalTasks] = useState<ExternalTaskItem[]>([]);
  const [scheduleBusy, setScheduleBusy] = useState(false);

  const [alerts, setAlerts] = useState<HudAlertItem[]>([]);

  // Track already-notified items so we never spam duplicate alerts
  const seenEmailIdsRef = useRef<Set<string>>(new Set());
  const emailSeededRef = useRef<boolean>(false);
  const alertedEventIdsRef = useRef<Set<string>>(new Set());
  const alertedTaskIdsRef = useRef<Set<string>>(new Set());

  const settingsRef = useRef<JarvisSettings>(settings);
  const onNotifyAlertRef = useRef(onNotifyAlert);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    settingsRef.current = settings;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage error
    }
  }, [settings]);

  useEffect(() => {
    onNotifyAlertRef.current = onNotifyAlert;
  }, [onNotifyAlert]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const updateSettings = useCallback((patch: Partial<JarvisSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_JARVIS_SETTINGS);
  }, []);

  const pushAlert = useCallback((alert: HudAlertItem) => {
    setAlerts((prev) => {
      if (prev.some((item) => item.id === alert.id)) return prev;
      return [alert, ...prev].slice(0, 6);
    });
    playWakeChime();
    onNotifyAlertRef.current?.(
      alert,
      settingsRef.current.announceAlertsByVoice
    );
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  // Load server config (which AI providers & Microsoft OAuth are configured via Secrets)
  useEffect(() => {
    let active = true;
    fetch("/api/config/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerConfigStatus | null) => {
        if (active && data) {
          setServerConfig(data);
        }
      })
      .catch(() => {
        // Ignore transient config load error
      });
    return () => {
      active = false;
    };
  }, []);

  // Initialize Firebase Auth listener for Google Workspace
  useEffect(() => {
    const unsubscribe = initGoogleWorkspaceAuth(
      (user, token) => {
        googleTokenRef.current = token;
        setGoogleUser({ email: user.email, displayName: user.displayName });
        setGoogleConnected(true);
      },
      (user) => {
        googleTokenRef.current = null;
        setGoogleConnected(false);
        setGoogleUser(
          user ? { email: user.email, displayName: user.displayName } : null
        );
      }
    );
    return () => unsubscribe();
  }, []);

  // Listen for Microsoft OAuth popup postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      let isTrustedOrigin = event.origin === window.location.origin;
      if (!isTrustedOrigin) {
        try {
          const parsed = new URL(event.origin);
          isTrustedOrigin =
            (parsed.protocol === "https:" &&
              parsed.hostname.endsWith(".run.app")) ||
            parsed.hostname === "localhost" ||
            parsed.hostname === "127.0.0.1";
        } catch {
          isTrustedOrigin = false;
        }
      }
      if (!isTrustedOrigin) return;

      const data = event.data as {
        type?: string;
        sessionToken?: string;
        email?: string;
        displayName?: string;
        error?: string;
      };

      if (data?.type === "MICROSOFT_OAUTH_SUCCESS" && data.sessionToken) {
        msSessionTokenRef.current = data.sessionToken;
        setMsAccount({
          email: data.email || "Microsoft Account",
          displayName: data.displayName || "Microsoft User",
        });
        setMsBusy(false);
      } else if (data?.type === "MICROSOFT_OAUTH_ERROR") {
        setMsBusy(false);
        onErrorRef.current?.(
          data.error || "Microsoft Calendar sign-in was cancelled."
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const refreshEmails = useCallback(
    async (silent = false) => {
      const token = googleTokenRef.current || getGoogleAccessToken();
      if (!token) return;
      if (!silent) setEmailBusy(true);
      try {
        const res = await fetch("/api/workspace/emails?maxResults=8", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as {
          emails?: EmailMessageItem[];
          error?: string;
        };
        if (!res.ok) {
          if (res.status === 401) {
            googleTokenRef.current = null;
            setGoogleConnected(false);
          }
          if (!silent) {
            onErrorRef.current?.(data.error || "Unable to fetch Gmail inbox.");
          }
          return;
        }
        const list = Array.isArray(data.emails) ? data.emails : [];
        setRecentEmails(list);

        if (!emailSeededRef.current) {
          for (const item of list) {
            seenEmailIdsRef.current.add(item.id);
          }
          emailSeededRef.current = true;
        } else if (settingsRef.current.emailAlertsEnabled) {
          const brandNewUnread = list.filter(
            (item) => item.unread && !seenEmailIdsRef.current.has(item.id)
          );
          for (const item of list) {
            seenEmailIdsRef.current.add(item.id);
          }
          for (const mail of brandNewUnread.slice(0, 2)) {
            const sender = mail.from.replace(/<.*>/, "").trim() || mail.from;
            pushAlert({
              id: `email-${mail.id}`,
              kind: "email",
              source: "google",
              title: `New Email: ${mail.subject}`,
              detail: `From ${sender}${mail.snippet ? ` — ${mail.snippet.slice(0, 90)}` : ""}`,
              timestamp: nowTimeLabel(),
            });
          }
        }
      } catch (err) {
        if (!silent) {
          onErrorRef.current?.(
            err instanceof Error ? err.message : "Failed to check Gmail."
          );
        }
      } finally {
        if (!silent) setEmailBusy(false);
      }
    },
    [pushAlert]
  );

  const summarizeEmails = useCallback(async () => {
    const token = googleTokenRef.current || getGoogleAccessToken();
    if (!token) {
      onErrorRef.current?.("Sign in with Google first to summarize Gmail.");
      return;
    }
    setEmailBusy(true);
    try {
      const res = await fetch("/api/workspace/emails/summary", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ unreadOnly: false }),
      });
      const data = (await res.json()) as {
        summary?: string;
        emails?: EmailMessageItem[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Unable to summarize emails.");
      }
      if (Array.isArray(data.emails)) {
        setRecentEmails(data.emails);
      }
      setEmailSummaryText(data.summary || "Inbox checked.");
    } catch (err) {
      onErrorRef.current?.(
        err instanceof Error ? err.message : "Failed to summarize inbox."
      );
    } finally {
      setEmailBusy(false);
    }
  }, []);

  const evaluateScheduleAlerts = useCallback(
    (events: CalendarEventItem[], tasks: ExternalTaskItem[]) => {
      const nowMs = Date.now();
      const leadMs = settingsRef.current.meetingLeadMinutes * 60_000;

      if (settingsRef.current.calendarAlertsEnabled) {
        for (const ev of events) {
          const startMs = Date.parse(ev.startIso);
          if (Number.isNaN(startMs)) continue;
          const diff = startMs - nowMs;
          if (diff >= -5 * 60_000 && diff <= leadMs) {
            if (!alertedEventIdsRef.current.has(ev.id)) {
              alertedEventIdsRef.current.add(ev.id);
              const mins = Math.max(0, Math.round(diff / 60_000));
              const timing =
                mins <= 1 ? "starting now" : `starting in ${mins} min`;
              pushAlert({
                id: `meeting-${ev.id}`,
                kind: "meeting",
                source: ev.source,
                title: `Meeting Alert: ${ev.title}`,
                detail: `${ev.source === "google" ? "Google Calendar" : "Microsoft Calendar"} · ${timing}${ev.location ? ` · ${ev.location}` : ""}`,
                timestamp: nowTimeLabel(),
                joinUrl: ev.joinUrl,
              });
            }
          }
        }
      }

      if (settingsRef.current.taskAlertsEnabled) {
        for (const task of tasks) {
          if (task.completed || !task.dueIso) continue;
          const dueMs = Date.parse(task.dueIso);
          if (Number.isNaN(dueMs)) continue;
          const diff = dueMs - nowMs;
          // Alert if due within next 2 hours or overdue within last 24h
          if (diff <= 2 * 3600_000 && diff >= -24 * 3600_000) {
            if (!alertedTaskIdsRef.current.has(task.id)) {
              alertedTaskIdsRef.current.add(task.id);
              const status = diff < 0 ? "overdue" : "due soon";
              pushAlert({
                id: `task-${task.id}`,
                kind: "task",
                source: task.source,
                title: `Task Alert: ${task.title}`,
                detail: `${task.source === "google" ? "Google Tasks" : "Microsoft To Do"} · ${status}`,
                timestamp: nowTimeLabel(),
              });
            }
          }
        }
      }
    },
    [pushAlert]
  );

  const refreshSchedule = useCallback(
    async (silent = false) => {
      const gToken = googleTokenRef.current || getGoogleAccessToken();
      const msToken = msSessionTokenRef.current;
      if (!gToken && !msToken) return;

      if (!silent) setScheduleBusy(true);
      try {
        const allEvents: CalendarEventItem[] = [];
        const allTasks: ExternalTaskItem[] = [];

        if (gToken) {
          const res = await fetch("/api/workspace/schedule?hoursAhead=36", {
            headers: { Authorization: `Bearer ${gToken}` },
          });
          if (res.ok) {
            const data = (await res.json()) as {
              events?: CalendarEventItem[];
              tasks?: ExternalTaskItem[];
            };
            if (Array.isArray(data.events)) allEvents.push(...data.events);
            if (Array.isArray(data.tasks)) allTasks.push(...data.tasks);
          } else if (res.status === 401) {
            googleTokenRef.current = null;
            setGoogleConnected(false);
          }
        }

        if (msToken) {
          const res = await fetch("/api/microsoft/schedule?hoursAhead=36", {
            headers: { Authorization: `Bearer ${msToken}` },
          });
          if (res.ok) {
            const data = (await res.json()) as {
              events?: CalendarEventItem[];
              tasks?: ExternalTaskItem[];
            };
            if (Array.isArray(data.events)) allEvents.push(...data.events);
            if (Array.isArray(data.tasks)) allTasks.push(...data.tasks);
          } else if (res.status === 401) {
            msSessionTokenRef.current = null;
            setMsAccount(null);
          }
        }

        allEvents.sort((a, b) => a.startIso.localeCompare(b.startIso));
        setCalendarEvents(allEvents);
        setExternalTasks(allTasks);
        evaluateScheduleAlerts(allEvents, allTasks);
      } catch (err) {
        if (!silent) {
          onErrorRef.current?.(
            err instanceof Error ? err.message : "Failed to sync calendars."
          );
        }
      } finally {
        if (!silent) setScheduleBusy(false);
      }
    },
    [evaluateScheduleAlerts]
  );

  const signInGoogle = useCallback(async () => {
    setGoogleBusy(true);
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      googleTokenRef.current = accessToken;
      setGoogleUser({ email: user.email, displayName: user.displayName });
      setGoogleConnected(true);
      emailSeededRef.current = false;
      seenEmailIdsRef.current.clear();
      await Promise.all([refreshEmails(false), refreshSchedule(false)]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Google Workspace sign-in failed.";
      if (!msg.includes("popup-closed-by-user")) {
        onErrorRef.current?.(msg);
      }
    } finally {
      setGoogleBusy(false);
    }
  }, [refreshEmails, refreshSchedule]);

  const signOutGoogle = useCallback(async () => {
    await signOutGoogleWorkspace();
    googleTokenRef.current = null;
    setGoogleConnected(false);
    setGoogleUser(null);
    setRecentEmails([]);
    setEmailSummaryText(null);
    setCalendarEvents((prev) => prev.filter((e) => e.source !== "google"));
    setExternalTasks((prev) => prev.filter((t) => t.source !== "google"));
    emailSeededRef.current = false;
    seenEmailIdsRef.current.clear();
  }, []);

  const connectMicrosoft = useCallback(async () => {
    setMsBusy(true);
    try {
      const res = await fetch("/api/auth/microsoft/url");
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(
          data.error || "Unable to initiate Microsoft Calendar sign-in."
        );
      }
      const popup = window.open(
        data.url,
        "jarvis_microsoft_oauth",
        "width=560,height=680"
      );
      if (!popup) {
        setMsBusy(false);
        onErrorRef.current?.(
          "Browser blocked the Microsoft sign-in popup. Please allow popups and try again."
        );
      }
    } catch (err) {
      setMsBusy(false);
      onErrorRef.current?.(
        err instanceof Error
          ? err.message
          : "Failed to connect Microsoft Calendar."
      );
    }
  }, []);

  const disconnectMicrosoft = useCallback(async () => {
    const token = msSessionTokenRef.current;
    msSessionTokenRef.current = null;
    setMsAccount(null);
    setCalendarEvents((prev) => prev.filter((e) => e.source !== "microsoft"));
    setExternalTasks((prev) => prev.filter((t) => t.source !== "microsoft"));
    if (token) {
      await fetch("/api/microsoft/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }, []);

  // Trigger schedule sync immediately when Microsoft connects
  useEffect(() => {
    if (msAccount) {
      void refreshSchedule(false);
    }
  }, [msAccount, refreshSchedule]);

  // Background polling for Gmail new-email arrivals
  useEffect(() => {
    if (!googleConnected || !settings.emailAlertsEnabled) return;
    const ms = Math.max(45, settings.emailPollSeconds) * 1000;
    const id = window.setInterval(() => {
      void refreshEmails(true);
    }, ms);
    return () => window.clearInterval(id);
  }, [googleConnected, settings.emailAlertsEnabled, settings.emailPollSeconds, refreshEmails]);

  // Background polling for Google + Microsoft Calendar & Task alerts (every 60s)
  useEffect(() => {
    if (!googleConnected && !msAccount) return;
    if (!settings.calendarAlertsEnabled && !settings.taskAlertsEnabled) return;
    const id = window.setInterval(() => {
      void refreshSchedule(true);
    }, 60_000);
    return () => window.clearInterval(id);
  }, [
    googleConnected,
    msAccount,
    settings.calendarAlertsEnabled,
    settings.taskAlertsEnabled,
    refreshSchedule,
  ]);

  const getIntegrationTokens = useCallback(
    () => ({
      googleAccessToken: googleTokenRef.current || getGoogleAccessToken(),
      msSessionToken: msSessionTokenRef.current,
    }),
    []
  );

  return {
    settings,
    updateSettings,
    resetSettings,
    serverConfig,
    googleUser,
    googleConnected,
    googleBusy,
    signInGoogle,
    signOutGoogle,
    msAccount,
    msBusy,
    connectMicrosoft,
    disconnectMicrosoft,
    recentEmails,
    emailSummaryText,
    emailBusy,
    refreshEmails,
    summarizeEmails,
    calendarEvents,
    externalTasks,
    scheduleBusy,
    refreshSchedule,
    alerts,
    dismissAlert,
    clearAlerts,
    getIntegrationTokens,
  };
}
