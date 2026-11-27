export type ConnectionState =
  | 'offline'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'executing'
  | 'error';

export type VisionMode = 'off' | 'camera' | 'screen';

export type AiProviderId = 'gemini' | 'openai' | 'claude';

export interface ProviderStatusInfo {
  id: AiProviderId;
  label: string;
  configured: boolean;
  defaultModel: string;
  models: string[];
  envVar: string;
  supportsLiveVoice: boolean;
}

export interface ServerConfigStatus {
  providers: ProviderStatusInfo[];
  microsoftConfigured: boolean;
  appUrl: string;
}

export interface DirectiveTask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SearchSource {
  title: string;
  uri: string;
  domain: string;
}

export interface DraftMessagePayload {
  recipient: string;
  subject: string;
  body: string;
}

export type ActionLogStatus = 'running' | 'completed' | 'error';

export type AssistantModeAction =
  | 'standby'
  | 'camera_on'
  | 'camera_off'
  | 'screen_on'
  | 'screen_off'
  | 'clear_log'
  | 'clear_memory';

export interface ActionLogEntry {
  id: string;
  timestamp: string;
  toolName:
    | 'get_system_status'
    | 'manage_tasks'
    | 'web_lookup'
    | 'draft_message'
    | 'set_assistant_mode'
    | 'get_email_summary'
    | 'get_calendar_schedule'
    | 'system';
  invocationLabel: string;
  status: ActionLogStatus;
  summary: string;
  sources?: SearchSource[];
  draftPayload?: DraftMessagePayload;
}

export interface SystemTelemetry {
  cpuLoadPct: number;
  cpuCores: number;
  cpuClockGhz: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPercent: number;
  jsHeapMb: number | null;
  networkLatencyMs: number;
  networkJitterMs: number;
  latencyElevated: boolean;
  voiceEnginePct: number;
  visionFeedActive: boolean;
  visionSource: VisionMode;
  activeDirectivesCount: number;
  updatedAt: string;
}

export interface CaptionEntry {
  id: string;
  speaker: 'user' | 'jarvis';
  text: string;
  timestamp: string;
  isFinal?: boolean;
}

export interface PermissionPromptState {
  kind: 'microphone' | 'camera' | 'screen';
  title: string;
  message: string;
  isDenied?: boolean;
}

export interface TaskMutationEvent {
  action: 'add' | 'complete' | 'remove' | 'list';
  taskTitle?: string;
  tasks?: DirectiveTask[];
}

export interface CustomVoiceCommand {
  id: string;
  phrase: string;
  directive: string;
}

export interface VoiceProtocolConfig {
  activationPhrases: string[];
  standbyPhrases: string[];
  customCommands: CustomVoiceCommand[];
}

export interface EmailMessageItem {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  unread: boolean;
}

export interface CalendarEventItem {
  id: string;
  source: 'google' | 'microsoft';
  title: string;
  startIso: string;
  endIso?: string;
  location?: string;
  joinUrl?: string;
}

export interface ExternalTaskItem {
  id: string;
  source: 'google' | 'microsoft';
  title: string;
  dueIso?: string;
  listTitle?: string;
  completed: boolean;
}

export interface HudAlertItem {
  id: string;
  kind: 'email' | 'meeting' | 'task';
  source: 'google' | 'microsoft' | 'local';
  title: string;
  detail: string;
  timestamp: string;
  joinUrl?: string;
}

export interface JarvisSettings {
  aiProvider: AiProviderId;
  aiModel: string;
  emailAlertsEnabled: boolean;
  emailPollSeconds: number;
  calendarAlertsEnabled: boolean;
  meetingLeadMinutes: number;
  taskAlertsEnabled: boolean;
  announceAlertsByVoice: boolean;
}
