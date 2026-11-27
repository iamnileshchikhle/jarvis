import { useState } from "react";
import {
  Bell,
  Bot,
  Calendar,
  Check,
  Copy,
  Database,
  ExternalLink,
  LogOut,
  Mail,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  AiProviderId,
  CalendarEventItem,
  EmailMessageItem,
  ExternalTaskItem,
  JarvisSettings,
  ServerConfigStatus,
} from "../types";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: JarvisSettings;
  onUpdateSettings: (patch: Partial<JarvisSettings>) => void;
  serverConfig: ServerConfigStatus | null;
  googleUser: { email: string | null; displayName: string | null } | null;
  googleConnected: boolean;
  googleBusy: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  msAccount: { email: string; displayName: string } | null;
  msBusy: boolean;
  onConnectMicrosoft: () => Promise<void>;
  onDisconnectMicrosoft: () => Promise<void>;
  recentEmails: EmailMessageItem[];
  emailSummaryText: string | null;
  emailBusy: boolean;
  onRefreshEmails: () => Promise<void>;
  onSummarizeEmails: () => Promise<void>;
  calendarEvents: CalendarEventItem[];
  externalTasks: ExternalTaskItem[];
  scheduleBusy: boolean;
  onRefreshSchedule: () => Promise<void>;
  captionsCount: number;
  actionLogCount: number;
  tasksCount: number;
  onClearMemory: () => void;
  onClearActionLog: () => void;
  onClearTasks: () => void;
  onFactoryReset: () => void;
}

type SettingsTab = "ai" | "email" | "calendar" | "memory";

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function GoogleSignInButton({
  onClick,
  disabled,
  label = "Sign in with Google",
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-2.5 px-4 py-2 rounded-md bg-white text-[#1f1f1f] hover:bg-slate-100 border border-[#747775] text-xs font-medium shadow-sm transition-colors cursor-pointer disabled:opacity-60"
    >
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="w-4 h-4 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{disabled ? "Signing in..." : label}</span>
    </button>
  );
}

export function SettingsModal({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  serverConfig,
  googleUser,
  googleConnected,
  googleBusy,
  onSignInGoogle,
  onSignOutGoogle,
  msAccount,
  msBusy,
  onConnectMicrosoft,
  onDisconnectMicrosoft,
  recentEmails,
  emailSummaryText,
  emailBusy,
  onRefreshEmails,
  onSummarizeEmails,
  calendarEvents,
  externalTasks,
  scheduleBusy,
  onRefreshSchedule,
  captionsCount,
  actionLogCount,
  tasksCount,
  onClearMemory,
  onClearActionLog,
  onClearTasks,
  onFactoryReset,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("ai");
  const [copiedUri, setCopiedUri] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen) return null;

  const providers = serverConfig?.providers ?? [
    {
      id: "gemini" as AiProviderId,
      label: "Google Gemini",
      configured: true,
      defaultModel: "gemini-4-hydrogen",
      models: ["gemini-4-hydrogen", "gemini-2.5-flash"],
      envVar: "GEMINI_API_KEY",
      supportsLiveVoice: true,
    },
    {
      id: "openai" as AiProviderId,
      label: "OpenAI (ChatGPT)",
      configured: false,
      defaultModel: "gpt-4o-mini",
      models: ["gpt-4o-mini", "gpt-4o", "o3-mini"],
      envVar: "OPENAI_API_KEY",
      supportsLiveVoice: false,
    },
    {
      id: "claude" as AiProviderId,
      label: "Anthropic Claude",
      configured: false,
      defaultModel: "claude-sonnet-4-20250514",
      models: ["claude-sonnet-4-20250514", "claude-3-5-haiku-latest"],
      envVar: "ANTHROPIC_API_KEY",
      supportsLiveVoice: false,
    },
  ];

  const msCallbackUrl = `${serverConfig?.appUrl || window.location.origin}/auth/microsoft/callback`;

  const copyCallback = async () => {
    try {
      await navigator.clipboard.writeText(msCallbackUrl);
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Bot }> = [
    { id: "ai", label: "AI Engines", icon: Bot },
    { id: "email", label: "Email Alerts", icon: Mail },
    { id: "calendar", label: "Calendars & Tasks", icon: Calendar },
    { id: "memory", label: "Memory", icon: Database },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="J.A.R.V.I.S. Configuration Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#02050A]/80 backdrop-blur-sm"
    >
      <div className="hud-panel w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-cyan-400/45 shadow-[0_0_50px_rgba(6,182,212,0.22)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#16344D] bg-[#060E1A] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Settings className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2
                className="text-sm font-bold tracking-[0.14em] uppercase text-cyan-200 truncate"
                style={{ fontFamily: "var(--font-display)" }}
              >
                J.A.R.V.I.S. Configuration
              </h2>
              <p className="text-[11px] font-mono text-slate-400 truncate">
                AI Engines · Gmail Alerts · Google &amp; Microsoft Calendar · Memory
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 pt-3 pb-2 border-b border-[#13293D] bg-[#050C16] overflow-x-auto shrink-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200"
                    : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#0A1727]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto hud-scrollbar p-5 space-y-4">
          {activeTab === "ai" && (
            <>
              <div className="rounded-lg border border-cyan-500/25 bg-cyan-950/20 p-3.5 text-xs text-slate-300 leading-relaxed">
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-cyan-300 mb-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Server-Side Key Security</span>
                </div>
                Real-time two-way voice runs on <strong className="text-cyan-200">Google Gemini Live</strong>.
                You can route text commands &amp; tool reasoning to <strong className="text-slate-100">Gemini</strong>,{" "}
                <strong className="text-slate-100">OpenAI (ChatGPT)</strong>, or{" "}
                <strong className="text-slate-100">Anthropic Claude</strong> by adding{" "}
                <code className="font-mono text-cyan-300">OPENAI_API_KEY</code> or{" "}
                <code className="font-mono text-cyan-300">ANTHROPIC_API_KEY</code> in AI Studio{" "}
                <strong className="text-slate-100">Settings &rarr; Secrets</strong>. Keys stay strictly on the server and are never stored in your browser.
              </div>

              <div className="space-y-3">
                {providers.map((prov) => {
                  const selected = settings.aiProvider === prov.id;
                  return (
                    <div
                      key={prov.id}
                      className={`rounded-lg border p-3.5 transition-colors ${
                        selected
                          ? "border-cyan-400/65 bg-cyan-950/25"
                          : "border-[#16324A] bg-[#060E19]/85"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100">
                            {prov.label}
                          </span>
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                              prov.configured
                                ? "border-emerald-400/45 bg-emerald-950/40 text-emerald-300"
                                : "border-amber-400/40 bg-amber-950/35 text-amber-300"
                            }`}
                          >
                            {prov.configured ? "Connected" : `Add ${prov.envVar}`}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              aiProvider: prov.id,
                              aiModel: prov.defaultModel,
                            })
                          }
                          disabled={!prov.configured}
                          className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            selected
                              ? "bg-cyan-400 text-[#031018]"
                              : "bg-[#0B192B] border border-[#1B3C59] text-cyan-200 hover:border-cyan-400/60"
                          }`}
                        >
                          {selected ? "Active Engine" : "Use Engine"}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <span>
                          {prov.supportsLiveVoice
                            ? "Supports Live Two-Way Audio, Vision, Google Search & Function Calling."
                            : `Routes text commands, vision frames & HUD tools via server-side ${prov.envVar}.`}
                        </span>

                        {selected && prov.models.length > 0 && (
                          <label className="inline-flex items-center gap-2 font-mono text-[11px] text-cyan-200">
                            <span>Model:</span>
                            <select
                              value={
                                prov.models.includes(settings.aiModel)
                                  ? settings.aiModel
                                  : prov.defaultModel
                              }
                              onChange={(e) =>
                                onUpdateSettings({ aiModel: e.target.value })
                              }
                              className="bg-[#050A12] border border-[#1B3C59] rounded px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-cyan-400"
                            >
                              {prov.models.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {activeTab === "email" && (
            <>
              <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Gmail Inbox Connection
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {googleConnected
                        ? `Connected as ${googleUser?.email || googleUser?.displayName || "Google Account"} (read-only).`
                        : "Sign in with Google to let J.A.R.V.I.S. summarize emails and alert you when new messages arrive."}
                    </p>
                  </div>

                  {googleConnected ? (
                    <button
                      type="button"
                      onClick={() => void onSignOutGoogle()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-500/40 bg-rose-950/35 text-xs text-rose-200 hover:bg-rose-900/45 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <GoogleSignInButton
                      onClick={() => void onSignInGoogle()}
                      disabled={googleBusy}
                    />
                  )}
                </div>

                {/* Alert controls */}
                <div className="pt-3 border-t border-[#13293D] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#050B14] border border-[#142D42] cursor-pointer">
                    <span className="text-slate-200">
                      Alert when new email arrives
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.emailAlertsEnabled}
                      onChange={(e) =>
                        onUpdateSettings({ emailAlertsEnabled: e.target.checked })
                      }
                      className="accent-cyan-400 w-4 h-4"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#050B14] border border-[#142D42]">
                    <span className="text-slate-200">Check interval</span>
                    <select
                      value={settings.emailPollSeconds}
                      onChange={(e) =>
                        onUpdateSettings({
                          emailPollSeconds: Number(e.target.value),
                        })
                      }
                      className="bg-[#091524] border border-[#1B3C59] rounded px-2 py-1 text-xs font-mono text-cyan-200"
                    >
                      <option value={60}>Every 1 min</option>
                      <option value={120}>Every 2 min</option>
                      <option value={300}>Every 5 min</option>
                    </select>
                  </label>
                </div>

                <label className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#050B14] border border-[#142D42] text-xs cursor-pointer">
                  <span className="text-slate-200">
                    Announce new emails &amp; calendar alerts verbally when Live Voice is on
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.announceAlertsByVoice}
                    onChange={(e) =>
                      onUpdateSettings({
                        announceAlertsByVoice: e.target.checked,
                      })
                    }
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
              </div>

              {googleConnected && (
                <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                      Recent Inbox ({recentEmails.length})
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={emailBusy}
                        onClick={() => void onRefreshEmails()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0A1626] border border-[#183854] text-xs text-slate-200 hover:border-cyan-400/60 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${emailBusy ? "animate-spin" : ""}`}
                        />
                        <span>Check Now</span>
                      </button>
                      <button
                        type="button"
                        disabled={emailBusy}
                        onClick={() => void onSummarizeEmails()}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-cyan-500/20 border border-cyan-400/50 text-xs text-cyan-200 hover:bg-cyan-500/30 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Summarize Inbox</span>
                      </button>
                    </div>
                  </div>

                  {emailSummaryText && (
                    <div className="p-3 rounded-md bg-cyan-950/35 border border-cyan-400/40 text-xs text-cyan-100 leading-relaxed">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300 mb-1">
                        J.A.R.V.I.S. Inbox Briefing
                      </div>
                      {emailSummaryText}
                    </div>
                  )}

                  {recentEmails.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      Click &ldquo;Check Now&rdquo; or &ldquo;Summarize Inbox&rdquo; to load recent Gmail messages.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto hud-scrollbar pr-1">
                      {recentEmails.map((mail) => (
                        <div
                          key={mail.id}
                          className="p-2.5 rounded bg-[#050B14] border border-[#13293D]"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-100 truncate">
                              {mail.unread && (
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 mr-1.5 align-middle" />
                              )}
                              {mail.subject}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0">
                              {mail.unread ? "UNREAD" : "READ"}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-cyan-300/80 truncate mt-0.5">
                            {mail.from}
                          </div>
                          {mail.snippet && (
                            <p className="text-[11px] text-slate-400 line-clamp-2 mt-1">
                              {mail.snippet}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === "calendar" && (
            <>
              {/* Account Connections */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Google Calendar & Tasks */}
                <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                      Google Calendar &amp; Tasks
                    </h3>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                        googleConnected
                          ? "bg-emerald-950/50 text-emerald-300 border border-emerald-400/40"
                          : "bg-slate-800/70 text-slate-400"
                      }`}
                    >
                      {googleConnected ? "Connected" : "Offline"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Monitors primary Google Calendar meetings and Google Tasks due dates.
                  </p>
                  {googleConnected ? (
                    <div className="text-[11px] font-mono text-emerald-300 truncate">
                      {googleUser?.email || "Signed in with Google"}
                    </div>
                  ) : (
                    <GoogleSignInButton
                      onClick={() => void onSignInGoogle()}
                      disabled={googleBusy}
                    />
                  )}
                </div>

                {/* Microsoft Calendar & To Do */}
                <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                      Microsoft Calendar &amp; To Do
                    </h3>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                        msAccount
                          ? "bg-emerald-950/50 text-emerald-300 border border-emerald-400/40"
                          : "bg-slate-800/70 text-slate-400"
                      }`}
                    >
                      {msAccount ? "Connected" : "Offline"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Connect Outlook / Microsoft 365 Calendar &amp; Microsoft To Do for meeting and task alerts.
                  </p>

                  {msAccount ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-emerald-300 truncate">
                        {msAccount.email}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDisconnectMicrosoft()}
                        className="px-2 py-1 rounded border border-rose-500/40 text-[11px] text-rose-200 hover:bg-rose-950/40 cursor-pointer shrink-0"
                      >
                        Disconnect
                      </button>
                    </div>
                  ) : serverConfig?.microsoftConfigured ? (
                    <button
                      type="button"
                      disabled={msBusy}
                      onClick={() => void onConnectMicrosoft()}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-sky-500/20 border border-sky-400/50 text-xs text-sky-200 hover:bg-sky-500/30 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        {msBusy ? "Connecting..." : "Connect Microsoft Calendar"}
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-1.5 text-[11px] text-amber-200/90 bg-amber-950/25 border border-amber-400/30 rounded p-2">
                      <p>
                        Add <code className="font-mono">MICROSOFT_CLIENT_ID</code> &amp;{" "}
                        <code className="font-mono">MICROSOFT_CLIENT_SECRET</code> in AI Studio Secrets, and register this Azure Redirect URI:
                      </p>
                      <div className="flex items-center gap-1.5">
                        <code className="flex-1 truncate font-mono text-[10px] bg-[#040912] px-1.5 py-1 rounded text-cyan-200">
                          {msCallbackUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyCallback()}
                          className="p-1 rounded bg-[#0A1626] border border-[#1B3C59] text-cyan-200 hover:border-cyan-400 cursor-pointer shrink-0"
                          title="Copy callback URL"
                        >
                          {copiedUri ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Alert Timing Preferences */}
              <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="flex items-center justify-between gap-2 p-2 rounded bg-[#050B14] border border-[#142D42] cursor-pointer">
                  <span className="text-slate-200">Meeting alerts</span>
                  <input
                    type="checkbox"
                    checked={settings.calendarAlertsEnabled}
                    onChange={(e) =>
                      onUpdateSettings({
                        calendarAlertsEnabled: e.target.checked,
                      })
                    }
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 p-2 rounded bg-[#050B14] border border-[#142D42] cursor-pointer">
                  <span className="text-slate-200">Task due alerts</span>
                  <input
                    type="checkbox"
                    checked={settings.taskAlertsEnabled}
                    onChange={(e) =>
                      onUpdateSettings({ taskAlertsEnabled: e.target.checked })
                    }
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 p-2 rounded bg-[#050B14] border border-[#142D42]">
                  <span className="text-slate-200">Alert before</span>
                  <select
                    value={settings.meetingLeadMinutes}
                    onChange={(e) =>
                      onUpdateSettings({
                        meetingLeadMinutes: Number(e.target.value),
                      })
                    }
                    className="bg-[#091524] border border-[#1B3C59] rounded px-2 py-0.5 text-xs font-mono text-cyan-200"
                  >
                    <option value={5}>5 min</option>
                    <option value={10}>10 min</option>
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                  </select>
                </label>
              </div>

              {/* Upcoming Schedule Preview */}
              <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-300">
                    <Bell className="w-3.5 h-3.5" />
                    <span>
                      Upcoming Meetings ({calendarEvents.length}) &amp; Tasks ({externalTasks.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={scheduleBusy || (!googleConnected && !msAccount)}
                    onClick={() => void onRefreshSchedule()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0A1626] border border-[#183854] text-xs text-slate-200 hover:border-cyan-400/60 cursor-pointer disabled:opacity-45"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${scheduleBusy ? "animate-spin" : ""}`}
                    />
                    <span>Sync Now</span>
                  </button>
                </div>

                {calendarEvents.length === 0 && externalTasks.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {googleConnected || msAccount
                      ? "No upcoming meetings or calendar tasks found in the next 36 hours."
                      : "Connect Google or Microsoft Calendar above to activate meeting and task alerts."}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto hud-scrollbar pr-1">
                    {calendarEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded bg-[#050B14] border border-[#13293D] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                                ev.source === "google"
                                  ? "bg-cyan-500/15 text-cyan-300"
                                  : "bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {ev.source}
                            </span>
                            <span className="font-medium text-slate-100 truncate">
                              {ev.title}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {formatShortTime(ev.startIso)}
                            {ev.location ? ` · ${ev.location}` : ""}
                          </div>
                        </div>
                        {ev.joinUrl && (
                          <a
                            href={ev.joinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 shrink-0"
                            title="Open meeting link"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ))}

                    {externalTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#050B14] border border-[#13293D] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                              {task.source} task
                            </span>
                            <span className="text-slate-200 truncate">
                              {task.title}
                            </span>
                          </div>
                          {task.dueIso && (
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              Due {formatShortTime(task.dueIso)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === "memory" && (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Clear Conversation Memory
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Wipes the current transcript ({captionsCount} turns) and starts a fresh AI context window. You can also say &ldquo;JARVIS, clear memory&rdquo;.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearMemory}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500/18 border border-cyan-400/50 text-xs font-medium text-cyan-200 hover:bg-cyan-500/28 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Memory</span>
                </button>
              </div>

              <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Clear Action &amp; Tool Log
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Removes all {actionLogCount} saved tool execution records and search cards from browser storage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearActionLog}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B192B] border border-[#1B3C59] text-xs text-slate-200 hover:border-cyan-400/60 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Log</span>
                </button>
              </div>

              <div className="rounded-lg border border-[#16324A] bg-[#060E19]/90 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Clear Active Directives
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Deletes all {tasksCount} local Active Directives saved in this browser.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearTasks}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B192B] border border-[#1B3C59] text-xs text-slate-200 hover:border-cyan-400/60 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Directives</span>
                </button>
              </div>

              <div className="rounded-lg border border-rose-500/35 bg-rose-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-rose-200">
                    Factory Reset All Local Memory
                  </h3>
                  <p className="text-xs text-rose-200/75 mt-0.5">
                    Clears conversation memory, Action Log, Active Directives, and resets voice protocols &amp; preferences.
                  </p>
                </div>
                {confirmReset ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-2.5 py-1.5 rounded text-xs text-slate-300 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onFactoryReset();
                        setConfirmReset(false);
                      }}
                      className="px-3 py-1.5 rounded bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-400/45 bg-rose-950/40 text-xs text-rose-200 hover:bg-rose-900/50 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset Everything</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
