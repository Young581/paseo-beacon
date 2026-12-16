import {
  type PluginHostSummary,
  getPaseoClient,
  useHosts,
} from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { estimateTaskCost } from "../shared/pricing";
import type { BeaconSettingsValues } from "../shared/settings";
import {
  basenameFromPath,
  computeUsageTotals,
  readServiceTier,
  sortProjectTasks,
} from "../shared/task-utils";
import {
  type BeaconSnapshot,
  type BeaconTask,
  type ConversationSummary,
  type PendingPermissionSummary,
  type ProjectGroup,
  type TaskState,
  isTaskActive,
  isTaskBlocked,
} from "../shared/types";
import { useBeaconSettings, useBeaconSnapshot } from "./use-beacon";

export const REMOTE_HOSTS_QUERY_KEY = ["paseo-beacon", "remote-hosts"] as const;

// Shared in-memory overlay for remote host read/delete state within the app session.
const remoteReadWatermarks = new Map<string, number>();
const remoteDeletedKeys = new Set<string>();
const overlayListeners = new Set<() => void>();

function notifyOverlay(): void {
  for (const listener of overlayListeners) {
    listener();
  }
}

export function markRemoteTasksRead(keys: string[], updatedAtMap?: Map<string, number>): void {
  const now = Date.now();
  for (const key of keys) {
    const ts = updatedAtMap?.get(key) ?? now;
    const prev = remoteReadWatermarks.get(key) ?? 0;
    if (ts >= prev) {
      remoteReadWatermarks.set(key, Math.max(ts, now));
    }
  }
  notifyOverlay();
}

export function deleteRemoteTasks(keys: string[]): void {
  for (const key of keys) {
    remoteDeletedKeys.add(key);
  }
  notifyOverlay();
}

interface RemoteHostProjectFetchResult {
  hostId: string;
  hostLabel: string;
  projects: ProjectGroup[];
}

async function fetchRemoteHostProjects(
  remote: PluginHostSummary,
  settings: BeaconSettingsValues,
): Promise<RemoteHostProjectFetchResult> {
  const api = getPaseoClient(remote.serverId);

  const wsMap = new Map<
    string,
    {
      id: string;
      projectId: string | null;
      projectName: string;
      workspaceName: string;
      cwd: string;
    }
  >();

  try {
    const wsRes = await api.workspaces.list();
    for (const ws of wsRes.entries) {
      const wsDir = ws.workspaceDirectory;
      wsMap.set(ws.id, {
        id: ws.id,
        projectId: ws.projectId ?? null,
        projectName: ws.projectDisplayName || ws.title || ws.name || basenameFromPath(wsDir),
        workspaceName: ws.title || ws.name || basenameFromPath(wsDir),
        cwd: wsDir,
      });
    }
  } catch {
    // Continue with agent-derived workspace metadata.
  }

  const agentsRes = await api.agents.list();
  const tasksByProject = new Map<string, BeaconTask[]>();

  for (const entry of agentsRes.entries) {
    const agent = entry.agent;
    if (agent.background && !settings.includeBackgroundAgents) continue;
    if (agent.archivedAt) continue;

    const ws = wsMap.get(agent.workspaceId ?? "") ?? {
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

    const state: TaskState = pendingPermission
      ? pendingPermission.kind === "question"
        ? "waiting_input"
        : "waiting_approval"
      : agent.status === "running" || agent.status === "initializing"
        ? "running"
        : agent.status === "error"
          ? "failed"
          : "completed";

    const updatedAt =
      Date.parse(agent.updatedAt || agent.lastUserMessageAt || agent.createdAt || "") ||
      Date.now();
    const startedAt = Date.parse(agent.createdAt || "") || updatedAt;

    const lastUsage = agent.lastUsage;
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

    const model = agent.runtimeInfo?.model ?? agent.model ?? null;
    const serviceTier = readServiceTier(agent.options);
    const cost = estimateTaskCost(usage, model, serviceTier, settings);

    const key = `remote:${remote.serverId}:${agent.id}`;
    if (remoteDeletedKeys.has(key)) continue;

    const readWatermark = remoteReadWatermarks.get(key) ?? 0;
    const rawNeedsAttention = Boolean(agent.requiresAttention) || isTaskBlocked(state);
    const unread = rawNeedsAttention && updatedAt > readWatermark;

    const task: BeaconTask = {
      key,
      hostId: remote.serverId,
      hostLabel: remote.label,
      agentId: agent.id,
      workspaceId: agent.workspaceId ?? null,
      projectId: ws.projectId,
      projectName: ws.projectName,
      workspaceName: ws.workspaceName,
      cwd: agent.cwd || ws.cwd,
      provider: agent.runtimeInfo?.provider || agent.provider,
      model,
      serviceTier,
      title: agent.title || ws.workspaceName || "",
      turnId: null,
      turnNumber: 1,
      state,
      unread,
      startedAt,
      updatedAt,
      finishedAt: isTaskActive(state) ? null : updatedAt,
      errorMessage: agent.lastError ?? null,
      pendingPermission,
      usage,
      estimatedCostUsd: cost.amount,
      costSource: cost.source,
      costReason: cost.reason,
      isTest: false,
    };

    const projKey = `${remote.serverId}::${ws.projectId || ws.cwd || ws.projectName}`;
    const list = tasksByProject.get(projKey) ?? [];
    list.push(task);
    tasksByProject.set(projKey, list);
  }

  const projects: ProjectGroup[] = [];
  for (const [projKey, tasks] of tasksByProject.entries()) {
    sortProjectTasks(tasks);

    const conversations: ConversationSummary[] = tasks.map((t) => ({
      agentId: t.agentId,
      workspaceId: t.workspaceId,
      workspaceName: t.workspaceName,
      title: t.title,
      provider: t.provider,
      model: t.model,
      roundCount: 1,
      unread: t.unread,
      active: isTaskActive(t.state),
      latestState: t.state,
      updatedAt: t.updatedAt,
    }));

    const sample = tasks[0];
    const runningCount = tasks.filter((t) => t.state === "running").length;
    const blockedCount = tasks.filter((t) => isTaskBlocked(t.state)).length;
    const unreadCount = tasks.filter((t) => t.unread).length;

    projects.push({
      id: `remote-proj-${projKey}`,
      hostId: remote.serverId,
      hostLabel: remote.label,
      projectId: sample.projectId,
      workspaceId: sample.workspaceId,
      title: sample.projectName,
      subtitle: sample.cwd,
      cwd: sample.cwd,
      isTest: false,
      active: runningCount > 0 || blockedCount > 0,
      unread: unreadCount > 0,
      unreadCount,
      runningCount,
      blockedCount,
      totals: computeUsageTotals(tasks),
      conversations,
      tasks,
    });
  }

  return {
    hostId: remote.serverId,
    hostLabel: remote.label,
    projects,
  };
}

export interface HostSummaryItem {
  serverId: string;
  label: string;
  status: PluginHostSummary["status"];
  isLocal: boolean;
  taskCount: number;
  activeCount: number;
}

export function useFleetBeacon(localHost: { id: string; label: string }, options?: { live?: boolean }) {
  const queryClient = useQueryClient();
  const allHosts = useHosts();
  const { settings } = useBeaconSettings();
  const local = useBeaconSnapshot(options);

  const [overlayVersion, setOverlayVersion] = useState(0);
  useEffect(() => {
    const listener = () => setOverlayVersion((v) => v + 1);
    overlayListeners.add(listener);
    return () => {
      overlayListeners.delete(listener);
    };
  }, []);

  const remoteOnlineHosts = useMemo(
    () =>
      allHosts.filter(
        (h) => h.serverId !== localHost.id && h.status === "online",
      ),
    [allHosts, localHost.id],
  );

  const remoteKey = useMemo(
    () =>
      remoteOnlineHosts
        .map((h) => h.serverId)
        .sort()
        .join(","),
    [remoteOnlineHosts],
  );

  const remoteQuery = useQuery<RemoteHostProjectFetchResult[]>({
    queryKey: [
      ...REMOTE_HOSTS_QUERY_KEY,
      remoteKey,
      settings.includeBackgroundAgents,
      settings.pricingContext,
      settings.pricingTier,
      settings.modelPricesJson,
    ],
    enabled: remoteOnlineHosts.length > 0,
    staleTime: 6_000,
    refetchInterval: 8_000,
    queryFn: async () => {
      const settled = await Promise.allSettled(
        remoteOnlineHosts.map((remote) => fetchRemoteHostProjects(remote, settings)),
      );
      const results: RemoteHostProjectFetchResult[] = [];
      for (const item of settled) {
        if (item.status === "fulfilled") {
          results.push(item.value);
        }
      }
      return results;
    },
  });

  // Subscribe to remote agent updates so remote state transitions refresh promptly.
  useEffect(() => {
    if (options?.live === false || remoteOnlineHosts.length === 0) return;
    const unsubs: Array<() => void> = [];
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerRefresh = () => {
      if (debounceTimer) return;
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void queryClient.invalidateQueries({ queryKey: REMOTE_HOSTS_QUERY_KEY });
      }, 400);
    };

    for (const remote of remoteOnlineHosts) {
      try {
        const api = getPaseoClient(remote.serverId);
        const unsub = api.agents.subscribe(() => {
          triggerRefresh();
        });
        unsubs.push(unsub);
      } catch {
        // Host may have briefly disconnected; query retry handles recovery.
      }
    }

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const unsub of unsubs) {
        try {
          unsub();
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, [options?.live, queryClient, remoteOnlineHosts]);

  const refreshRemoteHosts = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: REMOTE_HOSTS_QUERY_KEY });
  }, [queryClient]);

  const merged = useMemo(() => {
    const localSnapshot = local.snapshot;
    const localProjects: ProjectGroup[] = (localSnapshot?.projects ?? []).map((proj) => ({
      ...proj,
      hostId: proj.hostId ?? localHost.id,
      hostLabel: proj.hostLabel ?? localHost.label,
      tasks: proj.tasks.map((t) => ({
        ...t,
        hostId: t.hostId ?? localHost.id,
        hostLabel: t.hostLabel ?? localHost.label,
      })),
    }));

    // Re-apply overlay to remote projects so markRead / delete updates immediately.
    const remoteProjects: ProjectGroup[] = [];
    for (const hostResult of remoteQuery.data ?? []) {
      for (const proj of hostResult.projects) {
        const tasks = proj.tasks
          .filter((t) => !remoteDeletedKeys.has(t.key))
          .map((t) => {
            const wm = remoteReadWatermarks.get(t.key) ?? 0;
            const unread = t.unread && t.updatedAt > wm;
            return { ...t, unread };
          });
        if (tasks.length === 0) continue;
        const runningCount = tasks.filter((t) => t.state === "running").length;
        const blockedCount = tasks.filter((t) => isTaskBlocked(t.state)).length;
        const unreadCount = tasks.filter((t) => t.unread).length;
        remoteProjects.push({
          ...proj,
          tasks,
          runningCount,
          blockedCount,
          unreadCount,
          active: runningCount > 0 || blockedCount > 0,
          unread: unreadCount > 0,
          totals: computeUsageTotals(tasks),
          conversations: proj.conversations
            .filter((c) => tasks.some((t) => t.agentId === c.agentId))
            .map((c) => {
              const task = tasks.find((t) => t.agentId === c.agentId);
              return task ? { ...c, unread: task.unread } : c;
            }),
        });
      }
    }

    const projects = [...localProjects, ...remoteProjects].sort(
      (a, b) =>
        Number(a.isTest) - Number(b.isTest) ||
        Number(b.active) - Number(a.active) ||
        Number(b.unread) - Number(a.unread) ||
        (b.tasks[0]?.updatedAt ?? 0) - (a.tasks[0]?.updatedAt ?? 0) ||
        a.title.localeCompare(b.title),
    );

    const realProjects = projects.filter((p) => !p.isTest);
    const realTasks = realProjects.flatMap((p) => p.tasks);

    const providerCounts = new Map<string, { count: number; active: number }>();
    for (const task of realTasks) {
      const entry = providerCounts.get(task.provider) ?? { count: 0, active: 0 };
      entry.count++;
      if (isTaskActive(task.state)) entry.active++;
      providerCounts.set(task.provider, entry);
    }

    const providers = [...providerCounts.entries()]
      .map(([provider, counts]) => ({ provider, ...counts }))
      .sort((a, b) => b.active - a.active || b.count - a.count || a.provider.localeCompare(b.provider));

    const hostSummaries: HostSummaryItem[] = allHosts.map((h) => {
      const hostTasks = realTasks.filter((t) => t.hostId === h.serverId);
      return {
        serverId: h.serverId,
        label: h.label,
        status: h.status,
        isLocal: h.serverId === localHost.id,
        taskCount: hostTasks.length,
        activeCount: hostTasks.filter((t) => isTaskActive(t.state)).length,
      };
    });

    if (!hostSummaries.some((h) => h.serverId === localHost.id)) {
      const localTasks = realTasks.filter((t) => t.hostId === localHost.id);
      hostSummaries.unshift({
        serverId: localHost.id,
        label: localHost.label,
        status: "online",
        isLocal: true,
        taskCount: localTasks.length,
        activeCount: localTasks.filter((t) => isTaskActive(t.state)).length,
      });
    }

    const mergedWorkspaceBadges = { ...(localSnapshot?.workspaceBadges ?? {}) };
    for (const task of remoteProjects.flatMap((p) => p.tasks)) {
      if (!task.workspaceId) continue;
      let summary = mergedWorkspaceBadges[task.workspaceId];
      if (!summary) {
        summary = {
          workspaceId: task.workspaceId,
          state: task.state,
          runningCount: 0,
          blockedCount: 0,
          approvalCount: 0,
          questionCount: 0,
          unreadCount: 0,
          failedCount: 0,
          updatedAt: task.updatedAt,
        };
        mergedWorkspaceBadges[task.workspaceId] = summary;
      }
      if (task.state === "running") summary.runningCount++;
      if (task.state === "waiting_approval") {
        summary.blockedCount++;
        summary.approvalCount++;
      }
      if (task.state === "waiting_input") {
        summary.blockedCount++;
        summary.questionCount++;
      }
      if (task.state === "failed") summary.failedCount++;
      if (task.unread) summary.unreadCount++;
      if (task.updatedAt > summary.updatedAt) summary.updatedAt = task.updatedAt;
    }

    const snapshot: BeaconSnapshot | null =
      localSnapshot || remoteProjects.length > 0
        ? {
            revision: (localSnapshot?.revision ?? 0) + overlayVersion,
            updatedAt: localSnapshot?.updatedAt ?? 0,
            paused: localSnapshot?.paused ?? settings.paused,
            totals: {
              ...computeUsageTotals(realTasks),
              projects: realProjects.length,
              tasks: realTasks.length,
              running: realTasks.filter((t) => t.state === "running").length,
              blocked: realTasks.filter((t) => isTaskBlocked(t.state)).length,
              completed: realTasks.filter((t) => t.state === "completed").length,
              failed: realTasks.filter((t) => t.state === "failed" || t.state === "cancelled")
                .length,
              unread: realTasks.filter((t) => t.unread).length,
            },
            providers,
            projects,
            workspaceBadges: mergedWorkspaceBadges,
          }
        : null;

    return {
      snapshot,
      hosts: hostSummaries,
      onlineHostsCount: hostSummaries.filter((h) => h.status === "online").length,
    };
  }, [
    allHosts,
    local.snapshot,
    localHost.id,
    localHost.label,
    overlayVersion,
    remoteQuery.data,
    settings.paused,
  ]);

  return {
    snapshot: merged.snapshot,
    hosts: merged.hosts,
    onlineHostsCount: merged.onlineHostsCount,
    isLoading: local.isLoading && remoteQuery.isLoading,
    liveStatus: local.liveStatus,
    refreshRemoteHosts,
  };
}
