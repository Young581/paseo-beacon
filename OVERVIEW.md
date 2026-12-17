# Paseo Beacon

Paseo Beacon tracks agent turns across every provider in Paseo with a project-grouped task dashboard, status lights, workspace row badges, token and API cost estimates, auto-refreshing account quota usage, and per-scenario notification and sound alerts.

## How it works

The server runtime subscribes to Paseo lifecycle hooks (`agent.turn.before`, `agent.turn.after`, `agent.permission.before`, `agent.permission.after`, `agent.create.after`, `agent.close.after`, `agent.archive.after`, `workspace.create.after`, and `workspace.archive.after`) and synchronizes active workspaces and agents through the Paseo SDK. Turn records, unread states, token usage deltas, and cost estimates are stored on the daemon host.

When a turn completes, fails, or waits for approval or an answer, Paseo Beacon updates the dashboard and workspace row badges, sends a native Paseo notification, displays an in-app Paseo toast when the target agent tab is not focused, and emits a live event over a single shared stream so connected desktop, web, and mobile clients can play either a synthesized chime or a user-configured local WAV or MP3 file.

In the client UI, Paseo Beacon aggregates live task status across connected local and remote Paseo hosts, marks tasks read based on active tab focus and real user interaction (click, key press, mouse movement, or wheel scroll), and displays remaining account quotas in both a dedicated Usage tab and compact sidebar footer rows.

For auto-refreshing quotas, the server runtime periodically runs `paseo usage --refresh --json` (and optionally `paseo usage --refresh --json --host <connection>` for online remote hosts registered in `~/.paseo/hosts.json`) on a configurable interval or after a turn completes, then deduplicates matching accounts across devices.

## Setup

Requires Paseo 0.21.5 or newer with plugins enabled on the target daemon. No external collector, Python runtime, or provider hook files are required. The plugin runs on desktop, web, iOS, and Android Paseo clients.

Open **Paseo Beacon** or **Remaining Usage** from the sidebar footer, the Command Center, the `/beacon` slash command, or **Settings > Plugins > Paseo Beacon** to configure language (English or Simplified Chinese), alert triggers, volume, per-scenario audio paths, pricing tiers, custom model prices, and usage auto-refresh intervals.

## Capabilities, data access, and limitations

- Reads workspace, project, agent, permission, and token usage metadata from connected Paseo daemons through the Paseo SDK.
- Reads `~/.paseo/server-id` and `~/.paseo/hosts.json` on the daemon host only to identify the local host and discover configured remote host connections when remote usage refresh is enabled.
- Executes `paseo usage --refresh --json` via Paseo's `execCommand` helper to refresh account quotas from providers already authenticated in Paseo; provider quota requests go to those providers through the Paseo CLI.
- Persists task history and unread state locally in `~/.paseo/plugin-data/paseo-beacon/state-v1.json`.
- Reads local WAV or MP3 files on the daemon host only when explicitly configured by the user in plugin settings.
- Sends no telemetry or task data to third-party servers controlled by this plugin.
- Cost figures are API estimates derived from reported token counts and configured model rates, not billing statements.
- Opening a conversation from a task card focuses the agent tab; jumping directly to a specific historical turn inside Paseo's built-in chat panel is not supported by the current Paseo plugin navigation API.
