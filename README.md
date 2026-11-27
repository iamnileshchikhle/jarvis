# J.A.R.V.I.S. — Real-Time AI Desktop HUD Assistant

A full-stack, real-time AI desktop concierge inspired by an obsidian-and-cyan tactical HUD. Powered by React, Express, WebSockets, and the Gemini Live API for low-latency two-way audio and live visual assistance, with optional multi-provider text routing (OpenAI / ChatGPT and Anthropic Claude), Gmail inbox summaries and arrival alerts, and Google & Microsoft calendar/task monitoring.

---

## Core Capabilities

- **Real-Time Two-Way Voice & Audio-Reactive Orb**
  - Low-latency bidirectional audio streaming (`16 kHz` PCM mic input, `24 kHz` PCM audio playback) with natural voice interruption (barge-in).
  - Central canvas-rendered cyan HUD orb driven by live Web Audio API frequency analysers for both user input and JARVIS responses.
- **Silent Standby Mode & Trained Voice Commands**
  - Say **"Standby JARVIS"** (or click **Standby JARVIS**) to silence JARVIS into standby mode where ambient conversation is ignored until you say **"JARVIS Activate"** (or another activation phrase).
  - Open **Train Commands** to customize activation phrases, standby phrases, and custom voice macros (e.g., *"House Party Protocol"*, *"Morning Briefing"*).
- **Live Camera & Screen Vision**
  - Toggle webcam or screen sharing (`1 FPS` JPEG stream) so JARVIS can see your workspace and answer visual questions in real time.
- **Function Calling & Live Action Log**
  - Every tool invocation appears in the right-hand **Action & Tool Log**:
    - `get_system_status()` — Live browser/workstation telemetry (CPU load, cores, memory, real RTT latency, active subsystems).
    - `manage_tasks(action, task_title)` — Adds, completes, removes, or lists items in the **Active Directives** panel.
    - `web_lookup(query)` — Uses Google Search grounding to answer live questions and display inline source cards.
    - `draft_message(recipient, subject, body)` — Opens a clean message preview modal for editing, copying, or opening in your mail client.
    - `get_email_summary()` — Reads and summarizes connected Gmail messages.
    - `get_calendar_schedule()` — Checks upcoming meetings and tasks across Google Calendar, Google Tasks, and Microsoft Calendar / To Do.
    - `set_assistant_mode(mode)` — Controls standby, camera, screen share, log clearing, and conversation memory reset.
- **Multi-AI Engine Routing**
  - Real-time voice runs on **Google Gemini Live**.
  - Text commands and HUD tools can route to **Google Gemini**, **OpenAI (ChatGPT)**, or **Anthropic Claude** via server-side environment secrets in **Settings → AI Engines**.
- **Email & Calendar Alerts**
  - **Gmail:** Sign in with Google in **Settings → Email Alerts** for AI inbox summaries and automatic new-email arrival alerts.
  - **Google Calendar & Google Tasks:** Monitors upcoming meetings (configurable lead time) and due tasks.
  - **Microsoft Calendar & Microsoft To Do:** Optional Microsoft Graph OAuth connection for Outlook meetings and To Do tasks.
- **Memory & Local Persistence**
  - Active Directives, Action Log, voice protocols, and HUD settings persist locally in `localStorage`.
  - Click **Clear Memory** on the conversation feed, use **Settings → Memory**, or say *"clear memory"* to wipe conversation context and start fresh.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Web Audio API
- **Backend:** Node.js, Express, `ws` WebSockets, `@google/genai`
- **Auth & Integrations:** Firebase Auth (`GoogleAuthProvider` for Gmail, Google Calendar, and Google Tasks) & Microsoft Identity Platform v2.0 (Microsoft Graph)

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and populate the required keys (in Google AI Studio, configure these in **Settings → Secrets**):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Powers Gemini Live voice, transcription, vision, text commands, and Google Search grounding |
| `APP_URL` | Recommended | Base URL of the hosted app (used for OAuth redirect URIs) |
| `OPENAI_API_KEY` | Optional | Enables OpenAI / ChatGPT (`gpt-4o-mini`, `gpt-4o`, `o3-mini`) in **Settings → AI Engines** |
| `ANTHROPIC_API_KEY` | Optional | Enables Anthropic Claude (`claude-sonnet-4-20250514`, `claude-3-5-haiku-latest`) in **Settings → AI Engines** |
| `MICROSOFT_CLIENT_ID` | Optional | Azure App Registration Client ID for Microsoft Calendar & To Do |
| `MICROSOFT_CLIENT_SECRET` | Optional | Azure App Registration Client Secret for Microsoft Calendar & To Do |

> **Security Note:** All API keys and OAuth client secrets remain strictly on the server. Browser sign-in tokens for Google Workspace and Microsoft Graph are kept in memory only and are never written to `localStorage` or `sessionStorage`.

### 3. Run in Development

```bash
npm run dev
```

The Express + Vite server listens on `http://localhost:3000`.

### 4. Production Build & Start

```bash
npm run build
npm start
```

### 5. Type Check

```bash
npm run lint
```

---

## Optional Microsoft Calendar Setup

1. Create an App Registration in the [Azure Portal](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade).
2. Add a Web redirect URI pointing to `<YOUR_APP_URL>/auth/microsoft/callback`.
3. Enable delegated permissions: `User.Read`, `Calendars.Read`, `Tasks.Read`, `offline_access`.
4. Add `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` to your environment secrets, then open **Settings → Calendars & Tasks** and click **Connect Microsoft Calendar**.

---

## Project Structure

```text
├── server.ts                       # Express HTTP + WebSocket server (/api/live, /api/wake, /api/*)
├── server/
│   ├── jarvisTools.ts              # Gemini clients, system persona, and function-calling tools
│   ├── aiProviders.ts              # Multi-AI provider router (Gemini, OpenAI, Claude)
│   └── integrations.ts             # Gmail, Google Calendar/Tasks & Microsoft Graph helpers
├── src/
│   ├── App.tsx                     # Main 3-column viewport-bounded tactical HUD layout
│   ├── types.ts                    # Shared TypeScript interfaces
│   ├── hooks/
│   │   ├── useJarvisSession.ts     # Live audio/video WS, standby wake listener, directives & memory
│   │   └── useJarvisIntegrations.ts# Settings, Google/Microsoft auth, email & calendar alert polling
│   ├── utils/
│   │   ├── audioUtils.ts           # 16kHz mic capture & 24kHz PCM playback engines
│   │   ├── wakeWordEngine.ts       # Standby sensor & custom voice protocol matcher
│   │   └── googleWorkspace.ts      # Firebase Auth Google Workspace sign-in (in-memory token cache)
│   └── components/
│       ├── TopHudBar.tsx           # Status header, RTT latency, live clock & Settings button
│       ├── AudioOrb.tsx            # Canvas audio-reactive central cyan orb
│       ├── LiveCaptionsStrip.tsx   # Scrollable conversation feed with Clear Memory control
│       ├── ActiveDirectivesPanel.tsx# Local task directive manager
│       ├── SystemTelemetryPanel.tsx# Live CPU, memory, network RTT & subsystem gauges
│       ├── ActionLogPanel.tsx      # Real-time tool execution log & grounded source cards
│       ├── CommandDock.tsx         # Quick actions, voice/vision toggles & command input bar
│       ├── SettingsModal.tsx       # AI Engines, Email Alerts, Calendars & Memory settings
│       ├── VoiceProtocolsModal.tsx # Custom voice activation, standby & macro trainer
│       ├── DraftMessageModal.tsx   # Drafted email preview & copy/mailto actions
│       ├── PermissionNoticeModal.tsx# Mic, camera & screen permission guidance
│       └── VisionPreview.tsx       # Live webcam/screen feed PiP overlay
└── .env.example                    # Environment variable template
```
