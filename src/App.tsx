import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Bell, ExternalLink, X } from "lucide-react";
import { ActionLogPanel } from "./components/ActionLogPanel";
import { ActiveDirectivesPanel } from "./components/ActiveDirectivesPanel";
import { AudioOrb } from "./components/AudioOrb";
import { CommandDock } from "./components/CommandDock";
import { DraftMessageModal } from "./components/DraftMessageModal";
import { LiveCaptionsStrip } from "./components/LiveCaptionsStrip";
import { PermissionNoticeModal } from "./components/PermissionNoticeModal";
import { SettingsModal } from "./components/SettingsModal";
import { SystemTelemetryPanel } from "./components/SystemTelemetryPanel";
import { TopHudBar } from "./components/TopHudBar";
import { VisionPreview } from "./components/VisionPreview";
import { VoiceProtocolsModal } from "./components/VoiceProtocolsModal";
import { useJarvisIntegrations } from "./hooks/useJarvisIntegrations";
import { useJarvisSession } from "./hooks/useJarvisSession";
import type { HudAlertItem } from "./types";

export default function App() {
  const [protocolsOpen, setProtocolsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const announceRef = useRef<
    ((alert: HudAlertItem, announceByVoice: boolean) => void) | null
  >(null);
  const setErrorRef = useRef<((msg: string | null) => void) | null>(null);

  const handleNotifyAlert = useCallback(
    (alert: HudAlertItem, announceByVoice: boolean) => {
      announceRef.current?.(alert, announceByVoice);
    },
    []
  );

  const handleIntegrationError = useCallback((message: string) => {
    setErrorRef.current?.(message);
  }, []);

  const integrations = useJarvisIntegrations({
    onNotifyAlert: handleNotifyAlert,
    onError: handleIntegrationError,
  });

  const {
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
  } = useJarvisSession({
    aiProvider: integrations.settings.aiProvider,
    aiModel: integrations.settings.aiModel,
    getIntegrationTokens: integrations.getIntegrationTokens,
  });

  useEffect(() => {
    announceRef.current = announceHudAlert;
  }, [announceHudAlert]);

  useEffect(() => {
    setErrorRef.current = setErrorMessage;
  }, [setErrorMessage]);

  // Keep active Live Voice WS synced whenever Google/Microsoft auth changes
  useEffect(() => {
    const tokens = integrations.getIntegrationTokens();
    syncTokensToLive(tokens.googleAccessToken, tokens.msSessionToken);
  }, [
    integrations.googleConnected,
    integrations.msAccount,
    integrations.getIntegrationTokens,
    syncTokensToLive,
  ]);

  const handleFactoryReset = () => {
    factoryReset();
    integrations.resetSettings();
    integrations.clearAlerts();
  };

  const activeAlert = integrations.alerts[0] ?? null;

  return (
    <div className="min-h-dvh lg:h-dvh w-full hud-grid-bg flex flex-col lg:overflow-hidden text-[#E6F4F9]">
      <TopHudBar
        connectionState={connectionState}
        telemetry={telemetry}
        aiProvider={integrations.settings.aiProvider}
        googleConnected={integrations.googleConnected}
        msConnected={Boolean(integrations.msAccount)}
        alertCount={integrations.alerts.length}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {errorMessage && (
        <div
          role="alert"
          className="mx-4 sm:mx-5 mt-2 px-3.5 py-2 rounded-lg border border-rose-500/45 bg-rose-950/55 text-rose-100 text-xs flex items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="truncate">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error"
            className="p-0.5 text-rose-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Column Tactical HUD Stage (strictly viewport-bounded on desktop, zero overlaps) */}
      <main className="flex-1 min-h-0 lg:overflow-hidden px-4 sm:px-5 py-3 grid grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)_316px] xl:grid-cols-[328px_minmax(0,1fr)_348px] gap-4 items-stretch">
        {/* Left Column: Active Directives stacked above System Telemetry */}
        <aside className="flex flex-col gap-3 min-h-0 lg:overflow-y-auto hud-scrollbar pr-0.5">
          <ActiveDirectivesPanel
            tasks={tasks}
            highlighted={directivesPulse}
            onAddTask={addManualTask}
            onToggleTask={toggleTaskCompleted}
            onRemoveTask={removeTask}
          />
          <SystemTelemetryPanel
            telemetry={telemetry}
            highlighted={telemetryPulse}
          />
        </aside>

        {/* Center Stage: Non-overlapping Alert Strip + Scaled Audio Orb + Scrollable Conversation Feed */}
        <section
          aria-label="J.A.R.V.I.S. Core Interface"
          className="relative flex flex-col items-center justify-between gap-2 min-h-[420px] lg:min-h-0 lg:overflow-hidden px-1 py-1"
        >
          {activeAlert && (
            <div className="w-full max-w-xl mx-auto px-3.5 py-2 rounded-lg border border-amber-400/45 bg-amber-950/40 text-amber-100 text-xs flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium truncate">{activeAlert.title}</div>
                  <div className="text-[11px] text-amber-200/80 truncate">
                    {activeAlert.detail}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activeAlert.joinUrl && (
                  <a
                    href={activeAlert.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-[11px] text-amber-100 hover:bg-amber-400/30"
                  >
                    <span>Join</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => integrations.dismissAlert(activeAlert.id)}
                  aria-label="Dismiss alert"
                  className="p-0.5 text-amber-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden">
            <AudioOrb
              connectionState={connectionState}
              isCommandBusy={isCommandBusy}
              wakeWordEnabled={wakeWordEnabled}
              wakeWordListening={wakeWordListening}
              wakeWordHeard={wakeWordHeard}
              getAudioAnalysers={getAudioAnalysers}
              onToggleVoice={() => void toggleVoiceSession()}
            />

            {visionMode !== "off" && visionStream && (
              <div className="mt-2 xl:mt-0 xl:absolute xl:top-1 xl:right-1 z-10">
                <VisionPreview
                  visionMode={visionMode}
                  stream={visionStream}
                  lastFrameTimestamp={lastFrameTimestamp}
                  onStop={stopVision}
                />
              </div>
            )}
          </div>

          <LiveCaptionsStrip
            captions={captions}
            onClearMemory={clearMemory}
          />
        </section>

        {/* Right Column: Live Action & Tool Log with Inline Search Source Cards */}
        <aside className="min-h-0 flex flex-col lg:overflow-hidden">
          <ActionLogPanel
            entries={actionLog}
            onClearLog={clearActionLog}
            onOpenDraft={(draft) => setActiveDraft(draft)}
          />
        </aside>
      </main>

      <CommandDock
        connectionState={connectionState}
        micActive={micActive}
        wakeWordEnabled={wakeWordEnabled}
        wakeWordSupported={wakeWordSupported}
        visionMode={visionMode}
        isCommandBusy={isCommandBusy}
        onToggleVoice={() => void toggleVoiceSession()}
        onToggleWakeWord={toggleWakeWord}
        onEnterStandby={() => void enterStandbyMode(true)}
        onOpenProtocols={() => setProtocolsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleCamera={toggleCamera}
        onToggleScreen={toggleScreenShare}
        onSendCommand={(text) => void sendTextCommand(text)}
      />

      <DraftMessageModal
        draft={activeDraft}
        onClose={() => setActiveDraft(null)}
      />

      <PermissionNoticeModal
        prompt={permissionPrompt}
        onConfirm={() => void confirmPermissionPrompt()}
        onDismiss={dismissPermissionPrompt}
      />

      <VoiceProtocolsModal
        isOpen={protocolsOpen}
        protocols={protocols}
        onClose={() => setProtocolsOpen(false)}
        onUpdateProtocols={setProtocols}
        onResetProtocols={resetProtocols}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={integrations.settings}
        onUpdateSettings={integrations.updateSettings}
        serverConfig={integrations.serverConfig}
        googleUser={integrations.googleUser}
        googleConnected={integrations.googleConnected}
        googleBusy={integrations.googleBusy}
        onSignInGoogle={integrations.signInGoogle}
        onSignOutGoogle={integrations.signOutGoogle}
        msAccount={integrations.msAccount}
        msBusy={integrations.msBusy}
        onConnectMicrosoft={integrations.connectMicrosoft}
        onDisconnectMicrosoft={integrations.disconnectMicrosoft}
        recentEmails={integrations.recentEmails}
        emailSummaryText={integrations.emailSummaryText}
        emailBusy={integrations.emailBusy}
        onRefreshEmails={() => integrations.refreshEmails(false)}
        onSummarizeEmails={integrations.summarizeEmails}
        calendarEvents={integrations.calendarEvents}
        externalTasks={integrations.externalTasks}
        scheduleBusy={integrations.scheduleBusy}
        onRefreshSchedule={() => integrations.refreshSchedule(false)}
        captionsCount={captions.length}
        actionLogCount={actionLog.length}
        tasksCount={tasks.length}
        onClearMemory={clearMemory}
        onClearActionLog={clearActionLog}
        onClearTasks={clearTasks}
        onFactoryReset={handleFactoryReset}
      />
    </div>
  );
}
