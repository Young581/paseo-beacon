import { access, readFile } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execCommand } from "@getpaseo/plugin/server";
import type { BeaconSettingsValues } from "../shared/settings";
import { DEFAULT_BEACON_SETTINGS } from "../shared/settings";
import type {
  UsageAccountReportView,
  UsageBalanceView,
  UsageDetailView,
  UsageSnapshot,
  UsageWindowView,
} from "../shared/types";

interface HostTarget {
  id: string;
  label: string;
  connection: string | null; // null = local daemon
}

interface RawHostEntry {
  serverId?: string;
  label?: string;
  enabled?: boolean;
  status?: string;
  connection?: string;
}

interface RawUsageReportEntry {
  id?: string;
  sourceId?: string;
  sourceLabel?: string;
  account?: { label?: string };
  fetchedAt?: string;
  successfulAt?: string;
  refresh?: string;
  report?: {
    status?: string;
    planLabel?: string;
    windows?: Array<{
      id?: string;
      label?: string;
      shortLabel?: string;
      summary?: boolean;
      usedPct?: number | null;
      remainingPct?: number | null;
      resetsAt?: string | null;
      durationSeconds?: number;
      runsOutAt?: string | null;
      tone?: string;
    }>;
    balances?: Array<{
      id?: string;
      label?: string;
      shortLabel?: string;
      used?: number | null;
      remaining?: number | null;
      limit?: number | null;
      unit?: string;
      resetsAt?: string | null;
      tone?: string;
    }>;
    details?: Array<{
      id?: string;
      label?: string;
      value?: string;
      tone?: string;
    }>;
    problem?: {
      kind?: string;
      status?: number;
      expiresAt?: string;
      detail?: string;
    };
    error?: string;
  };
}

function normalizeTone(value: string | undefined): "default" | "ok" | "warning" | "danger" {
  if (value === "ok" || value === "warning" || value === "danger") return value;
  return "default";
}

function formatProblem(report: RawUsageReportEntry["report"]): string | null {
  if (!report) return null;
  if (report.status === "error") return report.error || "Unknown error";
  if (report.status === "unavailable" && report.problem) {
    const p = report.problem;
    if (p.kind === "rejected") return `HTTP ${p.status ?? "401"} · Auth rejected`;
    if (p.kind === "expired") return `Token expired${p.expiresAt ? ` (${p.expiresAt})` : ""}`;
    if (p.kind === "no_quota") return p.detail || "No quota info";
  }
  return null;
}

function normalizeReport(
  raw: RawUsageReportEntry,
  host: HostTarget,
): UsageAccountReportView {
  const rep = raw.report;
  const status: "available" | "unavailable" | "error" =
    rep?.status === "available"
      ? "available"
      : rep?.status === "error"
        ? "error"
        : "unavailable";

  const windows: UsageWindowView[] = (rep?.windows ?? []).map((w, idx) => ({
    id: w.id || `w-${idx}`,
    label: w.label || w.id || "Window",
    shortLabel: w.shortLabel ?? null,
    summary: Boolean(w.summary),
    usedPct: typeof w.usedPct === "number" && Number.isFinite(w.usedPct) ? w.usedPct : null,
    remainingPct:
      typeof w.remainingPct === "number" && Number.isFinite(w.remainingPct)
        ? w.remainingPct
        : null,
    resetsAt: w.resetsAt ?? null,
    durationSeconds: typeof w.durationSeconds === "number" ? w.durationSeconds : null,
    runsOutAt: w.runsOutAt ?? null,
    tone: normalizeTone(w.tone),
  }));

  const balances: UsageBalanceView[] = (rep?.balances ?? []).map((b, idx) => ({
    id: b.id || `b-${idx}`,
    label: b.label || b.id || "Balance",
    shortLabel: b.shortLabel ?? null,
    used: typeof b.used === "number" && Number.isFinite(b.used) ? b.used : null,
    remaining:
      typeof b.remaining === "number" && Number.isFinite(b.remaining) ? b.remaining : null,
    limit: typeof b.limit === "number" && Number.isFinite(b.limit) ? b.limit : null,
    unit: b.unit || "credits",
    resetsAt: b.resetsAt ?? null,
    tone: normalizeTone(b.tone),
  }));

  const details: UsageDetailView[] = (rep?.details ?? []).map((d, idx) => ({
    id: d.id || `d-${idx}`,
    label: d.label || d.id || "",
    value: d.value || "",
    tone: normalizeTone(d.tone),
  }));

  return {
    id: `${host.id}::${raw.id || `${raw.sourceId || "src"}-${Math.random().toString(36).slice(2, 8)}`}`,
    hostId: host.id,
    hostLabel: host.label,
    sourceId: raw.sourceId || "unknown",
    sourceLabel: raw.sourceLabel || raw.sourceId || "Unknown",
    accountLabel: raw.account?.label ?? null,
    planLabel: rep?.planLabel ?? null,
    status,
    fetchedAt: raw.fetchedAt ?? null,
    successfulAt: raw.successfulAt ?? null,
    refreshMode: raw.refresh ?? null,
    problemText: formatProblem(rep),
    windows,
    balances,
    details,
  };
}

export class UsageRefresher {
  private readonly paseoHome: string;
  private settings: BeaconSettingsValues = DEFAULT_BEACON_SETTINGS;
  private snapshot: UsageSnapshot = {
    updatedAt: 0,
    nextAutoRefreshAt: null,
    refreshing: false,
    autoRefreshEnabled: true,
    intervalMin: 5,
    hostsChecked: [],
    reports: [],
  };
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private postTurnTimer: ReturnType<typeof setTimeout> | null = null;
  private bootTimer: ReturnType<typeof setTimeout> | null = null;
  private lastForceRefreshAt = 0;
  private inFlight: Promise<UsageSnapshot> | null = null;
  private resolvedCliPath: string | null = null;
  private disposed = false;

  constructor(private readonly onUpdate: (snapshot: UsageSnapshot) => void) {
    this.paseoHome = process.env.PASEO_HOME || path.join(os.homedir(), ".paseo");
  }

  start(): void {
    this.rescheduleTimer();
    // Fast initial cached load so UI has immediate data, then a live refresh shortly after.
    void this.refresh({ force: false }).catch(() => {});
    this.bootTimer = setTimeout(() => {
      this.bootTimer = null;
      if (!this.disposed && this.settings.usageAutoRefresh) {
        void this.refresh({ force: true }).catch(() => {});
      }
    }, 3500);
  }

  updateSettings(next: BeaconSettingsValues): void {
    const scheduleChanged =
      next.usageAutoRefresh !== this.settings.usageAutoRefresh ||
      next.usageRefreshIntervalMin !== this.settings.usageRefreshIntervalMin;
    const remoteChanged = next.usageIncludeRemoteHosts !== this.settings.usageIncludeRemoteHosts;
    this.settings = next;

    this.snapshot = {
      ...this.snapshot,
      autoRefreshEnabled: next.usageAutoRefresh,
      intervalMin: next.usageRefreshIntervalMin,
      nextAutoRefreshAt: next.usageAutoRefresh
        ? (this.snapshot.nextAutoRefreshAt ?? Date.now() + next.usageRefreshIntervalMin * 60_000)
        : null,
    };

    if (scheduleChanged) {
      this.rescheduleTimer();
    }
    this.onUpdate(this.snapshot);

    if (remoteChanged && !this.disposed) {
      void this.refresh({ force: false }).catch(() => {});
    }
  }

  getSnapshot(): UsageSnapshot {
    return this.snapshot;
  }

  schedulePostTurnRefresh(): void {
    if (this.disposed || !this.settings.usageRefreshAfterTurn) return;
    const cooldownMs = 30_000;
    const elapsed = Date.now() - this.lastForceRefreshAt;
    if (elapsed < cooldownMs && this.postTurnTimer) return;
    if (this.postTurnTimer) clearTimeout(this.postTurnTimer);
    const delayMs = elapsed < cooldownMs ? cooldownMs - elapsed + 1000 : 3000;
    this.postTurnTimer = setTimeout(() => {
      this.postTurnTimer = null;
      if (!this.disposed && this.settings.usageRefreshAfterTurn) {
        void this.refresh({ force: true }).catch(() => {});
      }
    }, delayMs);
  }

  async refresh(options: { force: boolean }): Promise<UsageSnapshot> {
    if (this.inFlight) return this.inFlight;
    const task = this.runRefresh(options.force).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = task;
    return task;
  }

  dispose(): void {
    this.disposed = true;
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.postTurnTimer) {
      clearTimeout(this.postTurnTimer);
      this.postTurnTimer = null;
    }
    if (this.bootTimer) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
  }

  private rescheduleTimer(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    if (this.disposed || !this.settings.usageAutoRefresh) {
      this.snapshot = { ...this.snapshot, nextAutoRefreshAt: null };
      return;
    }
    const intervalMs = Math.max(1, this.settings.usageRefreshIntervalMin) * 60_000;
    this.snapshot = {
      ...this.snapshot,
      autoRefreshEnabled: true,
      intervalMin: this.settings.usageRefreshIntervalMin,
      nextAutoRefreshAt: Date.now() + intervalMs,
    };
    this.intervalTimer = setInterval(() => {
      if (this.disposed || !this.settings.usageAutoRefresh) return;
      void this.refresh({ force: true }).catch(() => {});
    }, intervalMs);
  }

  private async runRefresh(force: boolean): Promise<UsageSnapshot> {
    this.snapshot = {
      ...this.snapshot,
      refreshing: true,
      autoRefreshEnabled: this.settings.usageAutoRefresh,
      intervalMin: this.settings.usageRefreshIntervalMin,
    };
    this.onUpdate(this.snapshot);

    if (force) {
      this.lastForceRefreshAt = Date.now();
    }

    const cli = await this.resolvePaseoCli();
    const targets = await this.discoverHostTargets();

    const settled = await Promise.all(
      targets.map(async (target) => {
        const args = ["usage", ...(force ? ["--refresh"] : []), "--json"];
        if (target.connection) {
          args.push("--host", target.connection);
        }
        try {
          const { stdout } = await execCommand(cli, args, {
            timeout: 25_000,
            maxBuffer: 4 * 1024 * 1024,
          });
          const trimmed = stdout.trim();
          const parsed = trimmed ? (JSON.parse(trimmed) as unknown) : [];
          const list = Array.isArray(parsed) ? (parsed as RawUsageReportEntry[]) : [];
          return {
            target,
            ok: true,
            error: null as string | null,
            reports: list.map((item) => normalizeReport(item, target)),
          };
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          return {
            target,
            ok: false,
            error: msg.slice(0, 300),
            reports: [] as UsageAccountReportView[],
          };
        }
      }),
    );

    const reports: UsageAccountReportView[] = [];
    const hostsChecked: UsageSnapshot["hostsChecked"] = [];

    for (const item of settled) {
      hostsChecked.push({
        id: item.target.id,
        label: item.target.label,
        ok: item.ok,
        error: item.error,
      });
      if (item.ok) {
        reports.push(...item.reports);
      } else {
        // Keep previously cached reports for this host on transient refresh failure so UI doesn't flash.
        const prevForHost = this.snapshot.reports.filter((r) => r.hostId === item.target.id);
        reports.push(...prevForHost);
      }
    }

    // Deterministic stable sort: available first, then local host first, then source label, then id.
    const localId = targets[0]?.id ?? "local";
    reports.sort((a, b) => {
      const aAvail = a.status === "available" ? 0 : 1;
      const bAvail = b.status === "available" ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      const aLocal = a.hostId === localId ? 0 : 1;
      const bLocal = b.hostId === localId ? 0 : 1;
      if (aLocal !== bLocal) return aLocal - bLocal;
      return a.sourceLabel.localeCompare(b.sourceLabel) || a.id.localeCompare(b.id);
    });

    const now = Date.now();
    const intervalMs = Math.max(1, this.settings.usageRefreshIntervalMin) * 60_000;
    this.snapshot = {
      updatedAt: now,
      nextAutoRefreshAt: this.settings.usageAutoRefresh ? now + intervalMs : null,
      refreshing: false,
      autoRefreshEnabled: this.settings.usageAutoRefresh,
      intervalMin: this.settings.usageRefreshIntervalMin,
      hostsChecked,
      reports,
    };
    this.onUpdate(this.snapshot);
    return this.snapshot;
  }

  private async discoverHostTargets(): Promise<HostTarget[]> {
    let localServerId = "local";
    try {
      const rawId = await readFile(path.join(this.paseoHome, "server-id"), "utf8");
      if (rawId.trim()) localServerId = rawId.trim();
    } catch {
      // Keep fallback.
    }

    const targets: HostTarget[] = [
      { id: localServerId, label: os.hostname() || "Local", connection: null },
    ];

    if (!this.settings.usageIncludeRemoteHosts) {
      return targets;
    }

    try {
      const rawHosts = await readFile(path.join(this.paseoHome, "hosts.json"), "utf8");
      const parsed = JSON.parse(rawHosts) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed as RawHostEntry[]) {
          if (!item || item.enabled === false || !item.connection) continue;
          targets.push({
            id: item.serverId || item.label || item.connection,
            label: item.label || item.serverId || item.connection,
            connection: item.connection,
          });
        }
      }
    } catch {
      // No remote hosts configured.
    }

    return targets;
  }

  private async resolvePaseoCli(): Promise<string> {
    if (this.resolvedCliPath) return this.resolvedCliPath;
    const candidates: string[] = [];
    const home = os.homedir();
    if (process.platform === "win32") {
      candidates.push(
        path.join(home, ".local", "bin", "paseo.cmd"),
        ...(process.env.ProgramFiles
          ? [path.join(process.env.ProgramFiles, "Paseo", "resources", "bin", "paseo.cmd")]
          : []),
        "C:\\Program Files\\Paseo\\resources\\bin\\paseo.cmd",
        "D:\\Program Files\\Paseo\\resources\\bin\\paseo.cmd",
        ...(process.env.LOCALAPPDATA
          ? [path.join(process.env.LOCALAPPDATA, "Programs", "Paseo", "resources", "bin", "paseo.cmd")]
          : []),
      );
    } else if (process.platform === "darwin") {
      candidates.push(
        path.join(home, ".local", "bin", "paseo"),
        "/Applications/Paseo.app/Contents/Resources/bin/paseo",
        path.join(home, "Applications", "Paseo.app", "Contents", "Resources", "bin", "paseo"),
        "/opt/homebrew/bin/paseo",
        "/usr/local/bin/paseo",
      );
    } else {
      candidates.push(
        path.join(home, ".local", "bin", "paseo"),
        "/usr/local/bin/paseo",
        "/usr/bin/paseo",
        "/opt/Paseo/resources/bin/paseo",
        path.join(home, ".npm-global", "bin", "paseo"),
      );
    }

    const accessMode = process.platform === "win32" ? fsConstants.R_OK : fsConstants.X_OK;
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        await access(candidate, accessMode);
        this.resolvedCliPath = candidate;
        return candidate;
      } catch {
        // Try next candidate.
      }
    }

    this.resolvedCliPath = "paseo";
    return "paseo";
  }
}
