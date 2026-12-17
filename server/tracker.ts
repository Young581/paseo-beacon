import type {
  PluginHandlerContext,
  PluginHookAgent,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import { getStrings, resolveLocale } from "../shared/i18n";
import { basenameFromPath, readServiceTier } from "../shared/task-utils";
import type { AlertScenario, PendingPermissionSummary } from "../shared/types";
import type { BeaconStore } from "./store";

type PaseoApi = PluginHandlerContext["paseo"];

interface WorkspaceMeta {
  id: string;
  projectId: string | null;
  projectName: string;
  workspaceName: string;
  cwd: string;
}

export class BeaconTracker {
  private readonly workspaceCache = new Map<string, WorkspaceMeta>();
  private readonly removers: Array<() => void> = [];

  constructor(
    private readonly server: PluginServerContext,
    private readonly store: BeaconStore,
    private readonly onTurnFinished?: () => void,
  ) {}

  registerHooks(): void {
    this.removers.push(
      this.server.addHook("workspace.create.after", async ({ workspace }) => {
        this.workspaceCache.set(workspace.id, {
          id: workspace.id,
          projectId: workspace.projectId,
          projectName: workspace.name || basenameFromPath(workspace.cwd),
          workspaceName: workspace.name || basenameFromPath(workspace.cwd),
          cwd: workspace.cwd,
        });
      }),
    );

    this.removers.push(
      this.server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
        if (this.shouldSkipAgent(agent)) return;
        await this.resolveWorkspaceMeta(paseo, agent.workspaceId, agent.cwd);
      }),
    );

    this.removers.push(
      this.server.addHook("agent.turn.before", async ({ agent, turnId }, { paseo }) => {
        if (this.shouldSkipAgent(agent)) return;
        const ws = await this.resolveWorkspaceMeta(paseo, agent.workspaceId, agent.cwd);
        const snap = await this.fetchAgentDetails(paseo, agent.id);

        if (snap?.lastUsage) {
          this.store.recordUsageBaseline(agent.id, {
            inputTokens: snap.lastUsage.inputTokens ?? 0,
            cachedInputTokens: snap.lastUsage.cachedInputTokens ?? 0,
            outputTokens: snap.lastUsage.outputTokens ?? 0,
            providerCostUsd:
              typeof snap.lastUsage.totalCostUsd === "number" ? snap.lastUsage.totalCostUsd : null,
          });
        }

        this.store.startTurn({
          agentId: agent.id,
          workspaceId: agent.workspaceId,
          projectId: ws.projectId,
          projectName: ws.projectName,
          workspaceName: ws.workspaceName,
          cwd: agent.cwd || ws.cwd,
          provider: snap?.runtimeInfo?.provider || agent.provider,
          model: snap?.runtimeInfo?.model ?? null,
          serviceTier: readServiceTier(snap?.options),
          title: snap?.title ?? agent.title,
          turnId,
        });
      }),
    );

    this.removers.push(
      this.server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
        if (this.shouldSkipAgent(agent)) return;
        const ws = await this.resolveWorkspaceMeta(paseo, agent.workspaceId, agent.cwd);
        const snap = await this.fetchAgentDetails(paseo, agent.id);

        const usage = snap?.lastUsage
          ? this.store.computeTurnUsageDelta(agent.id, {
              inputTokens: snap.lastUsage.inputTokens ?? 0,
              cachedInputTokens: snap.lastUsage.cachedInputTokens ?? 0,
              outputTokens: snap.lastUsage.outputTokens ?? 0,
              providerCostUsd:
                typeof snap.lastUsage.totalCostUsd === "number"
                  ? snap.lastUsage.totalCostUsd
                  : null,
              contextWindowUsedTokens: snap.lastUsage.contextWindowUsedTokens ?? null,
              contextWindowMaxTokens: snap.lastUsage.contextWindowMaxTokens ?? null,
            })
          : null;

        const state =
          outcome.kind === "completed"
            ? "completed"
            : outcome.kind === "failed"
              ? "failed"
              : "cancelled";

        const errorMessage =
          outcome.kind === "failed"
            ? outcome.error.message
            : outcome.kind === "canceled"
              ? outcome.reason
              : null;

        const settings = this.store.getSettings();
        const shouldMarkUnread =
          !settings.paused &&
          ((state === "completed" && settings.notifyOnDone) ||
            (state === "failed" && settings.notifyOnFailed));

        const task = this.store.finishTurn({
          agentId: agent.id,
          workspaceId: agent.workspaceId,
          projectId: ws.projectId,
          projectName: ws.projectName,
          workspaceName: ws.workspaceName,
          cwd: agent.cwd || ws.cwd,
          provider: snap?.runtimeInfo?.provider || agent.provider,
          model: snap?.runtimeInfo?.model ?? null,
          serviceTier: readServiceTier(snap?.options),
          title: snap?.title ?? agent.title,
          turnId,
          state,
          errorMessage,
          usage,
          markUnread: shouldMarkUnread,
        });

        if (state === "completed") {
          await this.dispatchAlert({
            scenario: "done",
            agentId: agent.id,
            taskKey: task.key,
            projectName: task.projectName,
            chatTitle: task.title,
            provider: task.provider,
            detail: null,
          });
        } else if (state === "failed") {
          await this.dispatchAlert({
            scenario: "failed",
            agentId: agent.id,
            taskKey: task.key,
            projectName: task.projectName,
            chatTitle: task.title,
            provider: task.provider,
            detail: errorMessage,
          });
        }

        this.onTurnFinished?.();
      }),
    );

    this.removers.push(
      this.server.addHook("agent.permission.before", async ({ agent, request }, { paseo }) => {
        if (this.shouldSkipAgent(agent)) return;
        const ws = await this.resolveWorkspaceMeta(paseo, agent.workspaceId, agent.cwd);
        const snap = await this.fetchAgentDetails(paseo, agent.id);
        const isQuestion = request.kind === "question";
        const state = isQuestion ? "waiting_input" : "waiting_approval";
        const scenario: AlertScenario = isQuestion ? "question" : "approval";

        const permission: PendingPermissionSummary = {
          requestId: request.id,
          kind: request.kind,
          name: request.name,
          title: request.title ?? null,
          description: request.description ?? null,
          requestedAt: Date.now(),
        };

        const settings = this.store.getSettings();
        const shouldMarkUnread =
          !settings.paused &&
          (isQuestion ? settings.notifyOnQuestion : settings.notifyOnApproval);

        const task = this.store.setPendingPermission({
          agentId: agent.id,
          workspaceId: agent.workspaceId,
          projectId: ws.projectId,
          projectName: ws.projectName,
          workspaceName: ws.workspaceName,
          cwd: agent.cwd || ws.cwd,
          provider: snap?.runtimeInfo?.provider || agent.provider,
          model: snap?.runtimeInfo?.model ?? null,
          title: snap?.title ?? agent.title,
          permission,
          state,
          markUnread: shouldMarkUnread,
        });

        await this.dispatchAlert({
          scenario,
          agentId: agent.id,
          taskKey: task.key,
          projectName: task.projectName,
          chatTitle: task.title,
          provider: task.provider,
          detail: request.title || request.description || request.name,
        });
      }),
    );

    this.removers.push(
      this.server.addHook("agent.permission.after", async ({ agent, requestId }) => {
        if (this.shouldSkipAgent(agent)) return;
        this.store.clearPendingPermission(agent.id, requestId);
      }),
    );

    this.removers.push(
      this.server.addHook("agent.close.after", async ({ agent }) => {
        this.store.markAgentClosed(agent.id);
      }),
    );

    this.removers.push(
      this.server.addHook("agent.archive.after", async ({ agent }) => {
        this.store.markAgentClosed(agent.id);
      }),
    );
  }

  async syncFromDaemon(paseo: PaseoApi): Promise<void> {
    try {
      const wsResult = await paseo.workspaces.list();
      for (const ws of wsResult.entries) {
        const wsDir = ws.workspaceDirectory;
        this.workspaceCache.set(ws.id, {
          id: ws.id,
          projectId: ws.projectId ?? null,
          projectName: ws.projectDisplayName || ws.title || ws.name || basenameFromPath(wsDir),
          workspaceName: ws.title || ws.name || basenameFromPath(wsDir),
          cwd: wsDir,
        });
      }
    } catch (error) {
      console.error("[paseo-beacon] failed to list workspaces during sync:", error);
    }

    try {
      const agentsResult = await paseo.agents.list();
      const settings = this.store.getSettings();
      for (const entry of agentsResult.entries) {
        const agent = entry.agent;
        if (agent.background && !settings.includeBackgroundAgents) continue;
        if (agent.archivedAt) continue;

        const ws = this.workspaceCache.get(agent.workspaceId ?? "") ?? {
          id: agent.workspaceId ?? "",
          projectId: entry.project?.projectKey ?? null,
          projectName: entry.project?.projectName || basenameFromPath(agent.cwd),
          workspaceName: entry.project?.workspaceName || basenameFromPath(agent.cwd),
          cwd: agent.cwd,
        };

        const firstPending = agent.pendingPermissions?.[0];
        const pendingPermission: PendingPermissionSummary | null = firstPending
          ? {
              requestId: firstPending.id,
              kind: firstPending.kind,
              name: firstPending.name,
              title: firstPending.title ?? null,
              description: firstPending.description ?? null,
              requestedAt: Date.now(),
            }
          : null;

        const lastUsage = agent.lastUsage;
        if (lastUsage) {
          this.store.recordUsageBaseline(agent.id, {
            inputTokens: lastUsage.inputTokens ?? 0,
            cachedInputTokens: lastUsage.cachedInputTokens ?? 0,
            outputTokens: lastUsage.outputTokens ?? 0,
            providerCostUsd:
              typeof lastUsage.totalCostUsd === "number" ? lastUsage.totalCostUsd : null,
          });
        }

        const usage =
          lastUsage && ((lastUsage.inputTokens ?? 0) > 0 || (lastUsage.outputTokens ?? 0) > 0)
            ? {
                inputTokens: lastUsage.inputTokens ?? 0,
                cachedInputTokens: lastUsage.cachedInputTokens ?? 0,
                cacheWriteTokens: 0,
                outputTokens: lastUsage.outputTokens ?? 0,
                providerCostUsd:
                  typeof lastUsage.totalCostUsd === "number" ? lastUsage.totalCostUsd : null,
                contextWindowUsedTokens: lastUsage.contextWindowUsedTokens ?? null,
                contextWindowMaxTokens: lastUsage.contextWindowMaxTokens ?? null,
                complete: false,
              }
            : null;

        const updatedAtMs =
          Date.parse(agent.updatedAt || agent.lastUserMessageAt || "") || Date.now();

        this.store.syncAgentSnapshot({
          agentId: agent.id,
          workspaceId: agent.workspaceId ?? null,
          projectId: ws.projectId,
          projectName: ws.projectName,
          workspaceName: ws.workspaceName,
          cwd: agent.cwd,
          provider: agent.runtimeInfo?.provider || agent.provider,
          model: agent.runtimeInfo?.model ?? null,
          serviceTier: readServiceTier(agent.options),
          title: agent.title ?? null,
          status: agent.status,
          updatedAtMs,
          pendingPermission,
          usage,
          errorMessage: agent.lastError ?? null,
        });
      }
      this.store.emitSnapshot();
    } catch (error) {
      console.error("[paseo-beacon] failed to list agents during sync:", error);
    }
  }

  async triggerTestAlert(input: {
    scenario: AlertScenario;
    withNotification: boolean;
    withSound: boolean;
  }): Promise<{
    ok: boolean;
    notificationStatus: "sent" | "suppressed" | "deduplicated" | "rate_limited" | "skipped" | "error";
    error: string | null;
  }> {
    const settings = this.store.getSettings();
    const strings = getStrings(resolveLocale(settings.language));
    const scenarioLabel = strings.scenarioLabels[input.scenario];
    const testTask = this.store.addTestRecord(input.scenario, `${strings.brand} · ${scenarioLabel}`);

    if (input.withSound) {
      this.store.broadcastSound(input.scenario, testTask.key);
    }

    if (!input.withNotification) {
      return { ok: true, notificationStatus: "skipped", error: null };
    }

    const title = `${strings.brand} · ${scenarioLabel}`;
    const body = strings.dashboardSubtitle;

    try {
      const result = await this.server.notifications.send({
        title,
        body,
        open: { type: "screen", screenId: "dashboard" },
        data: { test: true, scenario: input.scenario, taskKey: testTask.key },
      });
      if (settings.inAppToastEnabled) {
        this.store.broadcastAlertToast({
          scenario: input.scenario,
          title,
          body,
          taskKey: testTask.key,
          agentId: null,
        });
      }
      return { ok: true, notificationStatus: result.status, error: null };
    } catch (error) {
      if (settings.inAppToastEnabled) {
        this.store.broadcastAlertToast({
          scenario: input.scenario,
          title,
          body,
          taskKey: testTask.key,
          agentId: null,
        });
      }
      return {
        ok: false,
        notificationStatus: "error",
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  dispose(): void {
    for (const remove of this.removers) {
      try {
        remove();
      } catch {
        // Ignore cleanup errors.
      }
    }
    this.removers.length = 0;
  }

  private shouldSkipAgent(agent: PluginHookAgent): boolean {
    if (agent.background && !this.store.getSettings().includeBackgroundAgents) {
      return true;
    }
    return false;
  }

  private async resolveWorkspaceMeta(
    paseo: PaseoApi,
    workspaceId: string | null,
    cwd: string,
  ): Promise<WorkspaceMeta> {
    if (workspaceId) {
      const cached = this.workspaceCache.get(workspaceId);
      if (cached) return cached;
      try {
        const ws = await paseo.workspaces.ref(workspaceId).refresh();
        if (ws) {
          const wsDir = ws.workspaceDirectory;
          const meta: WorkspaceMeta = {
            id: ws.id,
            projectId: ws.projectId ?? null,
            projectName: ws.projectDisplayName || ws.title || ws.name || basenameFromPath(wsDir),
            workspaceName: ws.title || ws.name || basenameFromPath(wsDir),
            cwd: wsDir,
          };
          this.workspaceCache.set(ws.id, meta);
          return meta;
        }
      } catch {
        // Fall through to cwd-based metadata.
      }
    }
    return {
      id: workspaceId ?? "",
      projectId: null,
      projectName: basenameFromPath(cwd),
      workspaceName: basenameFromPath(cwd),
      cwd,
    };
  }

  private async fetchAgentDetails(paseo: PaseoApi, agentId: string) {
    try {
      const result = await paseo.agents.ref(agentId).refresh();
      return result?.agent ?? null;
    } catch {
      return null;
    }
  }

  private async dispatchAlert(input: {
    scenario: Exclude<AlertScenario, "test">;
    agentId: string;
    taskKey: string;
    projectName: string;
    chatTitle: string;
    provider: string;
    detail: string | null;
  }): Promise<void> {
    const settings = this.store.getSettings();
    if (settings.paused) return;

    const scenarioNotifyAllowed =
      (input.scenario === "done" && settings.notifyOnDone) ||
      (input.scenario === "question" && settings.notifyOnQuestion) ||
      (input.scenario === "approval" && settings.notifyOnApproval) ||
      (input.scenario === "failed" && settings.notifyOnFailed);

    const osNotifyEnabled = settings.notificationsEnabled && scenarioNotifyAllowed;
    const toastEnabled = settings.inAppToastEnabled && scenarioNotifyAllowed;

    const soundEnabled =
      settings.soundEnabled &&
      settings.soundVolume > 0 &&
      ((input.scenario === "done" && settings.soundOnDone) ||
        (input.scenario === "question" && settings.soundOnQuestion) ||
        (input.scenario === "approval" && settings.soundOnApproval) ||
        (input.scenario === "failed" && settings.soundOnFailed));

    if (soundEnabled) {
      this.store.broadcastSound(input.scenario, input.taskKey);
    }

    if (!osNotifyEnabled && !toastEnabled) return;

    const strings = getStrings(resolveLocale(settings.language));
    const scenarioLabel = strings.scenarioLabels[input.scenario];
    const title = `${input.projectName} · ${scenarioLabel}`;
    const chatPart = input.chatTitle || strings.unnamedChat;
    const body = input.detail
      ? `${chatPart} (${input.provider}) — ${input.detail}`
      : `${chatPart} (${input.provider})`;

    let suppressed = false;
    if (osNotifyEnabled) {
      try {
        const res = await this.server.notifications.send({
          title,
          body,
          key: `beacon:${input.scenario}:${input.taskKey}`.slice(0, 128),
          open: { type: "agent", agentId: input.agentId },
          data: {
            agentId: input.agentId,
            taskKey: input.taskKey,
            scenario: input.scenario,
          },
        });
        suppressed = res.status === "suppressed";
        if (res.status === "rate_limited") {
          console.warn(`[paseo-beacon] notification rate-limited for ${input.agentId}`);
        }
      } catch (error) {
        console.error(
          "[paseo-beacon] failed to send OS notification (falling back to in-app toast):",
          error,
        );
      }
    }

    // Emit an in-app toast when enabled (unless OS notification reported the user is focused on the tab).
    if (toastEnabled && !suppressed) {
      this.store.broadcastAlertToast({
        scenario: input.scenario,
        title,
        body,
        taskKey: input.taskKey,
        agentId: input.agentId,
      });
    }
  }
}
