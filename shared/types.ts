import { z } from "zod";

export const taskStateSchema = z.enum([
  "running",
  "waiting_input",
  "waiting_approval",
  "completed",
  "failed",
  "cancelled",
  "unknown",
]);

export type TaskState = z.infer<typeof taskStateSchema>;

export const alertScenarioSchema = z.enum(["done", "question", "approval", "failed", "test"]);

export type AlertScenario = z.infer<typeof alertScenarioSchema>;

export const usageRecordSchema = z.object({
  inputTokens: z.number().nonnegative(),
  cachedInputTokens: z.number().nonnegative(),
  cacheWriteTokens: z.number().nonnegative().default(0),
  outputTokens: z.number().nonnegative(),
  providerCostUsd: z.number().nonnegative().nullable().default(null),
  contextWindowUsedTokens: z.number().nonnegative().nullable().default(null),
  contextWindowMaxTokens: z.number().nonnegative().nullable().default(null),
  complete: z.boolean().default(true),
});

export type UsageRecord = z.infer<typeof usageRecordSchema>;

export const pendingPermissionSchema = z.object({
  requestId: z.string(),
  kind: z.string(),
  name: z.string(),
  title: z.string().nullable().default(null),
  description: z.string().nullable().default(null),
  requestedAt: z.number(),
});

export type PendingPermissionSummary = z.infer<typeof pendingPermissionSchema>;

export const beaconTaskSchema = z.object({
  key: z.string(),
  hostId: z.string().optional(),
  hostLabel: z.string().optional(),
  agentId: z.string(),
  workspaceId: z.string().nullable(),
  projectId: z.string().nullable(),
  projectName: z.string(),
  workspaceName: z.string(),
  cwd: z.string(),
  provider: z.string(),
  model: z.string().nullable(),
  serviceTier: z.string().nullable().default(null),
  title: z.string(),
  turnId: z.string().nullable(),
  turnNumber: z.number().int().positive(),
  state: taskStateSchema,
  unread: z.boolean(),
  startedAt: z.number(),
  updatedAt: z.number(),
  finishedAt: z.number().nullable(),
  errorMessage: z.string().nullable().default(null),
  pendingPermission: pendingPermissionSchema.nullable().default(null),
  usage: usageRecordSchema.nullable().default(null),
  estimatedCostUsd: z.number().nonnegative().nullable().default(null),
  costSource: z.enum(["provider", "estimated", "none"]).default("none"),
  costReason: z.string().nullable().default(null),
  isTest: z.boolean().default(false),
});

export type BeaconTask = z.infer<typeof beaconTaskSchema>;

export const conversationSummarySchema = z.object({
  agentId: z.string(),
  workspaceId: z.string().nullable().default(null),
  workspaceName: z.string().default(""),
  title: z.string(),
  provider: z.string(),
  model: z.string().nullable(),
  roundCount: z.number().int().nonnegative(),
  unread: z.boolean(),
  active: z.boolean(),
  latestState: taskStateSchema,
  updatedAt: z.number(),
});

export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const usageTotalsSchema = z.object({
  tokens: z.number().nonnegative().nullable(),
  costUsd: z.number().nonnegative().nullable(),
  metered: z.number().int().nonnegative(),
  unpriced: z.number().int().nonnegative(),
  partial: z.boolean(),
});

export type UsageTotals = z.infer<typeof usageTotalsSchema>;

export const projectGroupSchema = z.object({
  id: z.string(),
  hostId: z.string().optional(),
  hostLabel: z.string().optional(),
  projectId: z.string().nullable(),
  workspaceId: z.string().nullable(),
  title: z.string(),
  subtitle: z.string(),
  cwd: z.string(),
  isTest: z.boolean(),
  active: z.boolean(),
  unread: z.boolean(),
  unreadCount: z.number().int().nonnegative(),
  runningCount: z.number().int().nonnegative(),
  blockedCount: z.number().int().nonnegative(),
  totals: usageTotalsSchema,
  conversations: z.array(conversationSummarySchema),
  tasks: z.array(beaconTaskSchema),
});

export type ProjectGroup = z.infer<typeof projectGroupSchema>;

export const workspaceBadgeSummarySchema = z.object({
  workspaceId: z.string(),
  state: taskStateSchema,
  runningCount: z.number().int().nonnegative(),
  blockedCount: z.number().int().nonnegative(),
  approvalCount: z.number().int().nonnegative(),
  questionCount: z.number().int().nonnegative(),
  unreadCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  updatedAt: z.number(),
});

export type WorkspaceBadgeSummary = z.infer<typeof workspaceBadgeSummarySchema>;

export const providerCountSchema = z.object({
  provider: z.string(),
  count: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
});

export const beaconSnapshotSchema = z.object({
  revision: z.number().int().nonnegative(),
  updatedAt: z.number(),
  paused: z.boolean(),
  totals: usageTotalsSchema.extend({
    projects: z.number().int().nonnegative(),
    tasks: z.number().int().nonnegative(),
    running: z.number().int().nonnegative(),
    blocked: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    unread: z.number().int().nonnegative(),
  }),
  providers: z.array(providerCountSchema),
  projects: z.array(projectGroupSchema),
  workspaceBadges: z.record(z.string(), workspaceBadgeSummarySchema),
});

export type BeaconSnapshot = z.infer<typeof beaconSnapshotSchema>;

export const usageToneSchema = z.enum(["default", "ok", "warning", "danger"]);

export const usageWindowViewSchema = z.object({
  id: z.string(),
  label: z.string(),
  shortLabel: z.string().nullable().default(null),
  summary: z.boolean().default(false),
  usedPct: z.number().nullable().default(null),
  remainingPct: z.number().nullable().default(null),
  resetsAt: z.string().nullable().default(null),
  durationSeconds: z.number().nullable().default(null),
  runsOutAt: z.string().nullable().default(null),
  tone: usageToneSchema.default("default"),
});

export type UsageWindowView = z.infer<typeof usageWindowViewSchema>;

export const usageBalanceViewSchema = z.object({
  id: z.string(),
  label: z.string(),
  shortLabel: z.string().nullable().default(null),
  used: z.number().nullable().default(null),
  remaining: z.number().nullable().default(null),
  limit: z.number().nullable().default(null),
  unit: z.string(),
  resetsAt: z.string().nullable().default(null),
  tone: usageToneSchema.default("default"),
});

export type UsageBalanceView = z.infer<typeof usageBalanceViewSchema>;

export const usageDetailViewSchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.string(),
  tone: usageToneSchema.default("default"),
});

export type UsageDetailView = z.infer<typeof usageDetailViewSchema>;

export const usageAccountReportViewSchema = z.object({
  id: z.string(),
  hostId: z.string(),
  hostLabel: z.string(),
  sourceId: z.string(),
  sourceLabel: z.string(),
  accountLabel: z.string().nullable().default(null),
  planLabel: z.string().nullable().default(null),
  status: z.enum(["available", "unavailable", "error"]),
  fetchedAt: z.string().nullable().default(null),
  successfulAt: z.string().nullable().default(null),
  refreshMode: z.string().nullable().default(null),
  problemText: z.string().nullable().default(null),
  windows: z.array(usageWindowViewSchema).default([]),
  balances: z.array(usageBalanceViewSchema).default([]),
  details: z.array(usageDetailViewSchema).default([]),
});

export type UsageAccountReportView = z.infer<typeof usageAccountReportViewSchema>;

export const usageSnapshotSchema = z.object({
  updatedAt: z.number(),
  nextAutoRefreshAt: z.number().nullable().default(null),
  refreshing: z.boolean().default(false),
  autoRefreshEnabled: z.boolean().default(true),
  intervalMin: z.number().int().positive().default(5),
  hostsChecked: z.array(z.object({ id: z.string(), label: z.string(), ok: z.boolean(), error: z.string().nullable().default(null) })).default([]),
  reports: z.array(usageAccountReportViewSchema).default([]),
});

export type UsageSnapshot = z.infer<typeof usageSnapshotSchema>;

export const beaconLiveEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("snapshot"),
    snapshot: beaconSnapshotSchema,
  }),
  z.object({
    type: z.literal("usage"),
    usage: usageSnapshotSchema,
  }),
  z.object({
    type: z.literal("play_sound"),
    eventId: z.string(),
    scenario: alertScenarioSchema,
    taskKey: z.string().nullable().default(null),
  }),
  z.object({
    type: z.literal("alert_toast"),
    eventId: z.string(),
    scenario: alertScenarioSchema,
    title: z.string(),
    body: z.string(),
    taskKey: z.string().nullable().default(null),
    agentId: z.string().nullable().default(null),
  }),
]);

export type BeaconLiveEvent = z.infer<typeof beaconLiveEventSchema>;

export const ACTIVE_TASK_STATES: ReadonlySet<TaskState> = new Set([
  "running",
  "waiting_input",
  "waiting_approval",
]);

export const BLOCKED_TASK_STATES: ReadonlySet<TaskState> = new Set([
  "waiting_input",
  "waiting_approval",
]);

export function isTaskActive(state: TaskState): boolean {
  return ACTIVE_TASK_STATES.has(state);
}

export function isTaskBlocked(state: TaskState): boolean {
  return BLOCKED_TASK_STATES.has(state);
}
