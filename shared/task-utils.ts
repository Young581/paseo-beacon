import type { BeaconTask, TaskState, UsageTotals } from "./types";

export const STATE_PRIORITY: Record<TaskState, number> = {
  waiting_approval: 0,
  waiting_input: 1,
  running: 2,
  completed: 3,
  failed: 3,
  cancelled: 3,
  unknown: 3,
};

export function sortProjectTasks(tasks: BeaconTask[]): BeaconTask[] {
  return tasks.sort(
    (a, b) =>
      (STATE_PRIORITY[a.state] ?? 3) - (STATE_PRIORITY[b.state] ?? 3) ||
      (a.agentId === b.agentId ? b.turnNumber - a.turnNumber : 0) ||
      b.updatedAt - a.updatedAt,
  );
}

export function basenameFromPath(cwd: string): string {
  const normalized = cwd.replace(/[\\/]+$/, "");
  if (!normalized) return "Workspace";
  const parts = normalized.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

export function readServiceTier(
  options: Record<string, unknown> | null | undefined,
): string | null {
  if (!options) return null;
  const raw = options.service_tier ?? options.serviceTier ?? options.speed;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

export function computeUsageTotals(tasks: BeaconTask[]): UsageTotals {
  let tokens = 0;
  let costUsd = 0;
  let metered = 0;
  let unpriced = 0;
  let partial = false;

  for (const task of tasks) {
    if (task.usage) {
      const total = task.usage.inputTokens + task.usage.outputTokens;
      if (total > 0) {
        metered++;
        tokens += total;
        if (!task.usage.complete) partial = true;
      }
    }
    if (task.estimatedCostUsd === null) {
      unpriced++;
    } else {
      costUsd += task.estimatedCostUsd;
    }
  }

  return {
    tokens: metered > 0 ? tokens : null,
    costUsd: unpriced === tasks.length ? null : costUsd,
    metered,
    unpriced,
    partial,
  };
}
