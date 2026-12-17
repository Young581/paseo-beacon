import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import type { BeaconSettingsValues } from "../shared/settings";
import { DEFAULT_BEACON_SETTINGS } from "../shared/settings";
import { estimateTaskCost } from "../shared/pricing";
import {
  STATE_PRIORITY,
  basenameFromPath,
  computeUsageTotals,
  sortProjectTasks,
} from "../shared/task-utils";
import {
  type AlertScenario,
  type BeaconLiveEvent,
  type BeaconSnapshot,
  type BeaconTask,
  type ConversationSummary,
  type PendingPermissionSummary,
  type ProjectGroup,
  type TaskState,
  type UsageRecord,
  type UsageSnapshot,
  type WorkspaceBadgeSummary,
  isTaskActive,
  isTaskBlocked,
} from "../shared/types";

interface PersistedState {
  version: 1;
  tasks: BeaconTask[];
}

interface UsageBaseline {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  providerCostUsd: number | null;
}

interface Subscriber {
  includeSoundEvents: boolean;
  push: (event: BeaconLiveEvent) => Promise<void>;
}

function cleanText(value: string | null | undefined, maxLen = 200): string {
  if (!value) return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function projectIdentity(task: BeaconTask): string {
  if (task.isTest) return "test";
  if (task.projectId) return `project:${task.projectId}`;
  if (task.workspaceId) return `workspace:${task.workspaceId}`;
  return `cwd:${task.cwd.toLowerCase()}`;
}

function hashId(prefix: string, seed: string): string {
  return `${prefix}-${crypto.createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

export class BeaconStore {
  private readonly stateFilePath: string;
  private tasks = new Map<string, BeaconTask>();
  private activeKeyByAgent = new Map<string, string>();
  private usageBaselineByAgent = new Map<string, UsageBaseline>();
  private subscribers = new Set<Subscriber>();
  private settings: BeaconSettingsValues = DEFAULT_BEACON_SETTINGS;
  private revision = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  constructor(dataDir?: string) {
    const paseoHome = process.env.PASEO_HOME || path.join(os.homedir(), ".paseo");
    const root = dataDir || path.join(paseoHome, "plugin-data", "paseo-beacon");
    this.stateFilePath = path.join(root, "state-v1.json");
  }

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.stateFilePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.tasks)) {
        for (const task of parsed.tasks) {
          if (!task || typeof task.key !== "string" || typeof task.agentId !== "string") continue;
          // On daemon/plugin restart, previously in-flight real tasks become unconfirmed until live sync confirms.
          const shouldMarkUnknown = !task.isTest && isTaskActive(task.state);
          const restored: BeaconTask = {
            ...task,
            state: task.isTest && task.state === "unknown" ? "completed" : shouldMarkUnknown ? "unknown" : task.state,
            pendingPermission: shouldMarkUnknown ? null : task.pendingPermission ?? null,
          };
          this.tasks.set(restored.key, restored);
        }
        this.reconcileStaleUnknowns();
        this.recalculateCosts();
      }
    } catch {
      // First run or unreadable file: start fresh.
    }
  }

  updateSettings(next: BeaconSettingsValues): void {
    this.settings = next;
    this.recalculateCosts();
    this.pruneToLimit();
    this.emitSnapshot();
  }

  getSettings(): BeaconSettingsValues {
    return this.settings;
  }

  addSubscriber(sub: Subscriber): () => void {
    this.subscribers.add(sub);
    void sub.push({ type: "snapshot", snapshot: this.getSnapshot() }).catch(() => {});
    return () => {
      this.subscribers.delete(sub);
    };
  }

  broadcastSound(scenario: AlertScenario, taskKey: string | null = null): void {
    const event: BeaconLiveEvent = {
      type: "play_sound",
      eventId: `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      scenario,
      taskKey,
    };
    for (const sub of this.subscribers) {
      if (!sub.includeSoundEvents) continue;
      void sub.push(event).catch(() => {});
    }
  }

  broadcastAlertToast(input: {
    scenario: AlertScenario;
    title: string;
    body: string;
    taskKey?: string | null;
    agentId?: string | null;
  }): void {
    const event: BeaconLiveEvent = {
      type: "alert_toast",
      eventId: `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      scenario: input.scenario,
      title: input.title,
      body: input.body,
      taskKey: input.taskKey ?? null,
      agentId: input.agentId ?? null,
    };
    for (const sub of this.subscribers) {
      if (!sub.includeSoundEvents) continue;
      void sub.push(event).catch(() => {});
    }
  }

  broadcastUsage(usage: UsageSnapshot): void {
    const event: BeaconLiveEvent = { type: "usage", usage };
    for (const sub of this.subscribers) {
      void sub.push(event).catch(() => {});
    }
  }

  getActiveTaskForAgent(agentId: string): BeaconTask | null {
    const key = this.activeKeyByAgent.get(agentId);
    if (key) {
      const task = this.tasks.get(key);
      if (task) return task;
    }
    let latest: BeaconTask | null = null;
    for (const task of this.tasks.values()) {
      if (task.agentId !== agentId || task.isTest) continue;
      if (!latest || task.updatedAt > latest.updatedAt) {
        latest = task;
      }
    }
    return latest;
  }

  getTask(key: string): BeaconTask | null {
    return this.tasks.get(key) ?? null;
  }

  recordUsageBaseline(agentId: string, usage: UsageBaseline | null): void {
    if (!usage) {
      this.usageBaselineByAgent.delete(agentId);
      return;
    }
    this.usageBaselineByAgent.set(agentId, usage);
  }

  computeTurnUsageDelta(
    agentId: string,
    latest: UsageBaseline & {
      contextWindowUsedTokens?: number | null;
      contextWindowMaxTokens?: number | null;
    },
  ): UsageRecord | null {
    const baseline = this.usageBaselineByAgent.get(agentId);
    const hasDelta =
      baseline !== undefined &&
      latest.inputTokens >= baseline.inputTokens &&
      latest.outputTokens >= baseline.outputTokens;

    const inputTokens = hasDelta ? latest.inputTokens - baseline.inputTokens : latest.inputTokens;
    const cachedInputTokens = hasDelta
      ? Math.max(0, latest.cachedInputTokens - baseline.cachedInputTokens)
      : latest.cachedInputTokens;
    const outputTokens = hasDelta ? latest.outputTokens - baseline.outputTokens : latest.outputTokens;

    let providerCostUsd: number | null = null;
    if (latest.providerCostUsd !== null && Number.isFinite(latest.providerCostUsd)) {
      if (
        hasDelta &&
        baseline?.providerCostUsd !== null &&
        baseline?.providerCostUsd !== undefined &&
        latest.providerCostUsd >= baseline.providerCostUsd
      ) {
        providerCostUsd = latest.providerCostUsd - baseline.providerCostUsd;
      } else {
        providerCostUsd = latest.providerCostUsd;
      }
    }

    // Update baseline for the next turn on this agent.
    this.usageBaselineByAgent.set(agentId, {
      inputTokens: latest.inputTokens,
      cachedInputTokens: latest.cachedInputTokens,
      outputTokens: latest.outputTokens,
      providerCostUsd: latest.providerCostUsd,
    });

    if (inputTokens <= 0 && outputTokens <= 0 && providerCostUsd === null) {
      return null;
    }

    return {
      inputTokens,
      cachedInputTokens: Math.min(cachedInputTokens, inputTokens),
      cacheWriteTokens: 0,
      outputTokens,
      providerCostUsd,
      contextWindowUsedTokens: latest.contextWindowUsedTokens ?? null,
      contextWindowMaxTokens: latest.contextWindowMaxTokens ?? null,
      complete: hasDelta,
    };
  }

  startTurn(input: {
    agentId: string;
    workspaceId: string | null;
    projectId: string | null;
    projectName: string;
    workspaceName: string;
    cwd: string;
    provider: string;
    model: string | null;
    serviceTier?: string | null;
    title: string | null;
    turnId: string | null;
    startedAt?: number;
  }): BeaconTask {
    const now = input.startedAt ?? Date.now();
    // Auto-mark prior turns of this same agent as read and close any active/unknown older turns.
    for (const existing of this.tasks.values()) {
      if (existing.agentId === input.agentId && !existing.isTest) {
        if (existing.unread) {
          existing.unread = false;
        }
        if (
          (isTaskActive(existing.state) || existing.state === "unknown") &&
          existing.turnId !== input.turnId
        ) {
          existing.state = "completed";
          existing.pendingPermission = null;
          existing.finishedAt ??= now;
        }
      }
    }

    const key = input.turnId
      ? `${input.agentId}:${input.turnId}`
      : `${input.agentId}:turn-${now}-${crypto.randomBytes(3).toString("hex")}`;

    const priorCount = this.countAgentTurns(input.agentId, key);
    const existing = this.tasks.get(key);
    const task: BeaconTask = {
      key,
      agentId: input.agentId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      projectName: cleanText(input.projectName, 120) || basenameFromPath(input.cwd),
      workspaceName: cleanText(input.workspaceName, 120) || basenameFromPath(input.cwd),
      cwd: cleanText(input.cwd, 2048),
      provider: cleanText(input.provider, 64) || "unknown",
      model: input.model ? cleanText(input.model, 120) : existing?.model ?? null,
      serviceTier: input.serviceTier ?? existing?.serviceTier ?? null,
      title: cleanText(input.title, 160) || existing?.title || "",
      turnId: input.turnId,
      turnNumber: existing?.turnNumber ?? priorCount + 1,
      state: "running",
      unread: false,
      startedAt: existing?.startedAt ?? now,
      updatedAt: now,
      finishedAt: null,
      errorMessage: null,
      pendingPermission: null,
      usage: existing?.usage ?? null,
      estimatedCostUsd: existing?.estimatedCostUsd ?? null,
      costSource: existing?.costSource ?? "none",
      costReason: existing?.costReason ?? null,
      isTest: false,
    };

    this.applyCost(task);
    this.tasks.set(key, task);
    this.activeKeyByAgent.set(input.agentId, key);
    this.pruneToLimit();
    this.scheduleSave();
    this.emitSnapshot();
    return task;
  }

  finishTurn(input: {
    agentId: string;
    workspaceId: string | null;
    projectId: string | null;
    projectName: string;
    workspaceName: string;
    cwd: string;
    provider: string;
    model: string | null;
    serviceTier?: string | null;
    title: string | null;
    turnId: string | null;
    state: "completed" | "failed" | "cancelled";
    errorMessage?: string | null;
    usage?: UsageRecord | null;
    markUnread?: boolean;
  }): BeaconTask {
    const now = Date.now();
    const candidateKey = input.turnId ? `${input.agentId}:${input.turnId}` : this.activeKeyByAgent.get(input.agentId);
    const existing = candidateKey ? this.tasks.get(candidateKey) : undefined;
    const key = existing?.key ?? (input.turnId ? `${input.agentId}:${input.turnId}` : `${input.agentId}:turn-${now}`);
    const priorCount = this.countAgentTurns(input.agentId, key);

    const task: BeaconTask = {
      key,
      agentId: input.agentId,
      workspaceId: input.workspaceId ?? existing?.workspaceId ?? null,
      projectId: input.projectId ?? existing?.projectId ?? null,
      projectName: cleanText(input.projectName, 120) || existing?.projectName || basenameFromPath(input.cwd),
      workspaceName: cleanText(input.workspaceName, 120) || existing?.workspaceName || basenameFromPath(input.cwd),
      cwd: cleanText(input.cwd, 2048) || existing?.cwd || "",
      provider: cleanText(input.provider, 64) || existing?.provider || "unknown",
      model: input.model ? cleanText(input.model, 120) : existing?.model ?? null,
      serviceTier: input.serviceTier ?? existing?.serviceTier ?? null,
      title: cleanText(input.title, 160) || existing?.title || "",
      turnId: input.turnId ?? existing?.turnId ?? null,
      turnNumber: existing?.turnNumber ?? priorCount + 1,
      state: input.state,
      unread: input.markUnread ?? (input.state !== "cancelled"),
      startedAt: existing?.startedAt ?? now,
      updatedAt: now,
      finishedAt: now,
      errorMessage: input.errorMessage ? cleanText(input.errorMessage, 1000) : null,
      pendingPermission: null,
      usage: input.usage ?? existing?.usage ?? null,
      estimatedCostUsd: null,
      costSource: "none",
      costReason: null,
      isTest: false,
    };

    this.applyCost(task);
    this.tasks.set(key, task);
    // Any older unknown turn on this same agent has already ended.
    for (const other of this.tasks.values()) {
      if (
        other.agentId === input.agentId &&
        !other.isTest &&
        other.key !== key &&
        other.state === "unknown"
      ) {
        other.state = "completed";
        other.pendingPermission = null;
        other.finishedAt ??= now;
      }
    }
    if (this.activeKeyByAgent.get(input.agentId) === key) {
      this.activeKeyByAgent.delete(input.agentId);
    }
    this.pruneToLimit();
    this.scheduleSave();
    this.emitSnapshot();
    return task;
  }

  setPendingPermission(input: {
    agentId: string;
    workspaceId: string | null;
    projectId: string | null;
    projectName: string;
    workspaceName: string;
    cwd: string;
    provider: string;
    model: string | null;
    title: string | null;
    permission: PendingPermissionSummary;
    state: "waiting_input" | "waiting_approval";
    markUnread?: boolean;
  }): BeaconTask {
    const now = Date.now();
    let task = this.getActiveTaskForAgent(input.agentId);
    if (!task || !isTaskActive(task.state)) {
      task = this.startTurn({
        agentId: input.agentId,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        projectName: input.projectName,
        workspaceName: input.workspaceName,
        cwd: input.cwd,
        provider: input.provider,
        model: input.model,
        title: input.title,
        turnId: null,
        startedAt: now,
      });
    }

    task.state = input.state;
    task.pendingPermission = input.permission;
    task.updatedAt = now;
    if (input.title) task.title = cleanText(input.title, 160);
    if (input.model) task.model = cleanText(input.model, 120);
    if (input.markUnread ?? true) {
      task.unread = true;
    }
    this.tasks.set(task.key, task);
    this.scheduleSave();
    this.emitSnapshot();
    return task;
  }

  clearPendingPermission(agentId: string, requestId: string): BeaconTask | null {
    const task = this.getActiveTaskForAgent(agentId);
    if (!task) return null;
    if (task.pendingPermission && task.pendingPermission.requestId !== requestId) {
      return task;
    }
    task.pendingPermission = null;
    if (isTaskBlocked(task.state)) {
      task.state = "running";
    }
    task.updatedAt = Date.now();
    this.tasks.set(task.key, task);
    this.scheduleSave();
    this.emitSnapshot();
    return task;
  }

  syncAgentSnapshot(input: {
    agentId: string;
    workspaceId: string | null;
    projectId: string | null;
    projectName: string;
    workspaceName: string;
    cwd: string;
    provider: string;
    model: string | null;
    serviceTier?: string | null;
    title: string | null;
    status: "initializing" | "idle" | "running" | "error" | "closed";
    updatedAtMs: number;
    pendingPermission: PendingPermissionSummary | null;
    usage: UsageRecord | null;
    errorMessage?: string | null;
  }): void {
    const existing = this.getActiveTaskForAgent(input.agentId);

    const mappedState: TaskState = input.pendingPermission
      ? input.pendingPermission.kind === "question"
        ? "waiting_input"
        : "waiting_approval"
      : input.status === "running" || input.status === "initializing"
        ? "running"
        : input.status === "error"
          ? "failed"
          : "completed";

    if (existing) {
      let changed = false;
      // Resolve any older unknown turns for this agent now that the daemon reported live status.
      for (const other of this.tasks.values()) {
        if (
          other.agentId === input.agentId &&
          !other.isTest &&
          other.key !== existing.key &&
          other.state === "unknown"
        ) {
          other.state = "completed";
          other.pendingPermission = null;
          other.finishedAt ??= input.updatedAtMs;
          changed = true;
        }
      }
      if (input.title && cleanText(input.title, 160) !== existing.title) {
        existing.title = cleanText(input.title, 160);
        changed = true;
      }
      if (input.model && cleanText(input.model, 120) !== existing.model) {
        existing.model = cleanText(input.model, 120);
        changed = true;
      }
      if (input.projectName && cleanText(input.projectName, 120) !== existing.projectName) {
        existing.projectName = cleanText(input.projectName, 120);
        changed = true;
      }
      if (input.workspaceName && cleanText(input.workspaceName, 120) !== existing.workspaceName) {
        existing.workspaceName = cleanText(input.workspaceName, 120);
        changed = true;
      }
      if (existing.state === "unknown" || isTaskActive(existing.state) || isTaskActive(mappedState)) {
        if (existing.state !== mappedState) {
          existing.state = mappedState;
          existing.pendingPermission = input.pendingPermission;
          existing.updatedAt = Math.max(existing.updatedAt, input.updatedAtMs);
          if (!isTaskActive(mappedState)) {
            existing.finishedAt ??= input.updatedAtMs;
          }
          changed = true;
        }
      }
      if (!existing.usage && input.usage) {
        existing.usage = input.usage;
        this.applyCost(existing);
        changed = true;
      }
      if (isTaskActive(mappedState)) {
        this.activeKeyByAgent.set(input.agentId, existing.key);
      }
      if (changed) {
        this.scheduleSave();
      }
      return;
    }

    // Seed an entry for already-existing active or recently used agents on daemon startup.
    const key = `${input.agentId}:snapshot-${input.updatedAtMs}`;
    const task: BeaconTask = {
      key,
      agentId: input.agentId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      projectName: cleanText(input.projectName, 120) || basenameFromPath(input.cwd),
      workspaceName: cleanText(input.workspaceName, 120) || basenameFromPath(input.cwd),
      cwd: cleanText(input.cwd, 2048),
      provider: cleanText(input.provider, 64) || "unknown",
      model: input.model ? cleanText(input.model, 120) : null,
      serviceTier: input.serviceTier ?? null,
      title: cleanText(input.title, 160),
      turnId: null,
      turnNumber: 1,
      state: mappedState,
      unread: isTaskBlocked(mappedState),
      startedAt: input.updatedAtMs,
      updatedAt: input.updatedAtMs,
      finishedAt: isTaskActive(mappedState) ? null : input.updatedAtMs,
      errorMessage: input.errorMessage ? cleanText(input.errorMessage, 1000) : null,
      pendingPermission: input.pendingPermission,
      usage: input.usage,
      estimatedCostUsd: null,
      costSource: "none",
      costReason: null,
      isTest: false,
    };
    this.applyCost(task);
    this.tasks.set(key, task);
    if (isTaskActive(mappedState)) {
      this.activeKeyByAgent.set(input.agentId, key);
    }
    this.pruneToLimit();
    this.scheduleSave();
  }

  markAgentClosed(agentId: string): void {
    const task = this.getActiveTaskForAgent(agentId);
    if (task && isTaskActive(task.state)) {
      task.state = "unknown";
      task.pendingPermission = null;
      task.updatedAt = Date.now();
      this.activeKeyByAgent.delete(agentId);
      this.scheduleSave();
      this.emitSnapshot();
    }
  }

  addTestRecord(scenario: AlertScenario, title: string): BeaconTask {
    const now = Date.now();
    const key = `test:${scenario}:${now}:${crypto.randomBytes(3).toString("hex")}`;
    const mappedState: TaskState =
      scenario === "approval"
        ? "waiting_approval"
        : scenario === "question"
          ? "waiting_input"
          : scenario === "failed"
            ? "failed"
            : "completed";
    const task: BeaconTask = {
      key,
      agentId: "beacon-test",
      workspaceId: null,
      projectId: null,
      projectName: "Test",
      workspaceName: "Test",
      cwd: "",
      provider: "beacon",
      model: null,
      serviceTier: null,
      title: cleanText(title, 160),
      turnId: null,
      turnNumber: 1,
      state: mappedState,
      unread: false,
      startedAt: now,
      updatedAt: now,
      finishedAt: now,
      errorMessage: null,
      pendingPermission: null,
      usage: null,
      estimatedCostUsd: null,
      costSource: "none",
      costReason: null,
      isTest: true,
    };
    this.tasks.set(key, task);
    this.pruneToLimit();
    this.scheduleSave();
    this.emitSnapshot();
    return task;
  }

  markRead(options: { keys?: string[]; agentId?: string; all?: boolean }): BeaconSnapshot {
    let changed = false;
    const keySet = options.keys ? new Set(options.keys) : null;
    for (const task of this.tasks.values()) {
      const matches =
        options.all === true ||
        (options.agentId !== undefined && task.agentId === options.agentId) ||
        (keySet !== null && keySet.has(task.key));
      if (matches && task.unread) {
        task.unread = false;
        changed = true;
      }
    }
    if (changed) {
      this.scheduleSave();
      this.emitSnapshot();
    }
    return this.getSnapshot();
  }

  deleteTasks(options: { keys?: string[]; clearRead?: boolean; clearAll?: boolean }): BeaconSnapshot {
    let changed = false;
    if (options.clearAll) {
      if (this.tasks.size > 0) {
        this.tasks.clear();
        this.activeKeyByAgent.clear();
        changed = true;
      }
    } else if (options.clearRead) {
      for (const [key, task] of [...this.tasks.entries()]) {
        // Keep confirmed active tasks and unread tasks (Codex Beacon rule).
        if (!task.unread && !isTaskActive(task.state)) {
          this.tasks.delete(key);
          changed = true;
        }
      }
    } else if (options.keys?.length) {
      for (const key of options.keys) {
        const task = this.tasks.get(key);
        if (!task) continue;
        this.tasks.delete(key);
        if (this.activeKeyByAgent.get(task.agentId) === key) {
          this.activeKeyByAgent.delete(task.agentId);
        }
        changed = true;
      }
    }
    if (changed) {
      this.scheduleSave();
      this.emitSnapshot();
    }
    return this.getSnapshot();
  }

  emitSnapshot(): void {
    this.revision++;
    const snapshot = this.getSnapshot();
    for (const sub of this.subscribers) {
      void sub.push({ type: "snapshot", snapshot }).catch(() => {});
    }
  }

  getSnapshot(): BeaconSnapshot {
    const allTasks = [...this.tasks.values()];
    const projectMap = new Map<string, { tasks: BeaconTask[]; isTest: boolean }>();

    for (const task of allTasks) {
      const id = projectIdentity(task);
      const bucket = projectMap.get(id) ?? { tasks: [], isTest: task.isTest };
      bucket.tasks.push(task);
      projectMap.set(id, bucket);
    }

    const projects: ProjectGroup[] = [];
    const workspaceBadgeMap = new Map<string, WorkspaceBadgeSummary>();

    for (const [identity, bucket] of projectMap.entries()) {
      const tasks = bucket.tasks.map((t) => ({ ...t }));
      // Compute chronological turn numbers per conversation (agent).
      const convMap = new Map<string, BeaconTask[]>();
      for (const task of tasks) {
        const list = convMap.get(task.agentId) ?? [];
        list.push(task);
        convMap.set(task.agentId, list);
      }

      const conversations: ConversationSummary[] = [];
      for (const [agentId, agentTasks] of convMap.entries()) {
        agentTasks.sort((a, b) => a.startedAt - b.startedAt || a.key.localeCompare(b.key));
        agentTasks.forEach((task, idx) => {
          task.turnNumber = idx + 1;
        });
        const newest = [...agentTasks].sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (!bucket.isTest) {
          conversations.push({
            agentId,
            workspaceId: newest.workspaceId,
            workspaceName: newest.workspaceName,
            title: newest.title,
            provider: newest.provider,
            model: newest.model,
            roundCount: agentTasks.length,
            unread: agentTasks.some((t) => t.unread),
            active: agentTasks.some((t) => isTaskActive(t.state)),
            latestState: newest.state,
            updatedAt: newest.updatedAt,
          });
        }
      }

      conversations.sort(
        (a, b) =>
          Number(b.active) - Number(a.active) ||
          Number(b.unread) - Number(a.unread) ||
          b.updatedAt - a.updatedAt,
      );

      sortProjectTasks(tasks);

      const sample = tasks[0];
      const runningCount = tasks.filter((t) => t.state === "running").length;
      const blockedCount = tasks.filter((t) => isTaskBlocked(t.state)).length;
      const unreadCount = tasks.filter((t) => t.unread).length;

      projects.push({
        id: hashId("proj", identity),
        projectId: sample.projectId,
        workspaceId: sample.workspaceId,
        title: bucket.isTest ? "Test" : sample.projectName,
        subtitle: bucket.isTest ? "" : sample.workspaceName !== sample.projectName ? sample.workspaceName : sample.cwd,
        cwd: sample.cwd,
        isTest: bucket.isTest,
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

    projects.sort(
      (a, b) =>
        Number(a.isTest) - Number(b.isTest) ||
        Number(b.active) - Number(a.active) ||
        Number(b.unread) - Number(a.unread) ||
        (b.tasks[0]?.updatedAt ?? 0) - (a.tasks[0]?.updatedAt ?? 0) ||
        a.title.localeCompare(b.title),
    );

    const realTasks = projects.filter((p) => !p.isTest).flatMap((p) => p.tasks);

    // Build per-workspace badge summaries for sidebar rows.
    for (const task of realTasks) {
      if (!task.workspaceId) continue;
      let summary = workspaceBadgeMap.get(task.workspaceId);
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
        workspaceBadgeMap.set(task.workspaceId, summary);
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
      if ((STATE_PRIORITY[task.state] ?? 7) < (STATE_PRIORITY[summary.state] ?? 7)) {
        summary.state = task.state;
      }
      if (task.updatedAt > summary.updatedAt) {
        summary.updatedAt = task.updatedAt;
      }
    }

    // Provider summary counts.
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

    const realProjects = projects.filter((p) => !p.isTest);

    return {
      revision: this.revision,
      updatedAt: Date.now(),
      paused: this.settings.paused,
      totals: {
        ...computeUsageTotals(realTasks),
        projects: realProjects.length,
        tasks: realTasks.length,
        running: realTasks.filter((t) => t.state === "running").length,
        blocked: realTasks.filter((t) => isTaskBlocked(t.state)).length,
        completed: realTasks.filter((t) => t.state === "completed").length,
        failed: realTasks.filter((t) => t.state === "failed" || t.state === "cancelled").length,
        unread: realTasks.filter((t) => t.unread).length,
      },
      providers,
      projects,
      workspaceBadges: Object.fromEntries(workspaceBadgeMap.entries()),
    };
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dirty) return;
    this.dirty = false;
    try {
      await mkdir(path.dirname(this.stateFilePath), { recursive: true });
      const payload: PersistedState = {
        version: 1,
        tasks: [...this.tasks.values()],
      };
      const tmp = `${this.stateFilePath}.tmp-${process.pid}`;
      await writeFile(tmp, JSON.stringify(payload), "utf8");
      await rename(tmp, this.stateFilePath);
    } catch (error) {
      console.error("[paseo-beacon] failed to persist state:", error);
    }
  }

  private scheduleSave(): void {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flush();
    }, 250);
  }

  private countAgentTurns(agentId: string, excludeKey: string): number {
    let count = 0;
    for (const task of this.tasks.values()) {
      if (task.agentId === agentId && !task.isTest && task.key !== excludeKey) {
        count++;
      }
    }
    return count;
  }

  private applyCost(task: BeaconTask): void {
    const result = estimateTaskCost(task.usage, task.model, task.serviceTier, this.settings);
    task.estimatedCostUsd = result.amount;
    task.costSource = result.source;
    task.costReason = result.reason;
  }

  private reconcileStaleUnknowns(): void {
    const byAgent = new Map<string, BeaconTask[]>();
    for (const task of this.tasks.values()) {
      if (task.isTest) continue;
      const list = byAgent.get(task.agentId) ?? [];
      list.push(task);
      byAgent.set(task.agentId, list);
    }
    for (const list of byAgent.values()) {
      list.sort((a, b) => a.startedAt - b.startedAt || a.key.localeCompare(b.key));
      for (let i = 0; i < list.length - 1; i++) {
        if (list[i].state === "unknown") {
          list[i].state = "completed";
          list[i].pendingPermission = null;
          list[i].finishedAt ??= list[i + 1].startedAt;
        }
      }
    }
  }

  private recalculateCosts(): void {
    for (const task of this.tasks.values()) {
      this.applyCost(task);
    }
  }

  private pruneToLimit(): void {
    const limit = this.settings.maxRetainedTasks;
    if (this.tasks.size <= limit) return;
    const sorted = [...this.tasks.values()].sort((a, b) => {
      const aKeep = isTaskActive(a.state) || a.unread ? 1 : 0;
      const bKeep = isTaskActive(b.state) || b.unread ? 1 : 0;
      if (aKeep !== bKeep) return bKeep - aKeep;
      return b.updatedAt - a.updatedAt;
    });
    const toRemove = sorted.slice(limit);
    for (const task of toRemove) {
      this.tasks.delete(task.key);
    }
  }
}
