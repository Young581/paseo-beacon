import type { BeaconLocale } from "./i18n";
import { formatTimestamp } from "./pricing";
import type { UsageAccountReportView, UsageWindowView } from "./types";

export interface DeduplicatedUsageEntry {
  /** Deterministic React key that stays stable even when local vs remote refreshes finish in different order. */
  stableKey: string;
  report: UsageAccountReportView;
  /** True when the same provider has >= 2 distinct accounts across devices so host labels disambiguate them. */
  showHostDisambiguator: boolean;
  /** Host labels that reported this same account. */
  syncedHosts: string[];
}

const SOURCE_ORDER: Record<string, number> = {
  antigravity: 0,
  codex: 1,
  claude: 2,
  copilot: 3,
  cursor: 4,
};

export function windowRemainingPct(win: UsageWindowView): number {
  if (win.remainingPct !== null) return Math.max(0, Math.min(100, win.remainingPct));
  if (win.usedPct !== null) return Math.max(0, Math.min(100, 100 - win.usedPct));
  return 0;
}

function isSameAccount(a: UsageAccountReportView, b: UsageAccountReportView): boolean {
  if (a.sourceId !== b.sourceId) return false;
  if (a.status !== b.status) return false;
  if (a.hostId === b.hostId && a.id === b.id) return true;

  // 1. Explicit account label (e.g. email): exact match determines identity.
  if (a.accountLabel || b.accountLabel) {
    return Boolean(a.accountLabel && b.accountLabel && a.accountLabel === b.accountLabel);
  }

  // 2. Without account label (e.g. Antigravity): match only when non-null resetsAt timestamps
  //    match across shared windows AND remaining % is close (within 5%, accounting for refresh skew).
  const aResets = a.windows.filter((w) => w.resetsAt !== null);
  const bResets = b.windows.filter((w) => w.resetsAt !== null);
  if (aResets.length === 0 || bResets.length === 0) {
    return a.hostId === b.hostId;
  }

  const bById = new Map(b.windows.map((w) => [w.id, w]));
  let matchedResetWindows = 0;
  for (const wa of aResets) {
    const wb = bById.get(wa.id);
    if (!wb || !wb.resetsAt) continue;
    if (wa.resetsAt !== wb.resetsAt) return false;
    const diffPct = Math.abs(windowRemainingPct(wa) - windowRemainingPct(wb));
    if (diffPct > 5) return false;
    matchedResetWindows++;
  }
  return matchedResetWindows > 0;
}

/**
 * Quotas are account-level, not machine-specific.
 * - Same account logged into multiple devices is merged into one entry keeping the freshest reading.
 * - Different accounts on different devices are kept separate and flagged with `showHostDisambiguator`.
 */
export function deduplicateAccountReports(
  reports: UsageAccountReportView[],
  localHostId: string,
  includeUnavailable = false,
): DeduplicatedUsageEntry[] {
  const filtered = includeUnavailable
    ? reports
    : reports.filter((r) => r.status === "available" && r.windows.length > 0);

  const byFreshness = [...filtered].sort((a, b) => {
    const aAvail = a.status === "available" ? 0 : 1;
    const bAvail = b.status === "available" ? 0 : 1;
    if (aAvail !== bAvail) return aAvail - bAvail;
    const aTime = Date.parse(a.fetchedAt || "") || 0;
    const bTime = Date.parse(b.fetchedAt || "") || 0;
    if (aTime !== bTime) return bTime - aTime;
    const aLocal = a.hostId === localHostId ? 0 : 1;
    const bLocal = b.hostId === localHostId ? 0 : 1;
    if (aLocal !== bLocal) return aLocal - bLocal;
    return a.sourceLabel.localeCompare(b.sourceLabel);
  });

  const groups: Array<{ report: UsageAccountReportView; syncedHosts: string[] }> = [];

  for (const report of byFreshness) {
    const match = groups.find((g) => isSameAccount(g.report, report));
    if (match) {
      if (!match.syncedHosts.includes(report.hostLabel)) {
        match.syncedHosts.push(report.hostLabel);
      }
      continue;
    }
    groups.push({ report, syncedHosts: [report.hostLabel] });
  }

  const countBySource = new Map<string, number>();
  for (const g of groups) {
    countBySource.set(g.report.sourceId, (countBySource.get(g.report.sourceId) ?? 0) + 1);
  }

  // Deterministic final render order (never ordered by fetchedAt) so rows never jump on refresh.
  groups.sort((a, b) => {
    const aAvail = a.report.status === "available" ? 0 : 1;
    const bAvail = b.report.status === "available" ? 0 : 1;
    if (aAvail !== bAvail) return aAvail - bAvail;
    const aOrd = SOURCE_ORDER[a.report.sourceId] ?? 50;
    const bOrd = SOURCE_ORDER[b.report.sourceId] ?? 50;
    if (aOrd !== bOrd) return aOrd - bOrd;
    const labelCmp = a.report.sourceLabel.localeCompare(b.report.sourceLabel);
    if (labelCmp !== 0) return labelCmp;
    const acctCmp = (a.report.accountLabel || "").localeCompare(b.report.accountLabel || "");
    if (acctCmp !== 0) return acctCmp;
    return a.report.hostLabel.localeCompare(b.report.hostLabel);
  });

  const seenStableKeys = new Map<string, number>();
  return groups.map((g) => {
    const showHostDisambiguator = (countBySource.get(g.report.sourceId) ?? 0) > 1;
    const baseKey = g.report.accountLabel
      ? `${g.report.sourceId}:${g.report.accountLabel}`
      : showHostDisambiguator
        ? `${g.report.sourceId}:${g.report.hostId}`
        : g.report.sourceId;
    const dupIdx = seenStableKeys.get(baseKey) ?? 0;
    seenStableKeys.set(baseKey, dupIdx + 1);
    const stableKey = dupIdx === 0 ? baseKey : `${baseKey}#${dupIdx}`;

    return {
      stableKey,
      report: g.report,
      syncedHosts: g.syncedHosts,
      showHostDisambiguator,
    };
  });
}

export function formatResetCountdown(
  iso: string | null,
  locale: BeaconLocale,
  nowMs: number,
  options?: { compact?: boolean },
): string | null {
  if (!iso) return null;
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return null;
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);

  if (options?.compact) {
    if (locale === "zh-CN") {
      if (days > 0) return `${days}天${hours}时后重置`;
      if (hours > 0) return `${hours}时${mins}分后重置`;
      return `${Math.max(1, mins)}分后重置`;
    }
    if (days > 0) return `resets in ${days}d ${hours}h`;
    if (hours > 0) return `resets in ${hours}h ${mins}m`;
    return `resets in ${Math.max(1, mins)}m`;
  }

  if (diffSec < 60) {
    return locale === "zh-CN" ? "即将重置" : "Resets soon";
  }
  if (locale === "zh-CN") {
    if (days > 0) return `${days}天 ${hours}小时后 (${formatTimestamp(target)})`;
    if (hours > 0) return `${hours}小时 ${mins}分钟后 (${formatTimestamp(target)})`;
    return `${mins}分钟后 (${formatTimestamp(target)})`;
  }
  if (days > 0) return `in ${days}d ${hours}h (${formatTimestamp(target)})`;
  if (hours > 0) return `in ${hours}h ${mins}m (${formatTimestamp(target)})`;
  return `in ${mins}m (${formatTimestamp(target)})`;
}

export function formatRefreshCountdown(
  targetMs: number | null,
  locale: BeaconLocale,
  nowMs: number,
): string | null {
  if (!targetMs) return null;
  const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (locale === "zh-CN") {
    return mins > 0 ? `${mins}分 ${secs}秒后` : `${secs}秒后`;
  }
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function formatCompactSidebarUsageLabel(
  entry: DeduplicatedUsageEntry,
  localHostId: string,
  locale: BeaconLocale,
): string {
  const { report, showHostDisambiguator } = entry;
  const hostTag = showHostDisambiguator
    ? ` (${report.hostId === localHostId ? (locale === "zh-CN" ? "本机" : "Local") : report.hostLabel})`
    : "";
  const primary = report.windows.filter((w) => w.summary);
  const chosen = (primary.length > 0 ? primary : report.windows).slice(0, 2);

  if (report.sourceId === "antigravity" && chosen.length >= 2) {
    const gem = Math.round(windowRemainingPct(chosen[0]));
    const third = Math.round(windowRemainingPct(chosen[1]));
    return `Gemini ${gem}% · Claude ${third}%${hostTag}`;
  }

  if (chosen.length === 1) {
    const pct = Math.round(windowRemainingPct(chosen[0]));
    if (report.sourceId === "codex") {
      return `${locale === "zh-CN" ? `Codex 周配额 ${pct}%` : `Codex Weekly ${pct}%`}${hostTag}`;
    }
    if (report.sourceId === "copilot") {
      return `${locale === "zh-CN" ? `Copilot 配额 ${pct}%` : `Copilot ${pct}%`}${hostTag}`;
    }
    return `${report.sourceLabel} ${pct}%${hostTag}`;
  }

  const base = chosen
    .map((w) => {
      const pct = Math.round(windowRemainingPct(w));
      const short = (w.shortLabel || w.label)
        .replace(/Claude and GPT/gi, "Claude")
        .replace(/\s*wk\b/gi, "")
        .trim();
      return `${short} ${pct}%`;
    })
    .join(" · ");
  return `${base}${hostTag}`;
}
